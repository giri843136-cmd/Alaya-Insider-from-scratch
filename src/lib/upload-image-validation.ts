export type SafeImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'image/avif';

const EXTENSION_BY_MIME: Record<SafeImageMime, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
};

/**
 * Determine the actual raster format from bytes, never from a browser-supplied
 * filename or Content-Type. Active SVG uploads are deliberately not accepted:
 * they are an unnecessary script-capable format for product/editorial photos.
 */
export function detectSafeImageMime(bytes: Buffer): SafeImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) {
    return 'image/gif';
  }
  if (
    bytes.length >= 16 &&
    bytes.toString('ascii', 4, 8) === 'ftyp' &&
    /^(avif|avis)$/.test(bytes.toString('ascii', 8, 12))
  ) {
    return 'image/avif';
  }
  return null;
}

export function imageExtension(mime: SafeImageMime): string {
  return EXTENSION_BY_MIME[mime];
}

export function safeOriginalFilename(value: unknown): string {
  if (typeof value !== 'string') return 'uploaded-image';
  const leaf = value.replace(/\\/g, '/').split('/').pop() || 'uploaded-image';
  return leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 180) || 'uploaded-image';
}
