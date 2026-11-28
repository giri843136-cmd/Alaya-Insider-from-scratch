import {
  detectSafeImageMime,
  imageExtension,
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

  it('chooses a canonical extension from detected content type', () => {
    expect(imageExtension('image/jpeg')).toBe('.jpg');
    expect(imageExtension('image/avif')).toBe('.avif');
    expect(imageExtension('image/svg+xml' as never)).toBeUndefined();
  });

  it('keeps only a safe leaf name for media metadata', () => {
    expect(safeOriginalFilename('../../private\\payload.png')).toBe('payload.png');
    expect(safeOriginalFilename('  photo\u0000.png  ')).toBe('photo.png');
    expect(safeOriginalFilename(null)).toBe('uploaded-image');
  });
});
