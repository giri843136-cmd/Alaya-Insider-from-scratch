import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, verifyPassword } from '@/lib/auth';
import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  ensureDbReady();
  const authUser = await getAuthUser();
  if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit(`2fa-disable:${authUser.id}`, 5, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many attempts. Please wait before trying again.' },
      { status: 429, headers: { 'Retry-After': '600' } },
    );
  }

  let body: { current_password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Current password confirmation is required.' }, { status: 400 });
  }
  if (typeof body?.current_password !== 'string' || !body.current_password) {
    return NextResponse.json({ error: 'Enter your current password to disable two-factor authentication.' }, { status: 400 });
  }

  const db = getDb();
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ? AND is_active = 1').get(authUser.id) as
    | { password_hash: string }
    | undefined;
  if (!user || !verifyPassword(body.current_password, user.password_hash)) {
    return NextResponse.json({ error: 'The current password is incorrect. Two-factor authentication is still enabled.' }, { status: 401 });
  }

  // Changing a security factor invalidates all existing sessions.
  db.prepare("UPDATE users SET two_factor_enabled = 0, two_factor_secret = '', updated_at = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = ?")
    .run(authUser.id);

  const response = NextResponse.json({ success: true, signedOut: true });
  response.cookies.set('auth_token', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
    path: '/',
  });
  return response;
}
