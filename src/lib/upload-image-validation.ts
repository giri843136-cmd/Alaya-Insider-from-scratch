export type SafeImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'image/avif' | 'image/svg+xml';

const EXTENSION_BY_MIME: Record<SafeImageMime, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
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

/**
 * Legacy SVGs may already exist from older admin uploads. They are no longer
 * accepted for new uploads, but are served only when they are a simple SVG
 * document without script-capable or externally-referenced features. The
 * serving route additionally applies a restrictive sandbox CSP.
 */
export function isSafeLegacySvg(bytes: Buffer): boolean {
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  if (text.length > 5_000_000) return false;
  if (!/^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/i.test(text)) return false;
  if (/<!DOCTYPE|<!ENTITY|xml-stylesheet|<\s*(?:script|style|foreignObject|iframe|object|embed|animate|animateTransform|animateMotion|set)\b/i.test(text)) return false;  if (/\son[a-z]+\s*=/i.test(text)) return false;
  // SVG links are limited to local fragment references. Any other href,
  // including entity-encoded schemes or remote URLs, is rejected.
  const hrefValues = Array.from(text.matchAll(/\b(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi));
  if (hrefValues.some((match) => !/^#[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/.test(match[1] ?? match[2] ?? ''))) return false;  if (/url\s*\(|@import|<image\b/i.test(text)) return false;
  return true;
}
