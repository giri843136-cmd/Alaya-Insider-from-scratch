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
  const source = bytes.toString('utf8').replace(/^\uFEFF/, '');
  if (source.length > 5_000_000) return false;

  // Keep SVG support deliberately static: only allow a small set of geometry
  // and definition elements, no namespaces, CSS, animation, scripting,
  // embedded documents, foreign objects, or external references.
  const clean = source
    .replace(/<\?xml[^?]*\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  if (/<!DOCTYPE|<!ENTITY|<\?|<\!/i.test(clean)) return false;

  const allowedTags = new Set([
    'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline',
    'polygon', 'defs', 'lineargradient', 'radialgradient', 'stop',
    'clippath', 'mask', 'symbol', 'use', 'title', 'desc',
  ]);
  const allowedAttributes = new Set([
    'xmlns', 'viewbox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
    'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'fill-rule',
    'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
    'opacity', 'fill-opacity', 'stroke-opacity', 'transform', 'offset',
    'stop-color', 'stop-opacity', 'id', 'href', 'preserveaspectratio',
    'vector-effect',
  ]);

  const tagPattern = /<\/?\s*([A-Za-z][A-Za-z0-9-]*)\b([^>]*)>/g;
  let tagCount = 0;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(clean)) !== null) {
    tagCount += 1;
    const tagName = match[1].toLowerCase();
    if (!allowedTags.has(tagName)) return false;

    const rawAttributes = match[2];
    const attributePattern = /\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*("[^"]*"|'[^']*')/g;
    let remainder = rawAttributes;
    let attributeMatch: RegExpExecArray | null;
    while ((attributeMatch = attributePattern.exec(rawAttributes)) !== null) {
      const name = attributeMatch[1].toLowerCase();
      const rawValue = attributeMatch[2].slice(1, -1);
      if (!allowedAttributes.has(name)) return false;
      if (/\b(?:javascript|data|https?):|\/\/|url\s*\(|@import/i.test(rawValue)) {
        if (!(name === 'xmlns' && rawValue === 'http://www.w3.org/2000/svg')) return false;
      }
      if (name === 'xmlns' && rawValue !== 'http://www.w3.org/2000/svg') return false;
      if (name === 'href' && !/^#[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/.test(rawValue)) return false;
      remainder = remainder.replace(attributeMatch[0], '');
    }
    remainder = remainder.replace(/\/\s*$/, '').trim();
    if (remainder) return false;
  }

  if (tagCount < 2 || !/^\s*<svg\b/i.test(clean) || !/<\/svg\s*>\s*$/i.test(clean)) return false;
  // No unmatched markup delimiters, which could hide malformed XML syntax
  // from the simple allowlist scanner.
  const textOnly = clean.replace(tagPattern, '');
  if (/[<>]/.test(textOnly)) return false;
  return true;
}
