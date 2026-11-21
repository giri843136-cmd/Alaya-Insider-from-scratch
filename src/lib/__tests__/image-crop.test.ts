import { computeCropRect, coverSize, normalizeFocus, focusToCss, outputSize, clampZoom } from '../image-crop';

describe('coverSize', () => {
  it('takes a width slice when the source is wider than the frame', () => {
    // 1600x1000 into a 1:1 frame -> full height, square width
    expect(coverSize(1600, 1000, 1)).toEqual({ sw: 1000, sh: 1000 });
  });

  it('takes a height slice when the source is taller than the frame', () => {
    // 1000x1000 into a 3:1 frame -> full width, one third height
    expect(coverSize(1000, 1000, 3)).toEqual({ sw: 1000, sh: 1000 / 3 });
  });

  it('degenerates safely on nonsense input', () => {
    expect(coverSize(0, 100, 3)).toEqual({ sw: 0, sh: 0 });
    expect(coverSize(100, 100, 0)).toEqual({ sw: 0, sh: 0 });
  });
});

describe('computeCropRect', () => {
  it('centres a 3:1 window in a square source at zoom 1', () => {
    const r = computeCropRect({ imgW: 1000, imgH: 1000, aspect: 3, zoom: 1, cx: 0.5, cy: 0.5 });
    expect(r.sw).toBe(1000);
    expect(r.sh).toBe(333);
    expect(r.sx).toBe(0);
    expect(r.sy).toBe(333); // (1000 - 333) / 2 = 333.5 -> rounded
  });

  it('halves the window at zoom 2', () => {
    const r = computeCropRect({ imgW: 1000, imgH: 1000, aspect: 3, zoom: 2, cx: 0.5, cy: 0.5 });
    expect(r.sw).toBe(500);
    expect(r.sh).toBe(167);
  });

  it('never lets the window leave the source', () => {
    const left = computeCropRect({ imgW: 1000, imgH: 1000, aspect: 3, zoom: 2, cx: -5, cy: 0.5 });
    expect(left.sx).toBe(0);
    const right = computeCropRect({ imgW: 1000, imgH: 1000, aspect: 3, zoom: 2, cx: 5, cy: 0.5 });
    expect(right.sx).toBe(500); // imgW - sw
    const bottom = computeCropRect({ imgW: 1000, imgH: 1000, aspect: 3, zoom: 2, cx: 0.5, cy: 9 });
    expect(bottom.sy).toBe(833); // imgH - sh
  });

  it('keeps the requested aspect ratio exactly', () => {
    const r = computeCropRect({ imgW: 2400, imgH: 800, aspect: 3, zoom: 1.7, cx: 0.3, cy: 0.4 });
    expect(Math.abs(r.sw / r.sh - 3)).toBeLessThan(0.02);
  });

  it('clamps zoom into range rather than producing a zero window', () => {
    expect(clampZoom(0)).toBe(1);
    expect(clampZoom(-4)).toBe(1);
    expect(clampZoom(99)).toBe(6);
    const r = computeCropRect({ imgW: 800, imgH: 800, aspect: 1, zoom: 0, cx: 0.5, cy: 0.5 });
    expect(r.sw).toBe(800);
  });

  it('returns zeros when there is no image', () => {
    expect(computeCropRect({ imgW: 0, imgH: 0, aspect: 3, zoom: 1, cx: 0.5, cy: 0.5 }))
      .toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 });
  });
});

describe('outputSize', () => {
  it('honours the target when the crop is large enough', () => {
    // 2400x800 slice into a 2400x800 export -> exact
    expect(outputSize({ sx: 0, sy: 0, sw: 2400, sh: 800 }, 2400, 800)).toEqual({ w: 2400, h: 800 });
  });

  it('scales down instead of upscaling a small crop', () => {
    const out = outputSize({ sx: 0, sy: 0, sw: 600, sh: 200 }, 2400, 800);
    expect(out.w).toBe(600);
    expect(out.h).toBe(200);
  });
});

describe('focus helpers', () => {
  it('accepts well-formed values', () => {
    expect(normalizeFocus('20% 40%')).toBe('20% 40%');
    expect(normalizeFocus('  0%   100% ')).toBe('0% 100%');
  });

  it('rejects junk instead of injecting it into a style attribute', () => {
    expect(normalizeFocus('center')).toBeNull();
    expect(normalizeFocus('50%,30%')).toBeNull();
    expect(normalizeFocus('url(evil)')).toBeNull();
    expect(normalizeFocus('')).toBeNull();
    expect(normalizeFocus(undefined)).toBeNull();
  });

  it('falls back to the shipped default when unset', () => {
    expect(focusToCss(null)).toBe('50% 30%');
    expect(focusToCss('25% 75%')).toBe('25% 75%');
    expect(focusToCss('garbage')).toBe('50% 30%');
  });
});
