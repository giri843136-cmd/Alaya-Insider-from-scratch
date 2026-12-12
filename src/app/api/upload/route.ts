import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { MEDIA_UPLOAD_RATE_LIMIT, MEDIA_UPLOAD_RATE_WINDOW_MS } from '@/lib/media-upload-limits';
import { normalizeImageSource } from '@/lib/image-provenance';
import { detectSafeImageMime, imageExtension, isSafeLegacySvg, safeOriginalFilename, type SafeImageMime } from '@/lib/upload-image-validation';
import path from 'node:path';
import fs from 'node:fs';
import { ensureMediaStorage } from '@/lib/media-storage';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products || user.permissions.articles || user.permissions.products_content)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // One 500-image batch should not pause every 20 files. Keep durable limits
  // both per IP and per authenticated account, and process each file through
  // the existing single-file validation and storage path.
  const ipLimit = rateLimit(`upload:${getClientIP(req)}`, MEDIA_UPLOAD_RATE_LIMIT, MEDIA_UPLOAD_RATE_WINDOW_MS);
  const userLimit = rateLimit(`upload-user:${user.id}`, MEDIA_UPLOAD_RATE_LIMIT, MEDIA_UPLOAD_RATE_WINDOW_MS);
  if (!ipLimit.allowed || !userLimit.allowed) {
    return NextResponse.json(
      { error: 'Too many uploads. Please wait.' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    const maxMb = Math.round(Number(process.env.MAX_UPLOAD_SIZE || '20971520') / 1048576);
    return NextResponse.json(
      { error: `That image could not be read or is too large (server limit ${maxMb} MB). Resize it and try again.` },
      { status: 413 },
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No image file provided.' }, { status: 400 });
  }

  const maxSize = Number.parseInt(process.env.MAX_UPLOAD_SIZE || '20971520', 10);
  if (!Number.isFinite(maxSize) || maxSize < 1) {
    return NextResponse.json({ error: 'Image uploads are temporarily unavailable.' }, { status: 503 });
  }
  if (file.size < 1) return NextResponse.json({ error: 'The selected image is empty.' }, { status: 400 });
  if (file.size > maxSize) {
    return NextResponse.json(
      { error: `That image is too large (maximum ${Math.round(maxSize / 1048576)} MB).` },
      { status: 413 },
    );
  }

  // Buffer first, then identify the actual format. Never trust File.type or the
  // suffix from the original filename as proof of content.
  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime: SafeImageMime | null = detectSafeImageMime(buffer)
    || (file.type === 'image/svg+xml' && isSafeLegacySvg(buffer) ? 'image/svg+xml' : null);
  if (!detectedMime) {
    return NextResponse.json(
      { error: 'Unsupported image content. Upload a genuine JPEG, PNG, WebP, GIF, AVIF or safe SVG image.' },
      { status: 415 },
    );
  }
  if (file.type && file.type !== detectedMime) {
    return NextResponse.json(
      { error: 'The image format does not match the file type reported by your browser. Re-export the image and try again.' },
      { status: 415 },
    );
  }

  const source = normalizeImageSource(formData.get('source'));
  const filename = `${uuid()}${imageExtension(detectedMime)}`;
  let uploadDir: string;
  try {
    uploadDir = ensureMediaStorage().dir;
  } catch {
    return NextResponse.json(
      { error: 'Persistent image storage is unavailable. The upload was not saved, so it cannot disappear on the next deployment.' },
      { status: 503 },
    );
  }
  const filePath = path.join(uploadDir, filename);
  const originalName = safeOriginalFilename(file.name);
  const id = uuid();

  try {
    fs.mkdirSync(uploadDir, { recursive: true });
    // Exclusive create and restrictive initial permissions avoid accidental
    // overwrites and keep uploads non-executable by default.
    fs.writeFileSync(filePath, buffer, { flag: 'wx', mode: 0o644 });

    try {
      getDb()
        .prepare(`INSERT INTO media (id, filename, original_name, mime_type, file_size, url, source, uploaded_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, filename, originalName, detectedMime, buffer.length, `/api/uploads/${filename}`, source, user.id);
    } catch (error) {
      try { fs.unlinkSync(filePath); } catch { /* preserve the original database error */ }
      throw error;
    }

    return NextResponse.json(
      { id, url: `/api/uploads/${filename}`, filename, source },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Image upload failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'Upload failed. Please try again.' }, { status: 500 });
  }
}
