'use client';
import { useId, useState } from 'react';
import {
  VIEW_W,
  VIEW_H,
  renderPlan,
  describeLook,
  isLocalImage,
  type Clip,
  type RegionId,
} from '@/lib/model-rig';
import {
  PHOTO_VIEW_W,
  PHOTO_VIEW_H,
  photoRigFor,
  renderPhotoPlan,
  describePhotoLook,
} from '@/lib/photo-rig';
import type { Piece, Occasion } from '@/lib/wardrobe';
import css from './Looks.module.css';

/**
 * The 2D try-on preview — same selection, different medium than the 3D atelier.
 *
 * Female looks render on the owner's photoreal model photos (public/models/)
 * with every worn piece pasted into the region it occupies (torso, legs,
 * wrist, ear…), cut out of its sticker style and clipped to that shape. Each
 * occasion maps to its own calibrated photo — Everyday (casual), Work (kurta),
 * Evening (navy dress), Festive (saree) — and the aria label says which one is
 * in force. Male looks keep the illustrated SVG mannequin: no male-model photo
 * has been provided, so the UI never pretends the female silhouette is a man's
 * body. If the model photo is missing the renderer falls back to the mannequin
 * rather than showing a fake.
 *
 * Every box comes from a pure rig, so the renderer and the tests share one
 * source of truth. Swapping the owner's own full-body image in: drop it at
 * public/models/<occasion>.webp and re-bake the rig geometry in photo-rig.ts.
 */

function ClipShape({ clip }: { clip: Clip }) {
  if (clip.type === 'rect') {
    return <rect x={clip.x} y={clip.y} width={clip.w} height={clip.h} rx={clip.rx ?? 0} />;
  }
  return <path d={clip.d} />;
}

function cutoutUrl(href: string): string {
  return `/api/looks/cutout?image=${encodeURIComponent(href)}`;
}

function ModelImage({
  href,
  box,
  clipId,
  accessory,
}: {
  href: string;
  box: { x: number; y: number; w: number; h: number };
  clipId: string;
  accessory: boolean;
}) {
  const [failed, setFailed] = useState(false);
  // Accessories get a background-removed copy of the photo so the piece sits
  // on the model instead of in a sticker box. Garments keep the original file.
  const src = accessory && isLocalImage(href) ? cutoutUrl(href) : href;
  if (!src || failed) return null;
  return (
    <image
      href={src}
      x={box.x}
      y={box.y}
      width={box.w}
      height={box.h}
      preserveAspectRatio="xMidYMid slice"
      clipPath={`url(#${clipId})`}
      onError={() => setFailed(true)}
      aria-hidden="true"
    />
  );
}

function Mannequin({ male }: { male: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const skinId = `skin-${uid}`;
  const softId = `soft-${uid}`;
  const torso = male
    ? 'M141 132 C164 117 236 117 259 132 C266 168 261 210 252 246 C246 282 245 312 243 332 L157 332 C155 312 154 282 148 246 C139 210 134 168 141 132 Z'
    : 'M146 132 C168 117 232 117 254 132 C258 168 254 208 248 246 C246 282 245 312 243 332 L157 332 C155 312 154 282 152 246 C146 208 142 168 146 132 Z';
  const hipRx = male ? 54 : 62;
  return (
    <g>
      <defs>
        <linearGradient id={skinId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3d5b0" />
          <stop offset="1" stopColor="#e1b88e" />
        </linearGradient>
        <filter id={softId} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#3a2818" floodOpacity="0.16" />
        </filter>
      </defs>
      {/* backdrop */}
      <rect x="0" y="0" width={VIEW_W} height={VIEW_H} rx="20" fill="#f8f4eb" />
      <ellipse cx="200" cy="300" rx="160" ry="290" fill="#fdfbf6" />
      <ellipse cx="200" cy="836" rx="92" ry="17" fill="#57422d" opacity="0.13" />

      {/* mannequin */}
      <g filter={`url(#${softId})`}>
        <path d="M176 330 Q171 565 172 794" stroke={`url(#${skinId})`} strokeWidth="42" strokeLinecap="round" fill="none" />
        <path d="M224 330 Q229 565 228 794" stroke={`url(#${skinId})`} strokeWidth="42" strokeLinecap="round" fill="none" />
        <ellipse cx="163" cy="807" rx="23" ry="11.5" fill={`url(#${skinId})`} />
        <ellipse cx="237" cy="807" rx="23" ry="11.5" fill={`url(#${skinId})`} />
        <ellipse cx="200" cy="348" rx={hipRx} ry="22" fill={`url(#${skinId})`} />
        <path d="M142 152 Q124 262 109 388" stroke={`url(#${skinId})`} strokeWidth="28" strokeLinecap="round" fill="none" />
        <path d="M258 152 Q276 262 291 388" stroke={`url(#${skinId})`} strokeWidth="28" strokeLinecap="round" fill="none" />
        <circle cx="106" cy="401" r="13" fill={`url(#${skinId})`} />
        <circle cx="294" cy="401" r="13" fill={`url(#${skinId})`} />
        <path d={torso} fill={`url(#${skinId})`} />
        <rect x="188" y="98" width="24" height="28" rx="8" fill={`url(#${skinId})`} />
        <ellipse cx="166.5" cy="71" rx="6.5" ry="11" fill={`url(#${skinId})`} />
        <ellipse cx="233.5" cy="71" rx="6.5" ry="11" fill={`url(#${skinId})`} />
        <circle cx="200" cy="70" r="33" fill={`url(#${skinId})`} />
      </g>
    </g>
  );
}

export default function LookModel({
  pieces,
  male,
  occasion = 'Everyday',
}: {
  pieces: readonly Piece[];
  male: boolean;
  occasion?: Occasion;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [photoFailed, setPhotoFailed] = useState(false);
  const rig = photoRigFor(occasion);
  const photoReady = !male && !photoFailed;
  const boxes = photoReady ? renderPhotoPlan(pieces, male, occasion) : renderPlan(pieces, male);
  const clips = new Map<RegionId, Clip>();
  for (const b of boxes) if (!clips.has(b.regionId)) clips.set(b.regionId, b.clip);
  const viewW = photoReady ? PHOTO_VIEW_W : VIEW_W;
  const viewH = photoReady ? PHOTO_VIEW_H : VIEW_H;
  const ariaLabel = photoReady
    ? `${describePhotoLook(pieces)}. Photographic model (female), ${occasion} look — check the product photos for exact cuts, fabrics and prints.`
    : `${describeLook(pieces)}. Illustrated mannequin (${male ? 'male' : 'female'}) — illustrative only; check the photos for exact cuts, fabrics and prints.`;

  return (
    <div
      className={css.modelPlate}
      role="img"
      aria-label={ariaLabel}
      style={{ aspectRatio: photoReady ? '2/3' : '4/9' }}
    >
      <svg
        viewBox={`0 0 ${viewW} ${viewH}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          {[...clips].map(([rid, clip]) => (
            <clipPath id={`clip-${uid}-${rid}`} key={rid}>
              <ClipShape clip={clip} />
            </clipPath>
          ))}
        </defs>

        {photoReady ? (
          <image
            href={rig.photo}
            x="0"
            y="0"
            width={viewW}
            height={viewH}
            preserveAspectRatio="xMidYMid meet"
            onError={() => setPhotoFailed(true)}
            aria-hidden="true"
          />
        ) : (
          <Mannequin male={male} />
        )}

        {boxes.map((b) => (
          <g key={`${b.piece.slug}:${b.regionId}`}>
            {b.regionId === 'bag' && (photoReady ? rig.bagStrap : 'M146 140 Q214 300 254 388') && (
              <path
                d={photoReady ? rig.bagStrap! : 'M146 140 Q214 300 254 388'}
                stroke={photoReady ? '#4a3118' : '#5a3d24'}
                strokeWidth={photoReady ? 13 : 5}
                fill="none"
                strokeLinecap="round"
                opacity={photoReady ? 0.9 : 0.75}
                aria-hidden="true"
              />
            )}
            <ModelImage
              href={b.piece.image}
              box={b.box}
              clipId={`clip-${uid}-${b.regionId}`}
              accessory={b.accessory}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
