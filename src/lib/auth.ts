import jwt from 'jsonwebtoken';
import bcryptjs from 'bcryptjs';
import { cookies, headers } from 'next/headers';
import getDb from './db';
import { getAuthSecret, assertUsableSessionSecret } from './auth-secret';
import { sessionInvalidatedAt } from './change-password';

// TASK 2 FIX A: shared hard-fail guard — in production a missing AUTH_SECRET
// throws at module load (no insecure fallback value, here or anywhere else).
// Dev/test keeps a loudly-warned sentinel so local development still boots.
const AUTH_SECRET = getAuthSecret();

const JWT_EXPIRY = process.env.JWT_EXPIRY || '7d';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  role_id: string;
  role_name: string;
  permissions: Record<string, boolean>;
}

export function generateToken(user: AuthUser): string {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role_name },
    AUTH_SECRET,
    { expiresIn: JWT_EXPIRY as any }
  );
}

export function verifyToken(token: string): any {
  // FIX E: even if a serve somehow loaded the dev sentinel (unset secret at
  // module load of a differently-configured bundle), it must never verify a
  // session with the public-in-repo value. Throw loudly instead.
  assertUsableSessionSecret(AUTH_SECRET);
  try {
    return jwt.verify(token, AUTH_SECRET);
  } catch {
    return null;
  }
}

export async function getAuthUser(): Promise<AuthUser | null> {
  // Step 1: collect BOTH credentials the browser may present. This is the only
  // section we protect with try/catch — headers/cookies can throw in unusual
  // Next.js rendering contexts (SSG, middleware, etc.) and that is *not* a
  // server error; it just means "no auth available".
  let headerToken: string | undefined;
  let cookieToken: string | undefined;
  try {
    const hdrs = await headers();
    const authHeader = hdrs.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      headerToken = authHeader.slice(7).trim() || undefined;
    }
    try {
      cookieToken = (await cookies()).get('auth_token')?.value || undefined;
    } catch {
      // cookies() can throw in certain Next.js contexts — that's OK
    }
  } catch {
    // headers() itself threw — treat as "no auth context available"
    return null;
  }

  // Step 2: authenticate if EITHER credential is a live session.
  //
  // FIX (owner report 2026-11-26: "still i cant able to import"). The admin
  // panel sends the cookie AND the token it keeps in localStorage. The bearer
  // token used to win outright, so a stale localStorage token — issued under a
  // rotated AUTH_SECRET, or simply expired — returned null for every admin
  // WRITE while pages kept rendering, because middleware reads only the
  // cookie. That is a logged-in operator being told "Unauthorized" by a write
  // they are entitled to make. Two signed credentials are presented; the
  // request is authenticated when either one is live.
  //
  // Security is unchanged in both directions: a valid bearer is still honoured
  // (API callers unaffected), and an invalid one grants nothing — it merely
  // stops masking a session the browser legitimately holds. The per-token
  // checks below (signature, claims, is_active, sign-out-everywhere) are
  // applied to whichever token authenticates.
  const candidates = headerToken === cookieToken ? [headerToken] : [headerToken, cookieToken];
  for (const token of candidates) {
    if (!token) continue;
    const user = await userFromToken(token);
    if (user) return user;
  }
  return null;
}

/**
 * Steps 2-4 for one token: verify the signature/claims, resolve a live user,
 * and honour sign-out-everywhere. Returns null when the token is not a live
 * session — never throws for an expected failure.
 */
async function userFromToken(token: string): Promise<AuthUser | null> {
  const decoded = verifyToken(token);
  if (!decoded || typeof decoded !== 'object') {
    return null;
  }
  if (typeof decoded.id !== 'string' || decoded.id.trim() === '') {
    return null;
  }
  if (typeof decoded.exp !== 'number') {
    return null;
  }

  // Step 3: Look up the user in the database.
  // If the DB query fails (lock, corruption, etc.) we let the exception
  // propagate so the route handler can return a 500 — NOT a fake 401.
  const db = getDb();
  const user = db.prepare(`
    SELECT u.*, r.name as role_name, r.permissions as role_permissions
    FROM users u
    JOIN roles r ON u.role_id = r.id
    WHERE u.id = ? AND u.is_active = 1
  `).get(decoded.id) as any;

  if (!user) {
    return null;
  }

  // TASK 30 — sign out everywhere: tokens issued at or before the user's
  // last credential change are dead. users.updated_at is written ONLY by the
  // password-change flow (grep-verified: login writes last_login, 2FA writes
  // two_factor_*) — so no other action can invalidate sessions, and no DB
  // schema change is needed. sessionInvalidatedAt fails OPEN on absent or
  // unparseable timestamps (a data hiccup must not log everyone out); seeded
  // and legacy rows carry their creation timestamp, which predates every
  // issued token, so nobody is spuriously logged out. Boundary: updated_at
  // has second precision, so a token issued in the same second as the
  // change may linger for up to 1 second.
  if (typeof decoded.iat === 'number') {
    const invalidatedAt = sessionInvalidatedAt(user.updated_at);
    if (invalidatedAt !== null && decoded.iat * 1000 <= invalidatedAt) {
      return null;
    }
  }

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    first_name: user.first_name,
    last_name: user.last_name,
    role_id: user.role_id,
    role_name: user.role_name,
    permissions: JSON.parse(user.role_permissions || '{}'),
  };
}

export function hashPassword(password: string): string {
  return bcryptjs.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcryptjs.compareSync(password, hash);
}

export function hasPermission(user: AuthUser, permission: string): boolean {
  if (user.permissions.all) return true;
  return !!user.permissions[permission];
}
