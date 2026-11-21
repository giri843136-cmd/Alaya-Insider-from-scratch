import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { normalizeImageSource } from '@/lib/image-provenance';
import path from 'path';
import fs from 'fs';

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  const rl = rateLimit(`upload:${getClientIP(req)}`, 20, 60000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many uploads. Please wait." }, { status: 429 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // 2026-11-21: the body is buffered for this handler by the framework, and a
  // body above the transport cap (experimental.proxyClientMaxBodySize, 25 MB)
  // throws HERE — before any of the checks below can answer. That used to
  // surface as a bare 500 "Upload failed", the least useful thing to show an
  // owner who just picked a 30 MB photo. Answer 413 with the actual limit.
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch (e) {
    console.error('Upload body rejected before parse:', e);
    return NextResponse.json(
      {
        error: `That image is too large to upload (server limit ${Math.round(
          parseInt(process.env.MAX_UPLOAD_SIZE || '20971520') / 1048576,
        )} MB). Resize it and try again.`,
      },
      { status: 413 },
    );
  }

  try {
    const file = formData.get('file') as File;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // UNIT J: recorded provenance rides with the upload. '' = UNVERIFIED —
    // the admin flags it; the upload is never blocked.
    const source = normalizeImageSource(formData.get('source'));

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: 'File type not supported' }, { status: 400 });
    }

    // 2026-11-21: a phone photo is routinely 4-8 MB, so the old 5 MB default
    // refused exactly the pictures the owner was trying to upload — before
    // any cropping could happen. 20 MB covers a modern phone and still keeps
    // a ceiling on what a single request may write to disk.
    const maxSize = parseInt(process.env.MAX_UPLOAD_SIZE || '20971520');
    if (file.size > maxSize) {
      return NextResponse.json(
        {
          error: `That image is too large (max ${Math.round(maxSize / 1048576)} MB). Resize it and try again.`,
        },
        { status: 413 },
      );
    }

    const ext = path.extname(file.name) || '.jpg';
    const filename = `${uuid()}${ext}`;
    const uploadDir = path.resolve(process.cwd(), 'uploads/images');

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, buffer);

    const url = `/api/uploads/${filename}`;

    const db = getDb();
    const id = uuid();
    db.prepare(`INSERT INTO media (id, filename, original_name, mime_type, file_size, url, source, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, filename, file.name, file.type, file.size, url, source, user.id);

    return NextResponse.json({ id, url, filename, source }, { status: 201 });
  } catch (e: any) {
    console.error('Upload error:', e);
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}
