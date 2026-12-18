import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { verifyPassword, generateToken } from '@/lib/auth';
import { rateLimit, getClientIP, IP_UNTRUSTABLE, loginIpRateLimitKey } from '@/lib/rate-limit';
import { encryptTotpSecret, readTotpSecret } from '@/lib/totp-secret';
import { isLockedOut, recordFailure, recordSuccess, getLockStatus, MAX_FAILURES, UNTRUSTABLE_BUCKET } from '@/lib/login-lockout';

/**
 * FIX B + FIX G (TASK 2) — explicit policy when the client IP is untrustable
 * (missing, multi-element or unparseable X-Forwarded-For):
 *
 *   FALL BACK TO THE ACCOUNT LOCK ONLY. The shared bucket RECORDS failures
 *   (visibility in logs / getLockStatus) but NEVER locks.
 *
 * Why: a shared key aggregates every header-stripped request; locking it
 * would let one attacker — or an edge misconfig — deny the login to all such
 * traffic for 15 minutes (a self-DoS). The account lock already bounds
 * guessing per credential and is authoritative for every attempt. Trusted-IP
 * requests keep the full per-IP lockout behaviour.
 */

export async function POST(req: NextRequest) {
  ensureDbReady();

  const ip = getClientIP(req);
  const ipLimitKey = loginIpRateLimitKey(ip);
  if (ipLimitKey) {
    const rl = rateLimit(ipLimitKey, 10, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many login attempts. Please wait a moment.' }, { status: 429 });
    }
  }

  try {
    const { email, password, twoFactorCode } = await req.json();
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 });
    }

    // Durable lockout (sqlite): 5 consecutive failures lock the account AND
    // the source IP for 15 minutes. Checked before credential verification so
    // locked identifiers never reach bcrypt. FIX G: the shared untrustable
    // bucket records but never locks (account lock is authoritative).
    const accountKey = String(email).trim().toLowerCase();
    const ipKey = ip === IP_UNTRUSTABLE ? UNTRUSTABLE_BUCKET : ip;
    if (isLockedOut(accountKey, ipKey)) {
      const status = getLockStatus(accountKey).locked ? getLockStatus(accountKey) : getLockStatus(ipKey);
      const minutes = Math.max(1, Math.ceil(status.retryAfterSeconds / 60));
      return NextResponse.json(
        { error: `Too many failed attempts. Locked for ${minutes} more minute${minutes === 1 ? '' : 's'}.` },
        { status: 429, headers: { 'Retry-After': String(status.retryAfterSeconds) } },
      );
    }

    const db = getDb();
    const user = db.prepare(`
      SELECT u.*, r.name as role_name, r.permissions as role_permissions
      FROM users u
      JOIN roles r ON u.role_id = r.id
      WHERE (LOWER(u.email) = LOWER(?) OR u.username = ?) AND u.is_active = 1
    `).get(email, email) as any;

    if (!user || !verifyPassword(password, user.password_hash)) {
      // Do not create lockout rows for arbitrary unknown email addresses.
      // A trusted source IP is still counted/locked; for an untrusted address,
      // there is no safe IP identity and the shared bucket must never block
      // unrelated users.
      if (user || ip !== IP_UNTRUSTABLE) {
        recordFailure(user ? accountKey : UNTRUSTABLE_BUCKET, ipKey);
      }
      const left = MAX_FAILURES - getLockStatus(accountKey).failures;
      return NextResponse.json(
        { error: left > 0 ? `Invalid credentials` : 'Too many failed attempts. Account locked for 15 minutes.' },
        { status: 401 },
      );
    }

    // Check if 2FA is enabled
    if (user.two_factor_enabled && user.two_factor_secret) {
      if (!twoFactorCode) {
        // Password correct but need 2FA code
        return NextResponse.json({ requires2FA: true, message: 'Enter your 2FA code' }, { status: 200 });
      }

      // Password and OTP are separate factors. A valid password must not allow
      // unlimited online guessing of the six-digit authenticator code.
      const otpLimit = rateLimit(`login-2fa:${accountKey}:${ip}`, 5, 10 * 60_000);
      if (!otpLimit.allowed) {
        return NextResponse.json(
          { error: 'Too many 2FA attempts. Please wait before trying again.' },
          { status: 429, headers: { 'Retry-After': '600' } },
        );
      }
      if (typeof twoFactorCode !== 'string' || !/^\d{6}$/.test(twoFactorCode.trim())) {
        recordFailure(accountKey, ipKey);
        return NextResponse.json({ error: 'Invalid 2FA code' }, { status: 401 });
      }

      const OTPAuth = await import('otpauth');
      const resolvedSecret = readTotpSecret(user.two_factor_secret);
      const totp = new OTPAuth.TOTP({
        issuer: 'Alaya Insider',
        label: user.email,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(resolvedSecret.secret),
      });
      const delta = totp.validate({ token: twoFactorCode.trim(), window: 1 });
      if (delta === null) {
        recordFailure(accountKey, ipKey);
        return NextResponse.json({ error: 'Invalid 2FA code' }, { status: 401 });
      }
      if (resolvedSecret.legacyPlaintext) {
        db.prepare('UPDATE users SET two_factor_secret = ? WHERE id = ? AND two_factor_secret = ?')
          .run(encryptTotpSecret(resolvedSecret.secret), user.id, user.two_factor_secret);
      }
    }

    db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(user.id);
    // FIX C (TASK 2): successful login clears the lockout for BOTH the
    // account and the IP/bucket that made this request.
    recordSuccess(accountKey, ipKey);

    const authUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      first_name: user.first_name,
      last_name: user.last_name,
      role_id: user.role_id,
      role_name: user.role_name,
      permissions: JSON.parse(user.role_permissions || '{}'),
    };

    const token = generateToken(authUser);

    const response = NextResponse.json({ user: authUser, token });
    response.cookies.set('auth_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
      path: '/',
    });

    return response;
  } catch (e: any) {
    console.error('Login error:', e);
    return NextResponse.json({ error: 'Login failed' }, { status: 500 });
  }
}
