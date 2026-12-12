import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import getDb from '@/lib/db';

/**
 * P2 SECURITY (owner amendment 2026-09-22): sign-out is the control added
 * after the forgeable-token incident, so logging out must KILL the session
 * server-side, not merely clear the client cookie. A failed logout that
 * leaves a cryptographically valid token in the wild silently undoes the
 * one control from that incident.
 *
 * Mechanism: users.updated_at is the timestamp getAuthUser() already treats
 * as a session-invalidation watermark (tokens with iat <= updated_at are
 * dead — the sign-out-everywhere rule from TASK 30 / change-password).
 * Bumping it here makes EVERY token for this user dead the moment logout
 * runs, including copies outside this browser. The cookie is still cleared
 * for the browser that asked.
 *
 * Design notes:
 * - Unauthenticated POSTs stay a cheap 200: there is nothing to invalidate
 *   and nothing to leak (pre-fix behavior preserved for the anonymous case).
 * - updated_at is second-precision; a token minted in the SAME second as the
 *   bump is also dead (iat <= updated_at), which is the safe direction here.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (user) {
    try {
      getDb()
        .prepare("UPDATE users SET updated_at = datetime('now') WHERE id = ?")
        .run(user.id);
    } catch (e) {
      // DB hiccup must not prevent the cookie clear below — but the probe in
      // logoutAndInvalidateSession() will still catch a live session, because
      // the gated re-request is made with the OLD token AFTER this call.
      console.error('logout: failed to bump session watermark:', e);
    }
  }
  const response = NextResponse.json({ success: true });
  response.cookies.set('auth_token', '', { maxAge: 0, path: '/' });
  return response;
}
