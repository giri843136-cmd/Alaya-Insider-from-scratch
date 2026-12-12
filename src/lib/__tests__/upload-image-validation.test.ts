import {
  detectSafeImageMime,
  imageExtension,
  isSafeLegacySvg,
  safeOriginalFilename,
} from '@/lib/upload-image-validation';

describe('uploaded image content validation', () => {
  it('recognises content signatures instead of trusting filename extensions', () => {
    expect(detectSafeImageMime(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe('image/jpeg');
    expect(detectSafeImageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(detectSafeImageMime(Buffer.from('RIFF0000WEBP'))).toBe('image/webp');
    expect(detectSafeImageMime(Buffer.from('GIF89a'))).toBe('image/gif');
    expect(detectSafeImageMime(Buffer.from('0000ftypavif0000'))).toBe('image/avif');
  });

  it('rejects HTML, JavaScript, SVG and arbitrary binary payloads', () => {
    expect(detectSafeImageMime(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(detectSafeImageMime(Buffer.from('<svg onload="alert(1)"></svg>'))).toBeNull();
    expect(detectSafeImageMime(Buffer.from([0x00, 0x01, 0x02, 0x03]))).toBeNull();
  });

  it('permits safe vector assets but rejects script-capable SVG features', () => {
    expect(isSafeLegacySvg(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'))).toBe(true);
    expect(isSafeLegacySvg(Buffer.from('<svg onload="alert(1)"></svg>'))).toBe(false);
    expect(isSafeLegacySvg(Buffer.from('<svg><script>alert(1)</script></svg>'))).toBe(false);
    expect(isSafeLegacySvg(Buffer.from('<svg><animate attributeName="href" to="javascript:alert(1)"/></svg>'))).toBe(false);
    expect(isSafeLegacySvg(Buffer.from('<!DOCTYPE svg><svg></svg>'))).toBe(false);
    expect(isSafeLegacySvg(Buffer.from('<svg><image href="https://attacker.example/x"/></svg>'))).toBe(false);
    expect(isSafeLegacySvg(Buffer.from('<svg><use href="&#x23;icon"/></svg>'))).toBe(false);
    expect(isSafeLegacySvg(Buffer.from('<svg><use href="#icon"/></svg>'))).toBe(true);
    expect(isSafeLegacySvg(Buffer.from('<svg><style>@import url(https://evil.example/x)</style></svg>'))).toBe(false);
  });

  it('chooses a canonical extension from detected content type', () => {
    expect(imageExtension('image/jpeg')).toBe('.jpg');
    expect(imageExtension('image/avif')).toBe('.avif');
    expect(imageExtension('image/svg+xml')).toBe('.svg');
  });

  it('keeps only a safe leaf name for media metadata', () => {
    expect(safeOriginalFilename('../../private\\payload.png')).toBe('payload.png');
    expect(safeOriginalFilename('  photo\u0000.png  ')).toBe('photo.png');
    expect(safeOriginalFilename(null)).toBe('uploaded-image');
  });
});
