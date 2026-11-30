/**
 * GUARD — "stored in media" must mean "served to the browser".
 *
 * Owner, 2026-11-30: "images are stored in media but its not appearing in
 * product details". Between a file on disk and a photograph on the page there is
 * exactly one gate: the serving decision in `openServedMedia`, used by
 * `/api/uploads/[filename]`. That gate must be tested on its own, because a
 * broken gate looks identical to missing data from every other angle — the media
 * library lists the row, the product references the path, and nothing renders.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(96, 7)]);

let mediaDir: string;

beforeEach(() => {
  mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-serve-'));
  process.env.ALAYA_MEDIA_DIR = mediaDir;
  jest.resetModules();
});

afterEach(() => {
  fs.rmSync(mediaDir, { recursive: true, force: true });
  delete process.env.ALAYA_MEDIA_DIR;
});

const load = () => require('@/lib/media-serve') as typeof import('@/lib/media-serve');

describe('the serving gate', () => {
  it('serves a stored image with its real content type', () => {
    fs.writeFileSync(path.join(mediaDir, 'drive-abc123.jpg'), JPEG);
    const served = load().openServedMedia('drive-abc123.jpg');
    expect(served.ok).toBe(true);
    if (!served.ok) return;
    expect(served.mime).toBe('image/jpeg');
    expect(served.buffer.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  });

  it('refuses a name whose bytes are not that image type — a filename is not evidence', () => {
    fs.writeFileSync(path.join(mediaDir, 'evil.jpg'), '<!doctype html><script>alert(1)</script>');
    const served = load().openServedMedia('evil.jpg');
    expect(served.ok).toBe(false);
    if (served.ok) return;
    expect(served.status).toBe(404);
    expect(served.reason).toMatch(/bytes are not image\/jpeg/);
  });

  it('refuses anything that is not a bare filename', () => {
    fs.mkdirSync(path.join(mediaDir, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(mediaDir, 'nested', 'x.jpg'), JPEG);
    const { openServedMedia } = load();
    for (const bad of ['../secret.jpg', 'nested/x.jpg', 'nested\\x.jpg', '/etc/passwd']) {
      const served = openServedMedia(bad);
      expect(served.ok).toBe(false);
      if (served.ok) continue;
      expect(served.status).toBe(400);
    }
  });

  it('says "no such file" for a missing image rather than pretending it served one', () => {
    const served = load().openServedMedia('nothing-here.jpg');
    expect(served.ok).toBe(false);
    if (served.ok) return;
    expect(served.status).toBe(404);
    expect(served.reason).toMatch(/no such file/);
  });

  it('serves exactly the bytes the importer stored, through the route too', async () => {
    fs.writeFileSync(path.join(mediaDir, 'drive-roundtrip.jpg'), JPEG);
    const { GET } = require('@/app/api/uploads/[filename]/route');
    const res = await GET(new Request('http://localhost/api/uploads/drive-roundtrip.jpg') as any, {
      params: Promise.resolve({ filename: 'drive-roundtrip.jpg' }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.equals(JPEG)).toBe(true);
  });

  it('answers 404 (not 500) for an image that is not there, so the page fails one picture, not the request', async () => {
    const { GET } = require('@/app/api/uploads/[filename]/route');
    const res = await GET(new Request('http://localhost/api/uploads/gone.jpg') as any, {
      params: Promise.resolve({ filename: 'gone.jpg' }),
    });
    expect(res.status).toBe(404);
  });
});
