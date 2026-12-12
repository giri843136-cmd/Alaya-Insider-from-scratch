import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, verifyPassword } from '@/lib/auth';
import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { rateLimit } from '@/lib/rate-limit';
import { encryptTotpSecret } from '@/lib/totp-secret';
import * as OTPAuth from 'otpauth';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const QRCode = require('qrcode');

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  ensureDbReady();
  const authUser = await getAuthUser();
  if (!authUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = rateLimit(`2fa-setup:${authUser.id}`, 5, 10 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many setup attempts. Please wait before trying again.' },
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
    return NextResponse.json({ error: 'Enter your current password to set up two-factor authentication.' }, { status: 400 });
  }

  const db = getDb();
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ? AND is_active = 1').get(authUser.id) as
    | { password_hash: string }
    | undefined;
  if (!user || !verifyPassword(body.current_password, user.password_hash)) {
    return NextResponse.json({ error: 'The current password is incorrect. Two-factor authentication was not changed.' }, { status: 401 });
  }

  const totp = new OTPAuth.TOTP({
    issuer: 'Alaya Insider',
    label: authUser.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  });

  const secret = totp.secret.base32;
  const uri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(uri, { width: 200, margin: 2 });

  // Save a pending secret only after the password step-up succeeded. It is
  // not enabled until /verify validates a current TOTP code.
  db.prepare('UPDATE users SET two_factor_secret = ?, two_factor_enabled = 0 WHERE id = ?').run(encryptTotpSecret(secret), authUser.id);

  return NextResponse.json({ secret, uri, qr: qrDataUrl }, { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate', Pragma: 'no-cache' } });
}
