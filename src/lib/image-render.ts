/**
 * The ONE painter for an art slot.
 *
 * Both the editor's preview canvas and its export canvas call `paintSlot`.
 * That is not tidiness for its own sake: a cropper whose preview disagrees
 * with the saved file makes the owner distrust the tool, and the quickest way
 * to guarantee they agree is to have one function do both.
 *
 * Fit mode is the owner's ruling (2026-11-21) — "whatever the ratio I upload it
 * should automatically adjust the image into that format, entire image should
 * be visible". The whole picture is placed inside the frame; the space that is
 * left over is FILLED (blur / solid / transparent), because you cannot have
 * both "nothing cropped" and "no empty space".
 */

import { computeCropRect, fitRect } from './image-crop';

export type RenderMode = 'fit' | 'fill';
export type PadStyle = 'blur' | 'solid' | 'transparent';

export interface RenderState {
  mode: RenderMode;
  /** fill only — 1 = widest possible crop. */
  zoom: number;
  /** fill only — window centre, fraction of source. */
  cx: number;
  cy: number;
  /** fit only — what sits behind the fitted picture. */
  pad: PadStyle;
  /** fit + solid — CSS colour. */
  padColor: string;
  /**
   * fit only — nudge the fitted picture inside the frame, as a fraction of the
   * frame. Clamped to the padding, so the whole picture stays visible: this
   * moves the picture WITHIN the space it already occupies, it never crops.
   */
  offX: number;
  offY: number;
}

export const DEFAULT_RENDER_STATE: RenderState = {
  mode: 'fit',
  zoom: 1,
  cx: 0.5,
  cy: 0.5,
  pad: 'blur',
  padColor: '#f4f1ec',
  offX: 0,
  offY: 0,
};

/** Only the two fields the painter reads, so tests need no DOM. */
export interface PaintableImage {
  naturalWidth: number;
  naturalHeight: number;
}

/** Feature check, not an assumption: Safari < 17 has no canvas filter. */
export function canvasFilterSupported(ctx: CanvasRenderingContext2D): boolean {
  try {
    const before = ctx.filter;
    ctx.filter = 'blur(2px)';
    const ok = ctx.filter === 'blur(2px)';
    ctx.filter = before;
    return ok;
  } catch {
    return false;
  }
}

/**
 * Paint one slot into a canvas of exactly `w` x `h` pixels.
 *
 * `aspect` is the frame ratio (3 for a 3:1 banner). Both branches are here so
 * callers cannot accidentally mix modes.
 */
export function paintSlot(
  ctx: CanvasRenderingContext2D,
  img: PaintableImage,
  w: number,
  h: number,
  aspect: number,
  state: RenderState,
): void {
  ctx.clearRect(0, 0, w, h);
  if (!(w > 0) || !(h > 0)) return;

  if (state.mode === 'fill') {
    const rect = computeCropRect({
      imgW: img.naturalWidth,
      imgH: img.naturalHeight,
      aspect,
      zoom: state.zoom,
      cx: state.cx,
      cy: state.cy,
    });
    if (rect.sw > 0 && rect.sh > 0) {
      draw(ctx, img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, w, h);
    }
    return;
  }

  // ── FIT ─────────────────────────────────────────────────────────────
  const fit = fitRect(img.naturalWidth, img.naturalHeight, aspect);
  if (fit.dw <= 0 || fit.dh <= 0) return;

  if (state.pad === 'solid') {
    ctx.fillStyle = state.padColor || '#f4f1ec';
    ctx.fillRect(0, 0, w, h);
  } else if (state.pad === 'blur') {
    paintBlurBackdrop(ctx, img, w, h);
  }

  // The whole picture, undistorted, inside the frame. The nudge is clamped to
  // the padding, so no amount of dragging can push a pixel of it out of view.
  const maxOffX = fit.dx;            // = (1 - dw) / 2
  const maxOffY = fit.dy;
  const offX = clampf(state.offX ?? 0, -maxOffX, maxOffX);
  const offY = clampf(state.offY ?? 0, -maxOffY, maxOffY);
  const dx = Math.round((fit.dx + offX) * w);
  const dy = Math.round((fit.dy + offY) * h);
  const dw = Math.round(fit.dw * w);
  const dh = Math.round(fit.dh * h);
  draw(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
}

/**
 * Does the picture already have the frame's shape?
 *
 * OWNER REPORT (2026-11-22): "when I click Fit / Fill I don't see any changes."
 * Measured with a recording context on the 3:1 banner slot: when the image's
 * aspect equals the frame's, BOTH modes draw the identical rectangle
 * (`0,0,900,300 -> 0,0,2400,800`) — fit merely paints a blur backdrop behind a
 * picture that already covers everything. The toggle therefore has nothing to
 * change, and the panel used to say nothing about it.
 *
 * The tolerance is 1.5% of the frame aspect: below that the leftover band is
 * under ~7 device pixels on a 2400×800 banner, i.e. invisible, so claiming a
 * difference would be the lie rather than the omission.
 */
export const FRAME_MATCH_TOLERANCE = 0.015;

export function frameMatchesImage(
  imgW: number,
  imgH: number,
  aspect: number,
  tolerance: number = FRAME_MATCH_TOLERANCE,
): boolean {
  if (!(imgW > 0) || !(imgH > 0) || !(aspect > 0)) return false;
  const ratio = (imgW / imgH) / aspect;
  return Math.abs(ratio - 1) <= tolerance;
}

/** The picture scaled to COVER the frame, blurred and dimmed, behind the fit. */
function paintBlurBackdrop(ctx: CanvasRenderingContext2D, img: PaintableImage, w: number, h: number): void {
  const coverAspect = w / h;
  const imageAspect = img.naturalWidth / img.naturalHeight;
  const cw = imageAspect >= coverAspect ? img.naturalHeight * coverAspect : img.naturalWidth;
  const ch = imageAspect >= coverAspect ? img.naturalHeight : img.naturalWidth / coverAspect;
  const sx = (img.naturalWidth - cw) / 2;
  const sy = (img.naturalHeight - ch) / 2;

  const blurrable = canvasFilterSupported(ctx);
  if (blurrable) ctx.filter = `blur(${Math.max(2, Math.round(w / 40))}px) brightness(0.72)`;
  // Without filter support the cover pass still gives a legible backdrop —
  // dimmer than intended via a scrim, never a white gap.
  draw(ctx, img, sx, sy, cw, ch, 0, 0, w, h);
  if (blurrable) {
    ctx.filter = 'none';
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 0, w, h);
  }
}

/** drawImage with the source rect optional; keeps the call sites honest. */
function draw(
  ctx: CanvasRenderingContext2D,
  img: PaintableImage,
  sx: number, sy: number, sw: number, sh: number,
  dx: number, dy: number, dw: number, dh: number,
): void {
  // The DOM element is the real target; tests pass a stub with the same shape.
  (ctx as unknown as { drawImage: (...args: unknown[]) => void })
    .drawImage(img as unknown as CanvasImageSource, sx, sy, sw, sh, dx, dy, dw, dh);
}

function clampf(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(hi, Math.max(lo, n));
}
