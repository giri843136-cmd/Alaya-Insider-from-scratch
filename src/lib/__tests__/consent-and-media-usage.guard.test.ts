/**
 * CONSENT + MEDIA USAGE (2026-11-22).
 *
 * Two things the owner could not see were wrong, both invisible from the
 * storefront:
 *
 *  1. Analytics. `layout.tsx` emitted the gtag script to EVERY visitor as soon
 *     as NEXT_PUBLIC_ANALYTICS_ID existed — no consent step, no way to refuse,
 *     no record of the choice. GA now mounts from ConsentAnalytics and only
 *     after the visitor agrees; with no analytics ID configured the component
 *     is not rendered at all, so the storefront markup is unchanged.
 *
 *  2. Media orphans. The library could not answer "is this file used?" — the
 *     last real database held 5 rows with only 1 referenced. The API now
 *     reports used_count/in_use for every row and the panel offers a
 *     PREVIEW-then-delete sweep instead of a silent purge.
 *
 * Source pins, in the repo's guard style: they fail if a later edit puts the
 * analytics script back in the layout or drops the usage hint.
 */
import fs from 'fs';
import path from 'path';

const readSrc = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('ANALYTICS — nothing loads before consent', () => {
  const LAYOUT = 'src/app/layout.tsx';
  const GATE = 'src/components/analytics/ConsentAnalytics.tsx';

  test('the layout no longer emits a tag-manager script itself', () => {
    const src = readSrc(LAYOUT);
    expect(src).not.toContain('googletagmanager');
    expect(src).not.toContain('ga4-init');
  });

  test('the layout mounts the gate only when an analytics id exists', () => {
    const src = readSrc(LAYOUT);
    expect(src).toContain('ConsentAnalytics');
    expect(src).toMatch(/GA_ID\s*&&\s*<ConsentAnalytics/);
  });

  test('the gate emits GA only for a granted choice', () => {
    const src = readSrc(GATE);
    expect(src).toContain("choice === 'granted' &&");
    expect(src).toContain('googletagmanager');
    // The script must live inside the granted branch, not above it.
    expect(src.indexOf("choice === 'granted'")).toBeLessThan(src.indexOf('googletagmanager'));
  });

  test('declining is remembered, and the page still works', () => {
    const src = readSrc(GATE);
    expect(src).toContain("'denied'");
    expect(src).toContain("localStorage.setItem");
    expect(src).toContain('alaya.consent');
  });

  test('a returning visitor does not get asked again', () => {
    const src = readSrc(GATE);
    expect(src).toContain('localStorage.getItem');
  });
});

describe('MEDIA LIBRARY — "is this file used?"', () => {
  const API = 'src/app/api/media/route.ts';
  const PAGE = 'src/app/admin/media/page.tsx';

  test('the API reports usage per row', () => {
    const src = readSrc(API);
    expect(src).toContain('USAGE_SOURCES');
    expect(src).toContain('used_count');
    expect(src).toContain('in_use');
  });

  test('every place a file can be referenced is scanned', () => {
    const src = readSrc(API);
    for (const table of ['categories', 'products', 'hero_slides', 'collections', 'articles', 'brands']) {
      expect(src).toContain(`['${table}'`);
    }
    // The banner slots Art Studio writes must be covered too.
    expect(src).toContain('banner_image');
    expect(src).toContain('banner_image_mobile');
  });

  test('a schema without a table cannot make the route throw', () => {
    const src = readSrc(API);
    expect(src).toContain('PRAGMA table_info');
    expect(src).toContain('catch');
  });

  test('deletion is preview-first, never silent', () => {
    const src = readSrc(PAGE);
    expect(src).toContain('Review unused');
    expect(src).toMatch(/not referenced by any category/);
  });

  test('the grid marks unused files', () => {
    const src = readSrc(PAGE);
    expect(src).toContain("'unused'");
    expect(src).toContain('used ×');
  });
});

describe('ART STUDIO — the mode switch says what it did', () => {
  const EDITOR = 'src/components/admin/ImageCropEditor.tsx';

  test('the panel reports the measured outcome, not the button that was pressed', () => {
    const src = readSrc(EDITOR);
    expect(src).toContain('data-testid="mode-status"');
    expect(src).toContain('frameMatchesImage');
    expect(src).toMatch(/already has the frame/i);
  });

  test('switching modes resets the geometry the other mode accumulated', () => {
    const src = readSrc(EDITOR);
    expect(src).toContain('const chooseMode');
    const body = src.slice(src.indexOf('const chooseMode'), src.indexOf('const fail = useCallback'));
    expect(body).toContain('setZoom(DEFAULT_RENDER_STATE.zoom)');
    expect(body).toContain('setOffX(0)');
  });

  test('the padding guide is preview-only — the export path never strokes it', () => {
    const src = readSrc(EDITOR);
    const drawAt = src.indexOf('const draw = useCallback');
    const guideAt = src.indexOf('setLineDash');
    const saveAt = src.indexOf('const save = () =>');
    expect(guideAt).toBeGreaterThan(drawAt);
    expect(saveAt).toBeGreaterThan(guideAt); // the guide lives before save(), inside draw()
    // And the export painter call itself is untouched by any guide code.
    const exportCall = src.slice(saveAt, saveAt + 1200);
    expect(exportCall).not.toContain('setLineDash');
  });
});
