/**
 * /api/looks/cutout — the server-side accessory background-removal route.
 *
 * Pins the contract: local images only, a size ceiling, nosniff+Cache-Control
 * on success, 404 on anything the pipeline refuses, 429 when rate-limited.
 */
import { NextRequest } from 'next/server';

const holder: { blocked?: boolean } = {};
jest.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: !holder.blocked }),
  getClientIP: () => 'test',
}));

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { GET } from '@/app/api/looks/cutout/route';

const TMP_FILE = '__route-cutout-test-tmp.png';

async function makeTestFile(): Promise<string> {
  const file = path.join(process.cwd(), 'public', TMP_FILE);
  await sharp({
    create: { width: 8, height: 8, channels: 4, background: { r: 10, g: 10, b: 10, alpha: 1 } },
  })
    .png()
    .toFile(file);
  return file;
}

beforeEach(() => {
  holder.blocked = false;
});
afterEach(() => {
  fs.rmSync(path.join(process.cwd(), 'public', TMP_FILE), { force: true });
});

it('serves a transparent webp cutout for a valid local image', async () => {
  await makeTestFile();
  const res = await GET(new NextRequest(`http://localhost/api/looks/cutout?image=${encodeURIComponent('/' + TMP_FILE)}`));
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('image/webp');
  expect(res.headers.get('cache-control')).toContain('max-age=86400');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  const body = Buffer.from(await res.arrayBuffer());
  const meta = await sharp(body).metadata();
  expect(meta.format).toBe('webp');
  expect(meta.width).toBeLessThanOrEqual(640);
});

it('404s for a missing image, an over-long image param, traversal and absolute URLs', async () => {
  expect((await GET(new NextRequest('http://localhost/api/looks/cutout'))).status).toBe(404);
  const longUrl = `http://localhost/api/looks/cutout?image=${'a'.repeat(601)}`;
  expect((await GET(new NextRequest(longUrl))).status).toBe(404);
  expect((await GET(new NextRequest('http://localhost/api/looks/cutout?image=' + encodeURIComponent('/../etc/passwd')))).status).toBe(404);
  expect((await GET(new NextRequest('http://localhost/api/looks/cutout?image=' + encodeURIComponent('https://example.com/x.png')))).status).toBe(404);
  expect((await GET(new NextRequest('http://localhost/api/looks/cutout?image=' + encodeURIComponent('/images/__definitely-missing__.png')))).status).toBe(404);
});

it('429s when rate-limited', async () => {
  holder.blocked = true;
  await makeTestFile();
  const res = await GET(new NextRequest(`http://localhost/api/looks/cutout?image=${encodeURIComponent('/' + TMP_FILE)}`));
  expect(res.status).toBe(429);
});
