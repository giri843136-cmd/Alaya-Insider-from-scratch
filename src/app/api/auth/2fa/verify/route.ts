import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { rateLimit } from '@/lib/rate-limit';
import * as OTPAuth from 'otpauth';

export async function POST(req: NextRequest) {
  ensureDbReady();
  const authUser = await getAuthUser();
  if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit(`2fa-verify:${authUser.id}`, 5, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many verification attempts. Please wait before trying again.' },
      { status: 429, headers: { 'Retry-After': '600' } },
    );
  }

  let body: { code?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'A six-digit authenticator code is required.' }, { status: 400 });
  }
  if (typeof body?.code !== 'string' || !/^\d{6}$/.test(body.code.trim())) {
    return NextResponse.json({ error: 'Enter a valid six-digit authenticator code.' }, { status: 400 });
  }
  const cleanCode = body.code.trim();

  const db = getDb();
  const user = db.prepare('SELECT two_factor_secret FROM users WHERE id = ?').get(authUser.id) as any;
  if (!user?.two_factor_secret) {
    return NextResponse.json({ error: 'No 2FA setup found. Run setup first.' }, { status: 400 });
  }

  const totp = new OTPAuth.TOTP({
    issuer: 'Alaya Insider',
    label: authUser.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(user.two_factor_secret),
  });

  const delta = totp.validate({ token: cleanCode, window: 1 });
  if (delta === null) {
    return NextResponse.json({ error: 'Invalid code. Try again.' }, { status: 400 });
  }

  db.prepare('UPDATE users SET two_factor_enabled = 1 WHERE id = ?').run(authUser.id);
  return NextResponse.json({ success: true, message: '2FA enabled successfully' });
}
