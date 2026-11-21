'use client';

/**
 * ImageCropEditor — upload, crop, resize, and save one art slot.
 *
 * The owner's problem is not "there is no upload button"; it is that a 2400x800
 * banner has to be produced from whatever a phone or a designer hands over.
 * So this control is a small, dependency-free cropper:
 *
 *   pick a file  ->  frame it (drag + zoom, ratio locked to the design)
 *                ->  export at the slot's exact pixel size
 *
 * The export runs through the same `computeCropRect` the preview uses, so what
 * you frame is what gets written. Output goes to the existing /api/admin/upload
 * route (media row, provenance, rate limit) — this adds no upload path of its
 * own.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { clamp, computeCropRect, outputSize } from '@/lib/image-crop';

export interface ImageCropEditorProps {
  /** Frame ratio width/height, e.g. 3 for the 3:1 banner. */
  aspect: number;
  /** Export width/height in pixels. */
  outWidth: number;
  outHeight: number;
  /** Human label for the slot, e.g. "Banner — 3:1". */
  label: string;
  hint?: string;
  onUploaded: (url: string) => void;
  onError?: (message: string) => void;
}

const PREVIEW_W = 640;

export default function ImageCropEditor({
  aspect, outWidth, outHeight, label, hint, onUploaded, onError,
}: ImageCropEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const [src, setSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [cx, setCx] = useState(0.5);
  const [cy, setCy] = useState(0.5);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewH = Math.round(PREVIEW_W / aspect);

  const fail = useCallback((msg: string) => {
    setError(msg);
    onError?.(msg);
  }, [onError]);

  /* -- preview: always drawn from the same maths the export uses ---------- */
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = computeCropRect({
      imgW: img.naturalWidth, imgH: img.naturalHeight, aspect, zoom, cx, cy,
    });
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (rect.sw <= 0 || rect.sh <= 0) return;
    ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
  }, [aspect, zoom, cx, cy]);

  useEffect(() => { if (ready) draw(); }, [draw, ready]);

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  const loadFile = (file: File) => {
    setError(null);
    if (!file.type.startsWith('image/')) { fail('That file is not an image.'); return; }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setSrc(url);
      setZoom(1);
      setCx(0.5);
      setCy(0.5);
      setReady(true);
    };
    img.onerror = () => fail('That image could not be read — try a JPEG, PNG or WebP.');
    img.src = url;
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    e.target.value = '';
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || !imgRef.current) return;
    const img = imgRef.current;
    const canvas = e.currentTarget;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const rect = computeCropRect({
      imgW: img.naturalWidth, imgH: img.naturalHeight, aspect, zoom, cx, cy,
    });
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    // Move the window in source pixels, then back into the 0..1 centre model.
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

  const saveCrop = () => {
    const img = imgRef.current;
    if (!img) return;
    const rect = computeCropRect({
      imgW: img.naturalWidth, imgH: img.naturalHeight, aspect, zoom, cx, cy,
    });
    const size = outputSize(rect, outWidth, outHeight);
    if (!size.w || !size.h) { fail('That crop is empty — zoom out and try again.'); return; }

    const out = document.createElement('canvas');
    out.width = size.w;
    out.height = size.h;
    const ctx = out.getContext('2d');
    if (!ctx) { fail('This browser refused a canvas — try another browser.'); return; }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, size.w, size.h);

    const type = 'image/webp';
    out.toBlob((blob) => {
      if (!blob) { fail('The crop could not be encoded.'); return; }
      void upload(blob, `crop-${Date.now()}.webp`);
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

      {!src && (
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center hover:border-accent">
          <span className="text-xs font-medium text-gray-600">Choose an image to crop</span>
          <span className="mt-1 text-[11px] text-gray-400">JPEG, PNG or WebP · up to 5 MB</span>
          <input type="file" accept="image/*" onChange={onPick} className="hidden" />
        </label>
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

          <div className="mt-3 flex items-center gap-3">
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

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={saveCrop}
              disabled={busy}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save this crop'}
            </button>
            <button
              type="button"
              onClick={() => { setReady(false); setSrc(null); setError(null); }}
              className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:border-gray-300"
            >
              Choose another
            </button>
            <label className="cursor-pointer rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:border-gray-300">
              Upload without cropping
              <input type="file" accept="image/*" onChange={uploadOriginal} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {error && <p className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
