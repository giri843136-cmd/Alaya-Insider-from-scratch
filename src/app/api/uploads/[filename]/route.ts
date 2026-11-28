import { NextRequest, NextResponse } from 'next/server';
import path from 'node:path';
import fs from 'node:fs';
import { detectSafeImageMime, isSafeLegacySvg, type SafeImageMime } from '@/lib/upload-image-validation';
import { ensureMediaStorage, resolveMediaStorage } from '@/lib/media-storage';

const MIME_BY_EXTENSION: Record<string, SafeImageMime | 'image/svg+xml'> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const sanitized = path.basename(filename);
  if (
    sanitized !== filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 });
  }

  let uploadsReal: string;
  try {
    const storage = resolveMediaStorage();
    const mediaDir = storage.persistent ? ensureMediaStorage().dir : storage.dir;
    uploadsReal = fs.realpathSync(mediaDir);
  } catch {
    return new NextResponse(null, { status: 404 });
  }

  const filePath = path.join(uploadsReal, sanitized);
  if (!fs.existsSync(filePath)) return new NextResponse(null, { status: 404 });

  let real: string;
  try {
    real = fs.realpathSync(filePath);
  } catch {
    return new NextResponse(null, { status: 404 });
  }
  if (!real.startsWith(uploadsReal + path.sep)) return new NextResponse(null, { status: 404 });

  const ext = path.extname(sanitized).toLowerCase();
  const expectedMime = MIME_BY_EXTENSION[ext];
  if (!expectedMime) return new NextResponse(null, { status: 404 });

  const buffer = fs.readFileSync(real);
  // The extension is not trusted either: verify bytes at the public serving
  // boundary so a renamed HTML/script payload cannot be served as an image.
  const validContent = expectedMime === 'image/svg+xml'
    ? isSafeLegacySvg(buffer)
    : detectSafeImageMime(buffer) === expectedMime;
  if (!validContent) return new NextResponse(null, { status: 404 });

  return new NextResponse(buffer, {
    headers: {
      'Content-Type': expectedMime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-site',
    },
  });
}
