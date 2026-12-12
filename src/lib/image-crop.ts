/**
 * Crop geometry for the admin art studio.
 *
 * The whole module is pure arithmetic so it can be tested without a browser
 * and so the canvas preview and the exported file are computed by the SAME
 * function — a preview that lies about what gets saved is the one failure
 * mode that makes a cropper worse than no cropper.
 *
 * Model: a crop window of a fixed aspect ratio, slid over the source image.
 * `zoom` 1 means the window is as large as it can be while still covering the
 * frame; higher zoom shrinks the window inside the image. `cx`/`cy` are the
 * window's centre as a fraction of the source (0..1), clamped so the window
 * can never leave the pixels that exist.
 */

export interface CropRequest {
  /** Source pixel width. */
  imgW: number;
  /** Source pixel height. */
  imgH: number;
  /** Target frame ratio (width / height), e.g. 3 for a 3:1 banner. */
  aspect: number;
  /** 1 = widest possible crop; >1 = tighter. */
  zoom: number;
  /** Window centre, fraction of source width (0..1). */
  cx: number;
  /** Window centre, fraction of source height (0..1). */
  cy: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

export function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export function clampZoom(zoom: number): number {
  return clamp(Number.isFinite(zoom) ? zoom : MIN_ZOOM, MIN_ZOOM, MAX_ZOOM);
}

/**
 * Largest rectangle of `aspect` that covers the source at zoom 1.
 * "Covers" means it never asks for pixels outside the image.
 */
export function coverSize(imgW: number, imgH: number, aspect: number): { sw: number; sh: number } {
  if (!(imgW > 0) || !(imgH > 0) || !(aspect > 0)) return { sw: 0, sh: 0 };
  const imageAspect = imgW / imgH;
  if (imageAspect > aspect) {
    // Source is wider than the frame: keep full height, take a width slice.
    return { sw: imgH * aspect, sh: imgH };
  }
  // Source is taller (or equal): keep full width, take a height slice.
  return { sw: imgW, sh: imgW / aspect };
}

export function computeCropRect(req: CropRequest): CropRect {
  const { imgW, imgH, aspect } = req;
  const zoom = clampZoom(req.zoom);
  const cover = coverSize(imgW, imgH, aspect);
  if (cover.sw <= 0 || cover.sh <= 0) return { sx: 0, sy: 0, sw: 0, sh: 0 };

  const sw = cover.sw / zoom;
  const sh = cover.sh / zoom;
  const maxSx = Math.max(0, imgW - sw);
  const maxSy = Math.max(0, imgH - sh);
  const sx = clamp(clamp(req.cx, 0, 1) * imgW - sw / 2, 0, maxSx);
  const sy = clamp(clamp(req.cy, 0, 1) * imgH - sh / 2, 0, maxSy);

  return { sx: Math.round(sx), sy: Math.round(sy), sw: Math.round(sw), sh: Math.round(sh) };
}

/**
 * Output pixels for a slot. The frame ratio is fixed by the design; the owner
 * asks for a size, and we honour it exactly (or scale the width down if the
 * requested size would upscale the crop — upscaling adds weight, never detail).
 */
export function outputSize(rect: CropRect, targetW: number, targetH: number): { w: number; h: number } {
  if (rect.sw <= 0 || rect.sh <= 0) return { w: 0, h: 0 };
  const w = Math.min(targetW, Math.max(1, Math.round(rect.sw)));
  const scale = w / targetW;
  const h = Math.max(1, Math.round(targetH * scale));
  return { w, h };
}

/** Focal-point strings are "x% y%" with both parts 0..100. */
export function normalizeFocus(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{1,3})%\s+(\d{1,3})%$/.exec(String(value).trim());
  if (!m) return null;
  const x = clamp(parseInt(m[1], 10), 0, 100);
  const y = clamp(parseInt(m[2], 10), 0, 100);
  return `${x}% ${y}%`;
}

/** What the storefront should paint. Unset stays at the shipped default. */
export function focusToCss(value: string | null | undefined, fallback = '50% 30%'): string {
  return normalizeFocus(value) ?? fallback;
}

/* ------------------------------------------------------------------ */
/*  FIT — the whole image, inside the frame, never cropped            */
/* ------------------------------------------------------------------ */

export interface FitRect {
  /** Fitted width as a fraction of the frame (0..1). */
  dw: number;
  /** Fitted height as a fraction of the frame (0..1). */
  dh: number;
  /** Left offset as a fraction of the frame (0..1). */
  dx: number;
  /** Top offset as a fraction of the frame (0..1). */
  dy: number;
}

/**
 * The whole picture, scaled to sit inside the frame and centred. Nothing is
 * removed — that is the entire point of this function, and the reason it can
 * never be expressed as a crop rect: a crop rect throws source pixels away.
 *
 * Normalised to a 1x1 frame, so the same numbers drive the 640px preview
 * canvas and the 2400px export. A preview that disagrees with the exported
 * file is worse than no preview at all.
 */
export function fitRect(imgW: number, imgH: number, aspect: number): FitRect {
  if (!(imgW > 0) || !(imgH > 0) || !(aspect > 0)) {
    return { dw: 0, dh: 0, dx: 0, dy: 0 };
  }
  const imageAspect = imgW / imgH;
  // Fit against whichever side runs out first.
  const dw = imageAspect >= aspect ? 1 : imageAspect / aspect;
  const dh = imageAspect >= aspect ? aspect / imageAspect : 1;
  return { dw, dh, dx: (1 - dw) / 2, dy: (1 - dh) / 2 };
}

/** True when the fitted picture has to be enlarged (and may look soft). */
export function isUpscaled(fit: FitRect, imgW: number, frameW: number, threshold = 1.15): boolean {
  if (!(imgW > 0) || !(frameW > 0) || fit.dw <= 0) return false;
  return (fit.dw * frameW) / imgW > threshold;
}
