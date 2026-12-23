'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ANGLES,
  LINEUP_MODELS,
  modelImagePath,
  nextAngleIndex,
  type LineupModel,
  type ModelId,
} from '@/lib/model-lineup';

/**
 * 360° MODEL LINEUP — a photorealistic turntable built from the owner's
 * turnaround board. Drag (or use the arrows / ← → keys) to spin the model
 * through its real front, side, back and three-quarter photographs; the
 * final stop is the close-up portrait. The stage tilts with the drag so
 * the turn reads in 3D, and the previous angle crossfades out.
 */

const DRAG_STEP = 90; // px of drag per angle stop

export default function ModelLineup() {
  const [modelId, setModelId] = useState<ModelId>('women');
  const [angleIndex, setAngleIndex] = useState(0);
  const [tilt, setTilt] = useState(0); // live rotateY during a drag, -18..18
  const [zoom, setZoom] = useState(1);
  const [auto, setAuto] = useState(false);
  const drag = useRef<{ x: number; acc: number } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const model: LineupModel = LINEUP_MODELS.find((m) => m.id === modelId) ?? LINEUP_MODELS[0];
  const angles = model.angles ?? ANGLES;
  const angle = angles[angleIndex];
  const isCloseUp = angle.id.startsWith('close-up');

  const step = useCallback((dir: 1 | -1) => {
    setAngleIndex((i) => nextAngleIndex(i, dir, angles.length));
    setAuto(false);
  }, []);

  useEffect(() => {
    if (!auto) return;
    timer.current = setInterval(() => setAngleIndex((i) => nextAngleIndex(i, 1, angles.length)), 2600);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [auto, angles.length]);

  const pickModel = (id: ModelId) => {
    setModelId(id);
    setAngleIndex(0);
    setZoom(1);
    setAuto(false);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { x: e.clientX, acc: 0 };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    drag.current.acc += dx;
    drag.current.x = e.clientX;
    setTilt(Math.max(-18, Math.min(18, dx * 0.35)));
    if (drag.current.acc >= DRAG_STEP) {
      drag.current.acc = 0;
      setAngleIndex((i) => nextAngleIndex(i, 1, angles.length));
      setAuto(false);
    } else if (drag.current.acc <= -DRAG_STEP) {
      drag.current.acc = 0;
      setAngleIndex((i) => nextAngleIndex(i, -1, angles.length));
      setAuto(false);
    }
  };
  const endPointer = () => {
    drag.current = null;
    setTilt(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setAngleIndex(0);
    }
  };


  return (
    <section className="container-page py-12 sm:py-16" aria-labelledby="lineup-heading">
      <header className="mx-auto mb-8 max-w-2xl text-center">
        <p className="section-eyebrow mb-3">Model lineup</p>
        <h2 id="lineup-heading" className="font-serif text-[30px] leading-[1.1] tracking-tight text-[#1f2b33] md:text-[40px]">
          Turn the model, every angle
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-[14.5px] leading-relaxed text-[#1f2b33]/70">
          Real studio photographs of four models, spun through front, side, back and
          three-quarter views. Drag the model — or use the arrows — to walk around it.
        </p>
      </header>

      {/* Model selector */}
      <div className="mb-6 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Choose a model">
        {LINEUP_MODELS.map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={m.id === modelId}
            onClick={() => pickModel(m.id)}
            className={
              'rounded-full px-5 py-2 text-[13px] font-semibold transition ' +
              (m.id === modelId
                ? 'bg-[#1f2b33] text-[#f6f2ec]'
                : 'border border-[#d8d0c2] bg-white text-[#1f2b33]/70 hover:border-[#1f2b33]/40')
            }
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_320px] lg:items-start">
        {/* Stage */}
        <div>
          <div
            role="slider"
            aria-label={`${model.label} model, showing ${angle.label} view. Use left and right arrow keys to rotate.`}
            aria-valuemin={0}
            aria-valuemax={angles.length - 1}
            aria-valuenow={angleIndex}
            aria-valuetext={angle.label}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            className="relative mx-auto h-[min(620px,76vh)] cursor-grab touch-pan-y overflow-hidden rounded-2xl bg-[#e8e4de] shadow-[0_24px_60px_-24px_rgba(31,43,51,0.35)] active:cursor-grabbing"
            style={{ perspective: '1100px', aspectRatio: isCloseUp ? '4 / 3' : '1 / 3' }}
          >
            <div
              className="absolute inset-0 transition-transform duration-150 ease-out"
              style={{ transform: `rotateY(${tilt}deg) scale(${zoom})` }}
            >
              <Image
                key={`${model.id}-${angle.id}`}
                src={modelImagePath(model.id, angle.id)}
                alt={`${model.label} model — ${angle.label} view`}
                fill
                sizes="(max-width: 640px) 90vw, 520px"
                className={'fade-in-up ' + (isCloseUp ? 'object-cover' : 'object-contain')}
                draggable={false}
              />
            </div>
            <span className="absolute bottom-3 left-3 rounded-full bg-[#1f2b33]/85 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#f6f2ec]">
              {model.label} · {angle.label} · {angle.degrees}°
            </span>
          </div>

          {/* Controls */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => step(-1)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d8d0c2] bg-white text-lg hover:border-[#1f2b33]/40"
              aria-label="Previous angle"
            >
              ←
            </button>
            <div className="flex items-center gap-2" aria-hidden="true">
              {angles.map((a, i) => (
                <button
                  key={a.id}
                  onClick={() => setAngleIndex(i)}
                  aria-label={`Show ${a.label} view`}
                  className={
                    'h-2 rounded-full transition-all ' +
                    (i === angleIndex ? 'w-7 bg-[#1f2b33]' : 'w-2 bg-[#c9bfa9] hover:bg-[#a99c82]')
                  }
                />
              ))}
            </div>
            <button
              onClick={() => step(1)}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d8d0c2] bg-white text-lg hover:border-[#1f2b33]/40"
              aria-label="Next angle"
            >
              →
            </button>
            <button
              onClick={() => setAuto((v) => !v)}
              aria-pressed={auto}
              className={
                'rounded-full px-4 py-2 text-[12.5px] font-semibold ' +
                (auto ? 'bg-[#1f2b33] text-[#f6f2ec]' : 'border border-[#d8d0c2] bg-white text-[#1f2b33]/70')
              }
            >
              {auto ? 'Stop spin' : 'Auto-spin'}
            </button>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setZoom((z) => Math.max(1, z - 0.15))}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d8d0c2] bg-white text-lg disabled:opacity-40"
                disabled={zoom <= 1}
                aria-label="Zoom out"
              >
                −
              </button>
              <button
                onClick={() => setZoom((z) => Math.min(1.6, z + 0.15))}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#d8d0c2] bg-white text-lg disabled:opacity-40"
                disabled={zoom >= 1.6}
                aria-label="Zoom in"
              >
                +
              </button>
            </div>
          </div>
          <p className="mt-3 text-center text-[12px] text-[#1f2b33]/55">
            Drag sideways to rotate · Home resets to front · These are photographs of the
            look, not a scanned mesh — the 3D showroom below styles it in clay.
          </p>
        </div>

        {/* The look */}
        <aside className="rounded-2xl border border-[#e3dccf] bg-white p-5 sm:p-6" aria-label="The look">
          <h3 className="font-serif text-[20px] text-[#1f2b33]">{model.label}</h3>
          <p className="mt-1 text-[13.5px] leading-relaxed text-[#1f2b33]/70">{model.summary}</p>
          <ul className="mt-4 divide-y divide-[#efe9dc]">
            {model.garments.map((g) => (
              <li key={g.part} className="flex items-baseline justify-between gap-3 py-3">
                <span>
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#1f2b33]/50">
                    {g.part}
                  </span>
                  <span className="text-[14px] font-medium text-[#1f2b33]">{g.name}</span>
                </span>
                <Link
                  href={'/search?q=' + encodeURIComponent(g.query)}
                  prefetch={false}
                  className="shrink-0 text-[12.5px] font-semibold text-accent hover:underline"
                >
                  Shop similar →
                </Link>
              </li>
            ))}
          </ul>
          {model.accessories.length > 0 && (
            <p className="mt-3 text-[12.5px] text-[#1f2b33]/60">
              Also worn: {model.accessories.join(', ')}.
            </p>
          )}
          <Link
            href="/showroom"
            prefetch={false}
            className="mt-5 block rounded-full bg-[#1f2b33] px-5 py-2.5 text-center text-[13px] font-semibold text-[#f6f2ec] hover:bg-[#2c3e47]"
          >
            Style this look in 3D →
          </Link>
        </aside>
      </div>
    </section>
  );
}
