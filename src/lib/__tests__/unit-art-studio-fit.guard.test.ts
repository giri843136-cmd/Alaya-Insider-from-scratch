/**
 * ART STUDIO — "fit whole image" source pins (owner ruling 2026-11-21).
 *
 * The behavioural half of this feature lives in image-render.test.ts, which
 * drives the real painter. This file pins the things a behavioural test cannot
 * see: that the editor has exactly ONE painter (so the preview cannot drift
 * from the export), that every slot defaults to fit, and that the storefront
 * did not quietly gain `object-contain` to compensate for the padding.
 *
 * Source pins read the repo through fs — the same pattern as
 * unit-art-studio-banner.guard.test.ts. Do not invent a `@/test-utils` module;
 * it does not exist here, and resolving it fails the whole suite.
 */
import fs from 'fs';
import path from 'path';

const readSrc = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

const EDITOR = 'src/components/admin/ImageCropEditor.tsx';
const RENDER = 'src/lib/image-render.ts';
const ART_PAGE = 'src/app/admin/art/page.tsx';
const STOREFRONT = 'src/app/(public)/category/[...slug]/page.tsx';

describe('ART STUDIO — fit mode wiring', () => {
  test('the painter exists and both modes live in it', () => {
    const src = readSrc(RENDER);
    expect(src).toMatch(/export function paintSlot/);
    expect(src).toMatch(/mode === 'fill'/);
    expect(src).toMatch(/fitRect\(/);
  });

  test('the editor uses the painter for BOTH the preview and the export', () => {
    const src = readSrc(EDITOR);
    // Two call sites: draw() for the preview canvas, save() for the export canvas.
    const calls = src.match(/paintSlot\(/g) ?? [];
    expect(calls.length).toBe(2);
    // ...and it does not paint the crop itself any more.
    expect(src).not.toMatch(/drawImage\(img, rect\.sx/);
    expect(src).toMatch(/paintSlot\(ctx, img, outWidth, outHeight/);
  });

  test('fit is the default and fill is still reachable', () => {
    const src = readSrc(EDITOR);
    expect(src).toMatch(/defaultMode = 'fit'/);
    expect(src).toMatch(/Fit — whole image visible/);
    expect(src).toMatch(/Fill — crop to frame/);
  });

  test('every slot in the studio opts into fit', () => {
    const src = readSrc(ART_PAGE);
    const matches = src.match(/defaultMode="fit"/g) ?? [];
    expect(matches).toHaveLength(3); // banner, phone banner, tile
  });

  test('transparent padding exports PNG, never a WebP with black bars', () => {
    const src = readSrc(EDITOR);
    expect(src).toMatch(/pad === 'transparent'/);
    expect(src).toMatch(/image\/png/);
  });

  test('a small upload is warned about, not blocked', () => {
    const src = readSrc(EDITOR);
    expect(src).toMatch(/isUpscaled\(/);
    expect(src).toMatch(/may look soft/);
  });

  test('the storefront never gained object-contain', () => {
    expect(readSrc(STOREFRONT)).not.toMatch(/object-contain/);
  });
});

/**
 * 2026-11-22 — the owner reported the same symptom after the merge, twice.
 * Neither of us could tell "the fix is wrong" from "the fix is not running",
 * so the panel now proves both things on its own screen.
 */
describe('ART STUDIO — the panel can be diagnosed from the screen', () => {
  test('the mode readout prints measured numbers, not a slogan', () => {
    const src = readSrc(EDITOR);
    expect(src).toContain('data-testid="mode-measure"');
    // The numbers come from the SAME functions the painter uses.
    expect(src).toMatch(/computeCropRect\(\{ imgW: dims\.w/);
    expect(src).toMatch(/fitRect\(dims\.w, dims\.h, aspect\)/);
  });

  test('the panel prints the build it is running', () => {
    const src = readSrc(ART_PAGE);
    expect(src).toContain('data-testid="panel-build"');
    expect(src).toContain("'/api/admin/build'");
  });

  test('the canvas repaints in the same frame as the mode change', () => {
    const src = readSrc(EDITOR);
    expect(src).toContain('useIsoLayoutEffect');
    // ...and never on the server, where there is no canvas.
    expect(src).toContain("typeof window !== 'undefined'");
  });
});
