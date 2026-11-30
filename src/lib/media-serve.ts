/**
 * ONE ANSWER TO "CAN THIS UPLOAD BE SERVED?" (owner, 2026-11-30).
 *
 * He reported: "images are stored in media but its not appearing in product
 * details". The media library listed them, the products referenced them, and
 * nothing appeared — the only thing between the file on disk and the browser is
 * the serving boundary in `app/api/uploads/[filename]`: containment, extension,
 * and a byte-level check that the file really is the image its name claims.
 *
 * That boundary lived only inside the route, so nothing else could answer the
 * question — not a test, not the health panel, not a diagnostic. It is a plain
 * function now, used by the route, by the health/version panels and by the
 * guard that pins it. The route keeps its own status codes; this module owns the
 * decision.
 */
import fs from 'node:fs';
import path from 'node:path';
import { detectSafeImageMime, isSafeLegacySvg, type SafeImageMime } from './upload-image-validation';
import { ensureMediaStorage, resolveMediaStorage } from './media-storage';

export const MIME_BY_EXTENSION: Record<string, SafeImageMime | 'image/svg+xml'> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

export type ServedMedia =
  | { ok: true; buffer: Buffer; mime: SafeImageMime | 'image/svg+xml' }
  | { ok: false; status: 400 | 404; reason: string };

/** The directory the serving route reads — the same one the importer writes. */
export function servedMediaDir(): string {
  const storage = resolveMediaStorage();
  return storage.persistent ? ensureMediaStorage().dir : storage.dir;
}

/**
 * Decide whether one upload can be served, and hand back the bytes when it can.
 * A bare filename only: anything resembling a path is refused before the file
 * system is touched.
 */
export function openServedMedia(filename: string): ServedMedia {
  const sanitized = path.basename(filename);
  if (
    sanitized !== filename ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\')
  ) {
    return { ok: false, status: 400, reason: 'invalid filename' };
  }

  let uploadsReal: string;
  try {
    uploadsReal = fs.realpathSync(servedMediaDir());
  } catch (error: any) {
    // A media directory that cannot be resolved means nothing can be served.
    // The browser gets the same empty 404 it gets for any absent picture (an
    // image URL is not a place to explain a deployment), but the REASON is
    // carried on the result so the health panel and /api/version can say it out
    // loud — that is the difference between "no image" and "no media storage".
    return {
      ok: false,
      status: 404,
      reason: `the media directory cannot be resolved (${error?.code || error?.message || 'unknown error'})`,
    };
  }

  const filePath = path.join(uploadsReal, sanitized);
  if (!fs.existsSync(filePath)) return { ok: false, status: 404, reason: 'no such file' };

  let real: string;
  try {
    real = fs.realpathSync(filePath);
  } catch {
    return { ok: false, status: 404, reason: 'no such file' };
  }
  if (!real.startsWith(uploadsReal + path.sep)) return { ok: false, status: 404, reason: 'outside the media directory' };

  const expectedMime = MIME_BY_EXTENSION[path.extname(sanitized).toLowerCase()];
  if (!expectedMime) return { ok: false, status: 404, reason: 'not an image extension' };

  let buffer: Buffer;
  try {
    buffer = fs.readFileSync(real);
  } catch {
    return { ok: false, status: 404, reason: 'the file could not be read' };
  }

  // The extension is not trusted either: verify bytes at the public serving
  // boundary so a renamed HTML/script payload cannot be served as an image.
  const validContent =
    expectedMime === 'image/svg+xml' ? isSafeLegacySvg(buffer) : detectSafeImageMime(buffer) === expectedMime;
  if (!validContent) {
    return {
      ok: false,
      status: 404,
      reason: `the bytes are not ${expectedMime} (a name that lies about its content is not served)`,
    };
  }

  return { ok: true, buffer, mime: expectedMime };
}
