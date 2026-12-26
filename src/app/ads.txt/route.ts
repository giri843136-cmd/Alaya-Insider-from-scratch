/**
 * /ads.txt — the Authorized Digital Sellers file for this domain.
 *
 * AdSense's own setup checklist asks for it: it declares that Google is the
 * only company allowed to sell this site's ad inventory, and it is what stops
 * "ads.txt not found" warnings in the AdSense dashboard. Without the file,
 * some demand simply never bids.
 *
 * One line, `google.com` as the seller, the publisher id, and Google's shared
 * certification authority id (f08c47fec0942fa0 — the same for every AdSense
 * publisher).
 *
 * Served by a route handler rather than a public/ file so it is emitted in the
 * build like every other machine document here, and so the publisher id lives
 * in exactly one obvious place.
 *
 * Content type is text/plain: crawlers reject the file if a browser sniffs it
 * as HTML.
 */
export const dynamic = 'force-dynamic';

import {ADSENSE_CLIENT} from '@/lib/adsense';
const PUBLISHER_ID = ADSENSE_CLIENT.replace(/^ca-/,'');

export function GET() {
  const body = PUBLISHER_ID ? [`google.com, ${PUBLISHER_ID}, DIRECT, f08c47fec0942fa0`, ''].join('\n') : '';

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
