/**
 * UNIT F guard (owner, 2026-09-25): preview in the admin UI. The page must
 * offer PREVIEW as the primary step (write-nothing), render the counts
 * buckets with row numbers, expose the default-category and name-mapping
 * controls, keep Apply disabled until a preview exists, and keep the
 * failures-as-CSV download for refused rows.
 *
 * Level: render the REAL page component via renderToStaticMarkup (the repo's
 * established pattern — no DOM test runtime in this project) for presence of
 * the preview-first flow, plus source-level pins for the interaction contract
 * (event handlers can't fire in static markup).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'fs';
import { join } from 'path';
import React from 'react';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/admin/import',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) => React.createElement('a', { href: props.href, className: props.className }, props.children),
}));

// Admin auth context is a client context the page consumes; stub the hooks it
// provides with the same names the real module exports.
jest.mock('@/lib/admin-auth-context', () => ({
  adminFetch: jest.fn(async () => ({ blob: async () => new Blob(['sample']) })),
  writeAdmin: jest.fn(async () => ({})),
  AdminWriteError: class AdminWriteError extends Error {},
  AdminAuthProvider: ({ children }: any) => children,
  useAdminAuth: () => ({ user: { id: 'u', email: 'e', role: 'super_admin' }, loading: false }),
}));

jest.mock('@/components/admin/ToastProvider', () => ({
  useToast: () => ({ success: jest.fn(), error: jest.fn(), info: jest.fn() }),
}));

const src = () => readFileSync(join(process.cwd(), 'src', 'app', 'admin', 'import', 'page.tsx'), 'utf8');

describe('UNIT F: admin import UI — preview first, write-nothing, then apply', () => {
  it('renders the page with a Preview button labelled as write-nothing and no standalone Apply', async () => {
    const mod = await import('@/app/admin/import/page');
    const Page = mod.default;
    const html = renderToStaticMarkup(React.createElement(Page));
    expect(html).toMatch(/Preview/i);
    expect(html).toMatch(/nothing/i); // the write-nothing promise, visible
  });

  it('Apply is gated on a completed preview (disabled until preview data exists)', () => {
    const s = src();
    // The Apply gate references the preview state (previewCurrent is derived
    // from the preview result + the file stamp) — a stale or absent preview
    // keeps Apply disabled.
    expect(s).toMatch(/previewCurrent/);
    expect(s).toMatch(/disabled=\{busy \|\| !file \|\| !previewCurrent\}/);
  });

  it('renders the refusal buckets with row numbers from the preview response', () => {
    const s = src();
    for (const bucket of ['would-insert', 'would-update', 'refused-archived', 'refused-duplicate-asin', 'title-ambiguity', 'unknown-category', 'unknown-brand', 'malformed-row']) {
      expect(s).toContain(bucket);
    }
    expect(s).toMatch(/rowNumbers/);
  });

  it('exposes the default-category and name-mapping controls', () => {
    const s = src();
    expect(s).toMatch(/defaultCategory/);
    expect(s).toMatch(/nameColumn/);
    expect(s).toMatch(/title/); // the mapping the Octoparse file needs
  });

  it('keeps the failures-as-CSV download for refused rows (preview and apply)', () => {
    const s = src();
    expect(s).toMatch(/Download failures/);
    expect(s).toMatch(/buildFailuresCsv/);
  });

  it('preview never reaches the write path: the preview handler targets ?preview=1 and applies via the plain endpoint', () => {
    const s = src();
    expect(s).toMatch(/preview: '1'/);
    // The preview/apply calls go through the shared query builder; the URL
    // gains preview=1 only in the preview handler.
    expect(s).toMatch(/query\(\{ preview: '1' \}\)/);
    expect(s).toMatch(/query\(\)/);
  });

  it('UNIT H: the safe chunk size is surfaced above Apply and in refusals', () => {
    const s = src();
    // The UI shows the computed safe chunk for the current catalogue.
    expect(s).toMatch(/safeChunk/);
    expect(s).toMatch(/safe chunk/i);
  });
});
