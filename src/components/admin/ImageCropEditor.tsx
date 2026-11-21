'use client';

/**
 * ImageCropEditor — upload, fit or crop, resize, and save one art slot.
 *
 * The owner's ask (2026-11-21): "whatever the ratio I upload it should
 * automatically adjust the image into that format. Entire image should be
 * visible." So FIT is the default: the whole picture lands inside the slot's
 * frame at the slot's exact pixel size, with the leftover space filled rather
 * than cropped away. FILL (the old cropper) stays available for when the owner
 * would rather lose the edges than see bars.
 *
 * Preview and export both go through `paintSlot`, so what is framed is what is
 * written. Output goes to the existing /api/admin/upload route — no second
 * upload path, so media rows, provenance and the rate limit all still apply.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { computeCropRect, clamp, fitRect, isUpscaled } from '@/lib/image-crop';
import { canvasFilterSupported, DEFAULT_RENDER_STATE, frameMatchesImage, paintSlot, type PadStyle, type RenderMode } from '@/lib/image-render';

export interface ImageCropEditorProps {
  /** Frame ratio width/height, e.g. 3 for the 3:1 banner. */
  aspect: number;
  /** Export width/height in pixels. */
  outWidth: number;
  outHeight: number;
  /** Human label for the slot, e.g. "Banner — 3:1". */
  label: string;
  hint?: string;
  /** Owner ruling: fit. A slot may still opt into fill. */
  defaultMode?: RenderMode;
  onUploaded: (url: string) => void;
  onError?: (message: string) => void;
}

const PREVIEW_W = 640;

/** useLayoutEffect on the client, useEffect during SSR (no canvas there). */
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const PAD_SWATCHES = ['#f4f1ec', '#ffffff', '#1b1926', '#2d2b3d', '#e7dfd2', '#0c2a21'];

export default function ImageCropEditor({
  aspect, outWidth, outHeight, label, hint, defaultMode = 'fit', onUploaded, onError,
}: ImageCropEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const [src, setSrc] = useState<string | null>(null);
  const [mode, setMode] = useState<RenderMode>(defaultMode);
  const [zoom, setZoom] = useState(DEFAULT_RENDER_STATE.zoom);
  const [cx, setCx] = useState(DEFAULT_RENDER_STATE.cx);
  const [cy, setCy] = useState(DEFAULT_RENDER_STATE.cy);
  const [pad, setPad] = useState<PadStyle>(DEFAULT_RENDER_STATE.pad);
  const [padColor, setPadColor] = useState(DEFAULT_RENDER_STATE.padColor);
  const [offX, setOffX] = useState(0);
  const [offY, setOffY] = useState(0);
  const [ready, setReady] = useState(false);
  // Mirror of the loaded image's real size. State, not a ref: the upscale
  // warning and the fit box are RENDER outputs, and reading a ref during
  // render is both a lint error and a stale-UI bug waiting to happen.
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterOk, setFilterOk] = useState(true);
  // 2026-11-21 — the library. Before this, the ONLY way to fill a slot was to
  // upload again: a picture already in the media library could not be reused or
  // re-cropped, and the owner re-uploaded the same file for every category.
  const [libOpen, setLibOpen] = useState(false);
  const [libItems, setLibItems] = useState<{ id: string; url: string; original_name?: string }[]>([]);
  const [libBusy, setLibBusy] = useState(false);

  const previewH = Math.round(PREVIEW_W / aspect);
  const fit = dims ? fitRect(dims.w, dims.h, aspect) : null;
  const willUpscale = !!fit && !!dims && isUpscaled(fit, dims.w, outWidth);
  // OWNER REPORT 2026-11-22 ("clicking Fit / Fill changes nothing"). When the
  // picture already has the frame's shape the two modes are geometrically
  // identical, so the panel now SAYS so instead of leaving him to conclude the
  // control is broken. Measured, not assumed: see frameMatchesImage.
  const matched = !!dims && frameMatchesImage(dims.w, dims.h, aspect);

  /**
   * The numbers behind the picture, computed from the SAME functions the
   * painter uses. Owner asked twice why the mode buttons "do nothing"; a
   * visible rect makes the answer checkable from his screen instead of mine:
   * if these digits change when he clicks, the control is alive and the
   * geometry simply coincides; if they do not change, the panel is dead and
   * that is a different bug entirely.
   */
  const measure = (() => {
    if (!dims) return null;
    if (mode === 'fill') {
      const r = computeCropRect({ imgW: dims.w, imgH: dims.h, aspect, zoom, cx, cy });
      const kept = Math.round((r.sw * r.sh) / (dims.w * dims.h) * 100);
      return `Fill: ${outWidth}×${outHeight} borrowed from ${Math.round(r.sw)}×${Math.round(r.sh)} of the ${dims.w}×${dims.h} picture — ${kept}% of it kept.`;
    }
    const f = fitRect(dims.w, dims.h, aspect);
    const dw = Math.round(f.dw * outWidth);
    const dh = Math.round(f.dh * outHeight);
    const share = Math.round((dw * dh) / (outWidth * outHeight) * 100);
    return `Fit: the whole ${dims.w}×${dims.h} picture at ${dw}×${dh} inside ${outWidth}×${outHeight} — it covers ${share}% of the frame.`;
  })();

  /**
   * Switch modes and RESET the geometry the other mode accumulated.
   *
   * Before this, fill -> fit kept the crop window's cx/cy/zoom, so the visible
   * change was whatever those values happened to produce; from a centred,
   * unzoomed crop the answer is "none". A mode switch now always starts from
   * the same neutral frame, which makes the two modes differ as much as the
   * ratios allow.
   */
  const chooseMode = (next: RenderMode) => {
    setMode(next);
    setZoom(DEFAULT_RENDER_STATE.zoom);
    setCx(DEFAULT_RENDER_STATE.cx);
    setCy(DEFAULT_RENDER_STATE.cy);
    setOffX(0);
    setOffY(0);
  };

  const fail = useCallback((msg: string) => {
    setError(msg);
    onError?.(msg);
  }, [onError]);

  /* -- preview: the SAME painter the export uses -------------------------- */
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    paintSlot(ctx, img, canvas.width, canvas.height, aspect, { mode, zoom, cx, cy, pad, padColor, offX, offY });

    // PREVIEW-ONLY edge guide. The exported file never gets this stroke — it
    // exists so the owner can SEE where the picture stops and the filling
    // starts, which no amount of blur behind the fit makes obvious. Drawn on
    // the preview canvas only, and only when there is padding to show.
    if (mode === 'fit' && fit && !matched) {
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeRect(fit.dx * canvas.width + 0.5, fit.dy * canvas.height + 0.5,
        fit.dw * canvas.width - 1, fit.dh * canvas.height - 1);
      ctx.restore();
    }
  }, [aspect, mode, zoom, cx, cy, pad, padColor, offX, offY, matched, fit]);

  // Layout effect on the client (plain effect on the server, where there is no
  // canvas): the repaint lands in the same frame the mode state changes, so a
  // repaint can never be missed between paint and display.
  useIsoLayoutEffect(() => { if (ready) draw(); }, [draw, ready]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) setFilterOk(canvasFilterSupported(ctx));
  }, []);

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  /**
   * Adopt a loaded <img> as the editor's subject. One path for "the file the
   * owner just picked" and "a picture already in the library", so both get the
   * same fit/crop/nudge behaviour.
   */
  const adopt = (img: HTMLImageElement, displayUrl: string | null) => {
    imgRef.current = img;
    setDims({ w: img.naturalWidth, h: img.naturalHeight });
    setSrc(displayUrl);
    setZoom(DEFAULT_RENDER_STATE.zoom);
    setCx(DEFAULT_RENDER_STATE.cx);
    setCy(DEFAULT_RENDER_STATE.cy);
    setOffX(0);
    setOffY(0);
    setReady(true);
  };

  const loadFile = (file: File) => {
    setError(null);
    if (!file.type.startsWith('image/')) { fail('That file is not an image.'); return; }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    const img = new Image();
    img.onload = () => adopt(img, url);
    img.onerror = () => fail('That image could not be read — try a JPEG, PNG or WebP.');
    img.src = url;
  };

  /**
   * Load an image that is already on this origin (/api/uploads/…) for
   * adjustment. No crossOrigin attribute: it is same-origin, and adding one
   * would make the canvas unreadable the moment the host does not send CORS
   * headers. Saving re-renders and uploads the adjusted copy, so the original
   * media row is never mutated.
   */
  const loadUrl = (url: string) => {
    setError(null);
    if (objectUrlRef.current) { URL.revokeObjectURL(objectUrlRef.current); objectUrlRef.current = null; }
    const img = new Image();
    img.onload = () => { adopt(img, url); setLibOpen(false); };
    img.onerror = () => fail('That library image could not be loaded.');
    img.src = url;
  };

  const openLibrary = async () => {
    setLibOpen((v) => !v);
    if (libItems.length || libBusy) return;
    setLibBusy(true);
    try {
      const res = await writeAdmin('/api/admin/media') as { media?: any[] };
      const items = (res?.media || [])
        .filter((m) => typeof m?.url === 'string' && /^image\//.test(String(m?.mime_type || 'image/')))
        .slice(0, 60)
        .map((m) => ({ id: m.id, url: m.url, original_name: m.original_name }));
      setLibItems(items);
    } catch (e: any) {
      fail(e instanceof AdminWriteError ? e.error : (e?.message || 'Could not load the library'));
    } finally {
      setLibBusy(false);
    }
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  /* Drag belongs to fill mode only; in fit mode the frame is fixed. */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || !imgRef.current) return;
    const img = imgRef.current;
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };

    if (mode === 'fit') {
      // Nudge inside the padding only: the picture never leaves the frame.
      const f = fitRect(img.naturalWidth, img.naturalHeight, aspect);
      setOffX((v) => clamp(v + dx / box.width, -f.dx, f.dx));
      setOffY((v) => clamp(v + dy / box.height, -f.dy, f.dy));
      return;
    }

    const rect = computeCropRect({
      imgW: img.naturalWidth, imgH: img.naturalHeight, aspect, zoom, cx, cy,
    });
    setCx((v) => clamp(v - (dx * (rect.sw / box.width)) / img.naturalWidth, 0, 1));
    setCy((v) => clamp(v - (dy * (rect.sh / box.height)) / img.naturalHeight, 0, 1));
  };

  const onPointerUp = () => { dragRef.current = null; };

  const upload = async (blob: Blob, name: string) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', new File([blob], name, { type: blob.type }));
      const res = await writeAdmin('/api/admin/upload', { method: 'POST', body: fd }) as { url?: string };
      if (!res?.url) throw new Error('The upload returned no URL.');
      onUploaded(res.url);
    } catch (e: any) {
      fail(e instanceof AdminWriteError ? e.error : (e?.message || 'Upload failed'));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const img = imgRef.current;
    if (!img) return;

    // The export canvas is exactly the slot's size — in both modes.
    const out = document.createElement('canvas');
    out.width = outWidth;
    out.height = outHeight;
    const ctx = out.getContext('2d');
    if (!ctx) { fail('This browser refused a canvas — try another browser.'); return; }
    paintSlot(ctx, img, outWidth, outHeight, aspect, { mode, zoom, cx, cy, pad, padColor, offX, offY });

    // Transparent padding only survives a lossless format.
    const transparent = mode === 'fit' && pad === 'transparent';
    const type = transparent ? 'image/png' : 'image/webp';
    const name = `slot-${Date.now()}.${transparent ? 'png' : 'webp'}`;

    out.toBlob((blob) => {
      if (!blob) { fail('The image could not be encoded.'); return; }
      void upload(blob, name);
    }, type, 0.92);
  };

  const uploadOriginal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await upload(file, file.name);
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-semibold text-gray-800">{label}</h4>
        <span className="text-[11px] tabular-nums text-gray-400">
          {outWidth}×{outHeight} · ratio {aspect}:1
        </span>
      </div>
      {hint && <p className="mb-3 text-[11px] leading-snug text-gray-500">{hint}</p>}

      {/* Mode switch. Fit is the default because it never loses picture. */}
      <div className="mb-3 inline-flex overflow-hidden rounded-md border border-gray-200" role="group" aria-label="How the picture fills the frame">
        <button
          type="button"
          onClick={() => chooseMode('fit')}
          aria-pressed={mode === 'fit'}
          className={`px-2.5 py-1 text-[11px] ${mode === 'fit' ? 'bg-accent text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
        >
          Fit — whole image visible
        </button>
        <button
          type="button"
          onClick={() => chooseMode('fill')}
          aria-pressed={mode === 'fill'}
          className={`px-2.5 py-1 text-[11px] ${mode === 'fill' ? 'bg-accent text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
        >
          Fill — crop to frame
        </button>
      </div>

      {/* WHAT THE CLICK DID — in words, from the measured geometry.
          The owner pressed these two buttons and saw no change. He was right:
          with a picture that already has the frame's shape, both modes draw the
          identical rectangle. A control that promises a difference has to say
          when there is none, and when there is one it has to name it. */}
      {src && (
        <p
          className={`mb-3 text-[11px] leading-snug ${matched ? 'text-amber-700' : 'text-gray-500'}`}
          data-testid="mode-status"
        >
          {matched
            ? mode === 'fit'
              ? 'This picture already has the frame’s shape — mode changes nothing here. Both modes fill it edge to edge.'
              : 'This picture already has the frame’s shape — nothing is cropped. Both modes fill it edge to edge.'
            : mode === 'fit'
              ? 'Whole picture, nothing cropped — the space around it is filled behind.'
              : 'Edge to edge — the edges of the picture are cropped away.'}
        </p>
      )}

      {src && measure && (
        <p className="mb-3 font-mono text-[10px] leading-snug text-gray-400" data-testid="mode-measure">
          {measure}
        </p>
      )}

      {!src && (
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center hover:border-accent">
          <span className="text-xs font-medium text-gray-600">Choose an image</span>
          <span className="mt-1 text-[11px] text-gray-400">Any shape or size · JPEG, PNG or WebP · up to 20 MB</span>
          <input type="file" accept="image/*" onChange={onPick} className="hidden" />
        </label>
      )}

      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={openLibrary}
          aria-expanded={libOpen}
          className="rounded-md border border-gray-200 px-2 py-1 text-[11px] text-gray-600 hover:border-gray-300"
        >
          {libOpen ? 'Hide library' : 'Choose from library'}
        </button>
        {libBusy && <span className="text-[11px] text-gray-400">Loading…</span>}
        {libOpen && !libBusy && libItems.length === 0 && (
          <span className="text-[11px] text-gray-400">Nothing uploaded yet.</span>
        )}
      </div>

      {libOpen && libItems.length > 0 && (
        <div className="mt-2 grid max-h-56 grid-cols-4 gap-2 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-2">
          {libItems.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => loadUrl(m.url)}
              title={m.original_name || m.url}
              className="overflow-hidden rounded border border-gray-200 bg-white hover:border-accent"
            >
              <img src={m.url} alt="" className="h-12 w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {src && (
        <div>
          <canvas
            ref={canvasRef}
            width={PREVIEW_W}
            height={previewH}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="block w-full cursor-grab touch-none rounded-lg border border-gray-200 bg-gray-100 active:cursor-grabbing"
            style={{ aspectRatio: `${aspect}` }}
          />

          {mode === 'fit' ? (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-gray-600">Behind the picture</span>
                {(['blur', 'solid', 'transparent'] as PadStyle[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPad(p)}
                    aria-pressed={pad === p}
                    className={`rounded-md border px-2 py-1 text-[11px] capitalize ${
                      pad === p ? 'border-accent bg-accent/10 text-accent' : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    }`}
                  >
                    {p === 'blur' && !filterOk ? 'blur (unavailable)' : p}
                  </button>
                ))}
              </div>

              {pad === 'solid' && (
                <div className="flex items-center gap-2">
                  {PAD_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPadColor(c)}
                      title={c}
                      aria-pressed={padColor === c}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-sm border ${padColor === c ? 'border-accent ring-1 ring-accent' : 'border-gray-300'}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={padColor}
                    onChange={(e) => setPadColor(e.target.value)}
                    aria-label="Padding colour"
                    className="h-6 w-8 cursor-pointer rounded border border-gray-200 bg-white"
                  />
                </div>
              )}

              <p className="text-[11px] text-gray-400">
                The whole picture is kept; the frame is filled behind it. Drag it to nudge it
                inside that space — it can never be pushed out of view.
                {(offX !== 0 || offY !== 0) && (
                  <button
                    type="button"
                    onClick={() => { setOffX(0); setOffY(0); }}
                    className="ml-1 text-accent underline underline-offset-2"
                  >
                    Re-centre
                  </button>
                )}
              </p>
            </div>
          ) : (
            <div className="mt-3">
              <div className="flex items-center gap-3">
                <label className="text-[11px] font-medium text-gray-600" htmlFor="crop-zoom">Zoom</label>
                <input
                  id="crop-zoom"
                  type="range"
                  min={1}
                  max={4}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="w-10 text-right text-[11px] tabular-nums text-gray-500">{zoom.toFixed(1)}×</span>
              </div>
              <p className="mt-1 text-[11px] text-gray-400">Drag the picture to reposition. The frame never changes shape.</p>
            </div>
          )}

          {willUpscale && mode === 'fit' && (
            <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700">
              This picture is smaller than the frame — it will be enlarged and may look soft.
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {busy ? 'Saving…' : mode === 'fit' ? 'Save this image' : 'Save this crop'}
            </button>
            <button
              type="button"
              onClick={() => { setReady(false); setSrc(null); setDims(null); setError(null); }}
              className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:border-gray-300"
            >
              Choose another
            </button>
            <label className="cursor-pointer rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:border-gray-300">
              Upload without changes
              <input type="file" accept="image/*" onChange={uploadOriginal} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {error && <p className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
