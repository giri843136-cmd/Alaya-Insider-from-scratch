import { NextRequest, NextResponse } from 'next/server';
import { getClientIP, IP_UNTRUSTABLE } from '@/lib/rate-limit';

/**
 * DEBUG-ONLY peer-IP diagnostic for confirming Hostinger's CDN headers.
 *
 * Returns 404 unless DEBUG_IP=1 is set AND the caller supplies the configured
 * CRON_SECRET in the x-cron-secret header. The same shared secret is already
 * used for scheduled jobs; no second debug credential is introduced. The
 * diagnostic must never be openly readable while enabled. It echoes only
 * header/connection metadata, never cookies, auth state or any secret.
 * Also disabled during `next build` pre-renders so it can never be baked.
 *
 * Purpose: run the two RUNBOOK curls against https://alayainsider.com —
 *   1) with a spoofed X-Forwarded-For header, 2) without one — and compare:
 *   - "resolved": "IP_UNTRUSTABLE"  → the header SURVIVED to the app, i.e.
 *     the edge APPENDS/passes XFF (getClientIP correctly rejected the chain).
 *   - "resolved": the address nginx saw (no XFF in the response at all) →
 *     the edge OVERWRITES XFF and the per-IP lockout is safe to trust.
 */
export const dynamic = 'force-dynamic';

function hasDebugAuthorization(req: NextRequest): boolean {
  const expected = String(process.env.CRON_SECRET || '').trim();
  const supplied = String(req.headers.get('x-cron-secret') || '').trim();
  return Boolean(expected && supplied && supplied === expected);
}

export function GET(req: NextRequest) {
  if (
    process.env.DEBUG_IP !== '1' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    !hasDebugAuthorization(req)
  ) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const xff = req.headers.get('x-forwarded-for');
  const resolved = getClientIP(req);

  return NextResponse.json(
    {
      // What getClientIP resolved for this request (IP_UNTRUSTABLE = header
      // missing, multi-element, or unparseable — see rate-limit.ts).
      resolved,
      untrustable: resolved === IP_UNTRUSTABLE,
      // Raw edge headers, first-hop last (read bottom-up):
      headers: {
        'x-forwarded-for': xff,
        'x-real-ip': req.headers.get('x-real-ip'),
        host: req.headers.get('host'),
        via: req.headers.get('via'),
        'cf-ipcountry': req.headers.get('cf-ipcountry'),
      },
      verdict: req.headers.get('x-real-ip')
        ? 'X-Real-IP is present; getClientIP prefers this Hostinger CDN-provided address over any client-supplied XFF prefix. Confirm CDN traffic cannot bypass the CDN.'
        : xff
          ? xff.includes(',')
            ? 'X-Real-IP is absent and XFF is multi-hop; the resolver safely rejects this chain. Verify Hostinger CDN configuration.'
            : 'X-Real-IP is absent; resolver uses the single XFF address as a compatibility fallback.'
          : 'Neither X-Real-IP nor XFF is present; the resolver uses the shared untrusted bucket.',
      note: 'Debug route (DEBUG_IP=1). Disable on the VPS after use: remove DEBUG_IP and restart.',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
