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
import type { Piece } from '@/lib/wardrobe';
import css from './Looks.module.css';

/**
 * Illustrated model — a flat 2D mannequin with every selected piece pasted
 * into the shape it belongs to (torso, legs, feet, wrist…). This is the
 * second preview beside the 3D atelier: same selection, different medium.
 *
 * It re-renders from the same selection as every other surface, so swapping a
 * piece in the list re-composes the model immediately. The 3D preview and the
 * product photos stay alongside it.
 *
 * Until the owner's model image is provided (see docs/MODEL-IMAGE-OUTFIT.md)
 * the base is a neutral mannequin drawn in SVG — a fixed stand-in, never a
 * prediction of a real person's measurements.
 */

function modelAlt(pieces: readonly Piece[], male: boolean) {
  const who = male ? 'Male' : 'Female';
  return `${describeLook(pieces)}. Illustrated mannequin (${who}). Illustrative only — check the photos for exact cuts, fabrics and prints.`;
}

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
  fit,
  clipId,
  accessory,
}: {
  href: string;
  box: { x: number; y: number; w: number; h: number };
  fit: 'slice';
  clipId: string;
  accessory: boolean;
}) {
  const [failed, setFailed] = useState(false);
  // Accessories get a background-removed copy of the photo so the jewel sits
  // on the body instead of in a sticker box. Garments keep the original file.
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

export default function LookModel({
  pieces,
  male,
}: {
  pieces: readonly Piece[];
  male: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const boxes = renderPlan(pieces, male);
  const clips = new Map<RegionId, Clip>();
  for (const b of boxes) if (!clips.has(b.regionId)) clips.set(b.regionId, b.clip);
  const skinId = `skin-${uid}`;
  const softId = `soft-${uid}`;
  const torso = male
    ? 'M141 132 C164 117 236 117 259 132 C266 168 261 210 252 246 C246 282 245 312 243 332 L157 332 C155 312 154 282 148 246 C139 210 134 168 141 132 Z'
    : 'M146 132 C168 117 232 117 254 132 C258 168 254 208 248 246 C246 282 245 312 243 332 L157 332 C155 312 154 282 152 246 C146 208 142 168 146 132 Z';
  const hipRx = male ? 54 : 62;

  return (
    <div className={css.modelPlate} role="img" aria-label={modelAlt(pieces, male)}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={skinId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f3d5b0" />
            <stop offset="1" stopColor="#e1b88e" />
          </linearGradient>
          <filter id={softId} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="5" stdDeviation="6" floodColor="#3a2818" floodOpacity="0.16" />
          </filter>
          {[...clips].map(([rid, clip]) => (
            <clipPath id={`clip-${uid}-${rid}`} key={rid}>
              <ClipShape clip={clip} />
            </clipPath>
          ))}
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

        {/* garments and accessories — painter order, bottom to top */}
        {boxes.map((box) => (
          <g key={`${box.piece.slug}:${box.regionId}`}>
            {box.regionId === 'bag' && (
              <path
                d="M146 140 Q214 300 254 388"
                stroke="#5a3d24"
                strokeWidth="5"
                fill="none"
                strokeLinecap="round"
                opacity="0.75"
                aria-hidden="true"
              />
            )}
            <ModelImage
              href={box.piece.image}
              box={box.box}
              fit={box.fit}
              clipId={`clip-${uid}-${box.regionId}`}
              accessory={box.accessory}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
