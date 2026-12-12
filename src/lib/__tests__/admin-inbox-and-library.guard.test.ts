/**
 * ADMIN INBOX + ART STUDIO LIBRARY (2026-11-21).
 *
 * Two gaps closed in the same pass, both invisible from the storefront:
 *
 *  1. contact_submissions was WRITTEN by /api/contact and READ by a GET that
 *     only ever rendered to a session — but no admin page ever called it, so
 *     an enquiry was stored and then unreadable. /admin/messages is the
 *     reader, and it writes through /api/admin/contact (owner decision #2:
 *     admin surfaces call /api/admin/* only).
 *
 *  2. Art Studio could only fill a slot by uploading again — a picture already

 *     in the media library could not be reused or re-cropped. The editor now
 *     offers "Choose from library" and adopts a same-origin /api/uploads URL
 *     into the SAME painter (no crossOrigin attribute: same-origin is enough,
 *     and a CORS-less host would taint the canvas and break Save).
 *
 * Source pins, in the repo's guard style: they fail if a later edit quietly
 * removes the wiring while leaving the page in place.
 */
import fs from 'fs';
import path from 'path';

const readSrc = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('ADMIN INBOX — the contact form has a reader', () => {
  const ROUTE = 'src/app/api/contact/route.ts';
  const TWIN = 'src/app/api/admin/contact/route.ts';
  const PAGE = 'src/app/admin/messages/page.tsx';
  const SHELL = 'src/components/admin/AdminShell.tsx';

  test('the public route marks read and deletes only for a session', () => {
    const src = readSrc(ROUTE);
    for (const method of ['export async function PATCH', 'export async function DELETE']) {
      const at = src.indexOf(method);
      expect(at).toBeGreaterThan(-1);
      const body = src.slice(at, at + 400);
      expect(body).toContain('getAuthUser()');
      expect(body).toContain('401');
    }
  });

  test('the admin twin re-exports GET, PATCH and DELETE', () => {
    const src = readSrc(TWIN);
    for (const m of ['GET', 'PATCH', 'DELETE']) expect(src).toContain(m);
  });

  test('the page reads through the admin namespace and writes through it', () => {
    const src = readSrc(PAGE);
    expect(src).toContain('/api/admin/contact');
    expect(src).not.toMatch(/adminFetch\('\/api\/contact'/);
  });

  test('the panel links to it', () => {
    expect(readSrc(SHELL)).toContain("'/admin/messages'");
  });
});

describe('ART STUDIO — reuse an image already in the library', () => {
  const EDITOR = 'src/components/admin/ImageCropEditor.tsx';

  test('the editor lists the media library', () => {
    expect(readSrc(EDITOR)).toContain('/api/admin/media');
  });

  test('a library image is adopted by the same painter as an upload', () => {
    const src = readSrc(EDITOR);
    // One adopt() feeding both paths keeps preview and export identical.
    expect(src).toContain('const adopt = (img: HTMLImageElement');
    expect(src).toContain('loadUrl');
  });

  test('the picker does not taint the canvas with a crossOrigin request', () => {
    const src = readSrc(EDITOR);
    // An assignment would make a CORS-less host taint the canvas; prose is fine.
    expect(src).not.toMatch(/crossOrigin\s*=/);
  });

  test('the visible limit matches the upload route (20 MB, not the old 5 MB)', () => {
    expect(readSrc(EDITOR)).toContain('20 MB');
    expect(readSrc(EDITOR)).not.toContain('up to 5 MB');
  });
});
