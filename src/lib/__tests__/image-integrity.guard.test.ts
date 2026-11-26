/**
 * GUARD — a broken image reference must be visible to the owner, not to a
 * customer.
 *
 * Owner report (2026-11-26): "in workspace images are opening but when i try to
 * open in other devices images are not opening." That is the signature of a
 * database that travelled and files that did not: the row says
 * /images/…/angle.jpg, the host never received public/images, and the page
 * renders with an <img> that 404s.
 *
 * What is pinned here:
 *   - a static reference resolves only when the file is really in public/;
 *   - an upload reference resolves only in uploads/images, and path traversal
 *     is never "found";
 *   - absolute/off-site URLs are NOT ours to verify and are never reported as
 *     missing (we do not assert on somebody else's server);
 *   - a malformed gallery JSON is a data problem, not a false alarm storm;
 *   - the report counts what it checked, so "ok" can never mean "checked 0"
 *     without saying so.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { checkImageIntegrity } from '@/lib/image-integrity';

describe('image integrity', () => {
  let root: string;

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'img-integrity-'));
    fs.mkdirSync(path.join(root, 'public', 'images', 'products'), { recursive: true });
    fs.writeFileSync(path.join(root, 'public', 'images', 'products', 'present.jpg'), 'x');
    fs.mkdirSync(path.join(root, 'uploads', 'images'), { recursive: true });
    fs.writeFileSync(path.join(root, 'uploads', 'images', 'uploaded.jpg'), 'x');
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('passes when every referenced file is really there', () => {
    const report = checkImageIntegrity(
      [{ slug: 'a', primary_image: '/images/products/present.jpg', gallery_images: '["/api/uploads/uploaded.jpg"]' }],
      root,
    );
    expect(report).toMatchObject({ checked: 2, missing: [], ok: true, productsWithImages: 1 });
  });

  it('catches the reported case: the row exists, the file does not', () => {
    const report = checkImageIntegrity(
      [{ slug: 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a', primary_image: '/images/products/never-deployed.jpg' }],
      root,
    );
    expect(report.ok).toBe(false);
    expect(report.missing).toEqual([
      { slug: 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a', path: '/images/products/never-deployed.jpg', kind: 'static' },
    ]);
  });

  it('checks the gallery too, not just the primary image', () => {
    const report = checkImageIntegrity(
      [{ slug: 'b', primary_image: '/images/products/present.jpg', gallery_images: ['/images/products/gone.jpg'] as any }],
      root,
    );
    expect(report.missing.map((m) => m.path)).toEqual(['/images/products/gone.jpg']);
  });

  it('never treats an upload as a static file, or vice versa', () => {
    const uploadRef = checkImageIntegrity([{ slug: 'c', primary_image: '/api/uploads/uploaded.jpg' }], root);
    expect(uploadRef.ok).toBe(true);

    // same filename, wrong family: there is no public/ copy
    const crossCheck = checkImageIntegrity([{ slug: 'd', primary_image: '/images/uploaded.jpg' }], root);
    expect(crossCheck.ok).toBe(false);
  });

  it('refuses to walk out of the uploads directory', () => {
    const report = checkImageIntegrity([{ slug: 'e', primary_image: '/api/uploads/../../data/alaya.db' }], root);
    expect(report.ok).toBe(false);
  });

  it('does not report off-site or absolute URLs — not ours to verify', () => {
    const report = checkImageIntegrity(
      [
        { slug: 'f', primary_image: 'https://m.media-amazon.com/images/I/x.jpg' },
        { slug: 'g', primary_image: '//cdn.example/x.jpg' },
        { slug: 'h', primary_image: 'data:image/png;base64,AAA' },
      ],
      root,
    );
    expect(report.missing).toEqual([]);
    expect(report.checked).toBe(0);
    expect(report.ok).toBe(true);
  });

  it('survives a malformed gallery without inventing failures', () => {
    const report = checkImageIntegrity([{ slug: 'i', primary_image: null, gallery_images: '{not json' }], root);
    expect(report).toMatchObject({ checked: 0, missing: [], ok: true });
  });

  it('reports how much it actually looked at', () => {
    const report = checkImageIntegrity([{ slug: 'j' }], root);
    expect(report.checked).toBe(0);
    expect(report.productsWithImages).toBe(0);
  });
});
