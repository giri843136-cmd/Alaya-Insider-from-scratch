/**
 * paintSlot — the painter, tested behaviourally rather than by source pins.
 *
 * The promise to the owner is concrete: "whatever the ratio I upload it should
 * automatically adjust the image into that format, entire image should be
 * visible." A comment cannot keep that promise and a screenshot cannot prove
 * it. So this suite drives the real painter with a recording 2D context and
 * asserts on the draw calls it makes:
 *
 *   - fit mode draws the WHOLE source (0,0,W,H -> inside the frame, never out)
 *   - the fitted box never leaves the canvas, at any source ratio
 *   - the leftover space is filled (blur/solid), or left empty when transparent
 *   - fill mode still crops, exactly as before
 */
import { paintSlot, canvasFilterSupported, frameMatchesImage, DEFAULT_RENDER_STATE, type RenderState } from '../image-render';

type Call = { kind: 'draw' | 'fill'; args: number[]; style?: string };

/** A 2D-context stand-in that records what the painter asked for. */
function recordingCtx() {
  const calls: Call[] = [];
  const ctx = {
    filter: 'none',
    fillStyle: '',
    clearRect: () => {},
    fillRect: (x: number, y: number, w: number, h: number) => {
      calls.push({ kind: 'fill', args: [x, y, w, h], style: ctx.fillStyle });
    },
    drawImage: (_img: unknown, ...a: number[]) => { calls.push({ kind: 'draw', args: a }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const portrait = { naturalWidth: 900, naturalHeight: 1600 };
const landscape = { naturalWidth: 2400, naturalHeight: 800 };

const state = (over: Partial<RenderState> = {}): RenderState => ({ ...DEFAULT_RENDER_STATE, ...over });

describe('paintSlot — fit mode', () => {
  it('draws the entire source image, not a crop of it', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit' }));

    const whole = calls.find((c) => c.kind === 'draw' && c.args[0] === 0 && c.args[1] === 0
      && c.args[2] === portrait.naturalWidth && c.args[3] === portrait.naturalHeight);
    expect(whole).toBeTruthy();
  });

  it('places the portrait inside the frame with equal side space', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit', pad: 'solid' }));

    // Last draw call is the fitted picture: sx,sy,sw,sh,dx,dy,dw,dh
    const fitted = calls.filter((c) => c.kind === 'draw').pop()!;
    const [, , , , dx, dy, dw, dh] = fitted.args;
    expect(dw).toBe(450);                 // 0.1875 * 2400
    expect(dh).toBe(800);                 // full height
    expect(dy).toBe(0);
    expect(dx).toBe(Math.round((2400 - 450) / 2));
    expect(dx + dw).toBeLessThanOrEqual(2400);
    expect(dy + dh).toBeLessThanOrEqual(800);
  });

  it('never draws outside the canvas, for any source ratio', () => {
    const sources = [
      { naturalWidth: 300, naturalHeight: 2000 },
      { naturalWidth: 2000, naturalHeight: 300 },
      { naturalWidth: 1000, naturalHeight: 1000 },
      { naturalWidth: 1, naturalHeight: 1 },
    ];
    for (const img of sources) {
      for (const aspect of [1, 4 / 3, 16 / 9, 3]) {
        const { ctx, calls } = recordingCtx();
        paintSlot(ctx, img, 1200, Math.round(1200 / aspect), aspect, state({ mode: 'fit' }));
        const fitted = calls.filter((c) => c.kind === 'draw').pop();
        if (!fitted) continue; // degenerate 1x1 into extreme ratios may no-op
        const [, , , , dx, dy, dw, dh] = fitted.args;
        const w = 1200, h = Math.round(1200 / aspect);
        expect(dx).toBeGreaterThanOrEqual(0);
        expect(dy).toBeGreaterThanOrEqual(0);
        expect(dx + dw).toBeLessThanOrEqual(w);
        expect(dy + dh).toBeLessThanOrEqual(h);
      }
    }
  });

  it('covers exactly when the upload already matches the frame', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, landscape, 2400, 800, 3, state({ mode: 'fit', pad: 'solid' }));
    const fitted = calls.filter((c) => c.kind === 'draw').pop()!;
    expect(fitted.args.slice(4)).toEqual([0, 0, 2400, 800]);
  });

  it('fills the background for solid padding', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit', pad: 'solid', padColor: '#123456' }));
    const fill = calls.find((c) => c.kind === 'fill');
    expect(fill).toBeTruthy();
    expect(fill!.style).toBe('#123456');
    expect(fill!.args).toEqual([0, 0, 2400, 800]);
  });

  it('leaves the background empty for transparent padding (PNG export)', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit', pad: 'transparent' }));
    expect(calls.some((c) => c.kind === 'fill')).toBe(false);
    expect(calls.filter((c) => c.kind === 'draw')).toHaveLength(1); // just the picture
  });

  it('nudges the picture inside the padding, never out of it', () => {
    const { ctx, calls } = recordingCtx();
    // Far past the slack: the clamp must keep the whole picture on canvas.
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit', pad: 'solid', offX: 5, offY: 5 }));
    const fitted = calls.filter((c) => c.kind === 'draw').pop()!;
    const [, , , , dx, dy, dw, dh] = fitted.args;
    expect(dx).toBeGreaterThanOrEqual(0);
    expect(dy).toBeGreaterThanOrEqual(0);
    expect(dx + dw).toBeLessThanOrEqual(2400);
    expect(dy + dh).toBeLessThanOrEqual(800);
    // At the far edge the picture sits flush against the frame edge.
    expect(dx).toBe(2400 - 450);
  });

  it('still centres when no nudge is set', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit', pad: 'solid' }));
    const fitted = calls.filter((c) => c.kind === 'draw').pop()!;
    expect(fitted.args[4]).toBe(Math.round((2400 - 450) / 2));
  });

  it('paints a backdrop behind the picture for blur padding', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fit', pad: 'blur' }));
    const draws = calls.filter((c) => c.kind === 'draw');
    // Either a blurred cover pass, or (no filter support) a cover pass + a scrim.
    expect(draws.length).toBeGreaterThanOrEqual(2);
    expect(draws[0].args[6]).toBe(2400); // backdrop spans the frame
    expect(draws[0].args[7]).toBe(800);
  });
});

describe('paintSlot — fill mode is unchanged', () => {
  it('crops instead of padding, and draws no background', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 2400, 800, 3, state({ mode: 'fill', zoom: 1 }));
    const draws = calls.filter((c) => c.kind === 'draw');
    expect(draws).toHaveLength(1);
    expect(calls.some((c) => c.kind === 'fill')).toBe(false);
    const [sx, sy, sw, sh, dx, dy, dw, dh] = draws[0].args;
    expect(dx).toBe(0);
    expect(dy).toBe(0);
    expect(dw).toBe(2400);
    expect(dh).toBe(800);
    // The source rect is a CROP of the portrait: full width, one third height.
    expect(sw).toBe(900);
    expect(sh).toBe(300);
    expect(sx).toBe(0);
    expect(sy).toBe(650); // centred vertically
  });
});

describe('paintSlot — degenerate input', () => {
  it('draws nothing for a zero-sized canvas', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, portrait, 0, 0, 3, state({ mode: 'fit' }));
    expect(calls).toHaveLength(0);
  });

  it('draws nothing for an unreadable image', () => {
    const { ctx, calls } = recordingCtx();
    paintSlot(ctx, { naturalWidth: 0, naturalHeight: 0 }, 2400, 800, 3, state({ mode: 'fit' }));
    expect(calls.filter((c) => c.kind === 'draw')).toHaveLength(0);
  });
});

/**
 * OWNER REPORT (2026-11-22): "when I click Fit / Fill I don't see any changes."
 *
 * He was describing a real property of the painter, not a broken button: when
 * the picture already has the frame's shape, fit and fill draw the SAME
 * rectangle. These tests pin both halves — the coincidence, so nobody "fixes"
 * it later by inventing a fake difference, and the difference itself, so a
 * matched-ratio report can never be confused with a dead control.
 */
describe('fit vs fill — when they can and cannot differ', () => {
  const banner = { naturalWidth: 900, naturalHeight: 300 }; // exactly 3:1

  it('match: fit and fill draw the identical rectangle', () => {
    const a = recordingCtx();
    const b = recordingCtx();
    paintSlot(a.ctx, banner, 2400, 800, 3, state({ mode: 'fit' }));
    paintSlot(b.ctx, banner, 2400, 800, 3, state({ mode: 'fill' }));

    // Fit paints a blur backdrop and then the picture; the PICTURE is the last
    // draw, and that is the one the owner sees.
    const picture = (c: typeof a) => c.calls.filter((x) => x.kind === 'draw').map((x) => x.args.join(',')).at(-1);
    expect(picture(a)).toBe(picture(b));
    expect(picture(a)).toBe('0,0,900,300,0,0,2400,800');
  });

  it('no match: the two modes draw visibly different rectangles', () => {
    const a = recordingCtx();
    const b = recordingCtx();
    paintSlot(a.ctx, portrait, 2400, 800, 3, state({ mode: 'fit' }));
    paintSlot(b.ctx, portrait, 2400, 800, 3, state({ mode: 'fill' }));

    const drawn = (c: typeof a) => c.calls.filter((x) => x.kind === 'draw').map((x) => x.args.join(','));
    expect(drawn(a)).not.toEqual(drawn(b));
  });

  it('frameMatchesImage reports the matched case the panel warns about', () => {
    expect(frameMatchesImage(900, 300, 3)).toBe(true);          // exact 3:1
    expect(frameMatchesImage(1600, 1600 / 3, 3)).toBe(true);    // exact, non-integer
    expect(frameMatchesImage(909, 300, 3)).toBe(true);          // 1.0% off — invisible band
    expect(frameMatchesImage(1248, 400, 3)).toBe(false);        // 4.0% off — visible band
    expect(frameMatchesImage(900, 1600, 3)).toBe(false);        // portrait
    expect(frameMatchesImage(0, 300, 3)).toBe(false);           // no image
    expect(frameMatchesImage(900, 300, 0)).toBe(false);         // no frame
  });
});

describe('canvasFilterSupported', () => {
  it('reports support honestly instead of assuming it', () => {
    const { ctx } = recordingCtx();
    // The recording context keeps the value, so this must read true.
    expect(canvasFilterSupported(ctx)).toBe(true);
  });

  it('survives a context that throws', () => {
    const hostile = {
      get filter(): string { throw new Error('nope'); },
      set filter(_v: string) { throw new Error('nope'); },
    } as unknown as CanvasRenderingContext2D;
    expect(canvasFilterSupported(hostile)).toBe(false);
  });
});
