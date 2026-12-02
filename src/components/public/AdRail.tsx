'use client';

/**
 * One gutter ad slot, sticky beside the content column.
 *
 * AdSense's own snippet expects an inline `(adsbygoogle = window.adsbygoogle
 * || []).push({})` next to each <ins>. This site's CSP forbids inline script
 * without a nonce, so the push runs from the React bundle instead (an effect),
 * which needs no nonce at all. The loader itself is nonce-bearing in the root
 * layout; until it arrives, `window.adsbygoogle` is the queue it reads.
 *
 * Three states, deliberately:
 *   - slot id configured  → a real <ins> unit, in reserved 160×600 space;
 *   - preview flag        → a labelled dashed box, so the layout can be
 *                           approved before any ad exists;
 *   - neither             → nothing is rendered and the aside collapses, so a
 *                           page with no ad configured is byte-identical to
 *                           what it was before ads existed.
 */

import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const WIDTH = 160;
const HEIGHT = 600;

export default function AdRail({
  side,
  client,
  slot,
  preview = false,
}: {
  side: 'left' | 'right';
  client: string;
  slot?: string;
  preview?: boolean;
}) {
  const pushed = useRef(false);

  useEffect(() => {
    if (!slot || pushed.current) return;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushed.current = true;
    } catch {
      // An ad blocker or a failed loader: the reserved box simply stays empty.
    }
  }, [slot]);

  const hasContent = Boolean(slot) || preview;

  return (
    <aside
      className={`ad-rail ad-rail--${side}`}
      aria-label={hasContent ? `Advertisement, ${side} column` : undefined}
      aria-hidden={hasContent ? undefined : true}
    >
      <div className="ad-rail__sticky">
        {slot ? (
          <ins
            className="adsbygoogle ad-rail__unit"
            style={{ display: 'block', width: WIDTH, height: HEIGHT }}
            data-ad-client={client}
            data-ad-slot={slot}
          />
        ) : preview ? (
          <div className="ad-rail__placeholder" aria-hidden="true">
            <span className="ad-rail__label">Advertisement</span>
            <span className="ad-rail__size">
              {WIDTH} × {HEIGHT}
            </span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
