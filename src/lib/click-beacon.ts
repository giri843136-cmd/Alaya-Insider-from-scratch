/**
 * TASK 18 — the durable outbound-click transport (the "click loop" input).
 *
 * WHY THIS EXISTS: both click sites used to call fetch('/api/clicks') from
 * inside an onClick. When the tab navigates away (Amazon opens in a new tab
 * on desktop, SAME tab on webviews/quick-closes) the browser drops in-flight
 * fetch() work and the click never existed. sendBeacon exists precisely for
 * this handoff; this module owns it.
 *
 * CONTRACT (guarded by task18-click-durability.guard.test.ts):
 *   - Primary: navigator.sendBeacon('/api/clicks', Blob(application/json)).
 *     Returns true when the browser QUEUED it (durability is then the
 *     browser's contract — the queue flushes at unload).
 *   - Fallback (beacon missing, throws, or returns false = queue full):
 *     a 1x1 image-ping GET to /api/clicks?... — GET navigations ride the
 *     document's keepalive pipeline, which survives the same unload window.
 *     The GET writer answers 204 with no body so the image decode stays a
 *     no-op.
 *   - Injected primitives ({ beacon, imagePing }) so the unload race is
 *     testable in a node environment without jsdom.
 *   - The payload is a plain allow-listed object: product_id,
 *     destination_type, store, source_page. No price/rating/review data,
 *     no visitor identifier, no IP — ever (privacy ruling, owner 2026-09-23).
 *
 * This module is the ONLY caller of /api/clicks in src/ (guard-enforced):
 * a second direct fetch anywhere would silently bypass durability.
 */

import { trackAffiliateOutboundClick } from './affiliate-analytics';

export interface ClickBeaconPayload {
  product_id: string | null;
  destination_type: 'global' | 'india';
  store: string;
  source_page: string;
}

export interface ClickBeaconDeps {
  /** Public listing slug for GA4 only; never changes the durable beacon payload. */
  analyticsProductSlug?: string;
  /** navigator.sendBeacon, injectable for tests. Missing/throws/false → fallback. */
  beacon?: (url: string, data: BodyInit) => boolean;
  /** The image-ping fallback, injectable for tests. */
  imagePing?: (url: string) => void;
}

const ENDPOINT = '/api/clicks';

function buildQuery(payload: ClickBeaconPayload): string {
  const p = new URLSearchParams();
  p.set('product_id', payload.product_id || '');
  p.set('destination_type', payload.destination_type === 'india' ? 'india' : 'global');
  p.set('store', payload.store === 'us' ? 'us' : 'in');
  p.set('source_page', (payload.source_page || '').slice(0, 200));
  return p.toString();
}

export function sendClickBeacon(payload: ClickBeaconPayload, deps: ClickBeaconDeps = {}): 'beacon' | 'ping' | 'none' {
  trackAffiliateOutboundClick({...payload,product_slug:deps.analyticsProductSlug});
  const body = JSON.stringify(payload);
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;

  const beacon = deps.beacon || (nav && typeof nav.sendBeacon === 'function' ? nav.sendBeacon.bind(nav) : undefined);
  if (beacon) {
    try {
      const blob = new Blob([body], { type: 'application/json' });
      if (beacon(ENDPOINT, blob as unknown as BodyInit)) return 'beacon';
    } catch {
      // queue-full refusals and unload races surface as throws or false — fall through
    }
  }

  const imagePing =
    deps.imagePing ||
    ((url: string) => {
      try {
        // 1x1 GIF ping; the writer answers 204 no-body. Fire-and-forget on
        // purpose: keepalive GET navigation, survives the unload window.
        new Image().src = url;
      } catch {
        /* nothing else to try — the click is lost, never block navigation */
      }
    });

  try {
    imagePing(`${ENDPOINT}?${buildQuery(payload)}`);
    return 'ping';
  } catch {
    return 'none';
  }
}
