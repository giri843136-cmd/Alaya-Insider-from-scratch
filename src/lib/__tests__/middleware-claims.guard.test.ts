/**
 * Middleware token-claims guard (SECURITY incident, 2026-09-20).
 *
 * The defect: hasValidSession verified the JWT SIGNATURE ONLY — any leaked
 * AUTH_SECRET was a permanent, unrevocable admin key. These tests pin the
 * owner-mandated rule: a correctly-signed token is refused unless it carries
 * a non-empty `id`, a numeric `exp` (no forever-tokens), and an `id` matching
 * a real, ACTIVE user in the database.
 *
 * Hermetic DB: a temp SQLite file with a minimal users table is created
 * BEFORE the middleware module is imported (db.ts reads DATABASE_PATH lazily).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.DATABASE_PATH = path.join(os.tmpdir(), `auth-claims-test-${process.pid}.db`);

const Database = require('better-sqlite3');
{
  const db = new Database(process.env.DATABASE_PATH);
  db.prepare('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, is_active INTEGER NOT NULL DEFAULT 1)').run();
  db.prepare('INSERT OR IGNORE INTO users (id, is_active) VALUES (1, 1)').run(); // active admin
  db.prepare('INSERT OR IGNORE INTO users (id, is_active) VALUES (2, 0)').run(); // deactivated
  db.close();
}

jest.mock('@/lib/auth-secret', () => ({
  getAuthSecret: () => 'test-secret-value-0123456789abcdef',
  assertUsableSessionSecret: () => {},
}));

const jwt = require('jsonwebtoken');
const middleware = require('@/middleware').middleware as (
  req: Partial<import('next/server').NextRequest>,
) => Response & { headers: Headers };

const SECRET = 'test-secret-value-0123456789abcdef';
const FUTURE = Math.floor(Date.now() / 1000) + 3600;
const PAST = Math.floor(Date.now() / 1000) - 3600;

function makeReq(pathname: string, token?: string) {
  const url = new URL(`https://alayainsider.com${pathname}`);
  return {
    nextUrl: { pathname },
    url: url.toString(),
    cookies: token
      ? { get: (name: string) => (name === 'auth_token' ? { value: token } : undefined) }
      : { get: () => undefined },
  } as unknown as Partial<import('next/server').NextRequest>;
}

const rejected = (token?: string) =>
  middleware(makeReq('/admin/products', token)).status === 302;

describe('middleware token-claims enforcement', () => {
  test('correctly-signed token with valid claims (real active user + exp) is ACCEPTED', () => {
    expect(rejected(jwt.sign({ id: '1', email: 'a@b.c', role: 'super_admin', exp: FUTURE }, SECRET))).toBe(false);
  });

  test('correctly-signed token with NO claims is refused (the leak scenario)', () => {
    expect(rejected(jwt.sign({}, SECRET))).toBe(true);
  });

  test('correctly-signed token WITHOUT exp is refused (no forever-tokens)', () => {
    expect(rejected(jwt.sign({ id: '1', email: 'a@b.c', role: 'super_admin' }, SECRET))).toBe(true);
  });

  test('expired token is refused', () => {
    expect(rejected(jwt.sign({ id: '1', exp: PAST }, SECRET))).toBe(true);
  });

  test('id of a NONEXISTENT user is refused', () => {
    expect(rejected(jwt.sign({ id: '999', exp: FUTURE }, SECRET))).toBe(true);
  });

  test('id of an INACTIVE user is refused', () => {
    expect(rejected(jwt.sign({ id: '2', exp: FUTURE }, SECRET))).toBe(true);
  });

  test('empty-string id is refused', () => {
    expect(rejected(jwt.sign({ id: '', exp: FUTURE }, SECRET))).toBe(true);
  });

  test('anonymous request still redirected (no regressions)', () => {
    expect(rejected(undefined)).toBe(true);
  });
});

/**
 * 2026-11-21 — Bearer parity for API callers.
 *
 * getAuthUser() has always accepted `Authorization: Bearer <jwt>`; the admin
 * API gate read only the cookie. An API client therefore presented a token
 * every route considered valid and got 401 from the middleware before the
 * route ran. The gate and the handlers now agree for /api/admin/*, while
 * PAGES stay cookie-only (a header cannot navigate a browser).
 */
describe('middleware admin-API gate — Bearer parity', () => {
  function apiReq(pathname: string, bearer?: string, cookie?: string) {
    const headers = new Headers();
    if (bearer) headers.set('authorization', `Bearer ${bearer}`);
    if (cookie) headers.set('cookie', `auth_token=${cookie}`);
    return {
      nextUrl: { pathname },
      url: `https://alayainsider.com${pathname}`,
      headers,
      cookies: {
        get: (name: string) => (name === 'auth_token' && cookie ? { value: cookie } : undefined),
      },
    } as unknown as Partial<import('next/server').NextRequest>;
  }

  const status = (r: any) => middleware(r).status;

  test('a valid Bearer token opens an admin API route', () => {
    const t = jwt.sign({ id: '1', email: 'a@b.c', role: 'super_admin', exp: FUTURE }, SECRET);
    expect(status(apiReq('/api/admin/categories', t))).not.toBe(401);
  });

  test('a valid cookie still opens it (no regression)', () => {
    const t = jwt.sign({ id: '1', email: 'a@b.c', role: 'super_admin', exp: FUTURE }, SECRET);
    expect(status(apiReq('/api/admin/categories', undefined, t))).not.toBe(401);
  });

  test('no credentials is still a 401', () => {
    expect(status(apiReq('/api/admin/categories'))).toBe(401);
  });

  test('a forged Bearer is refused', () => {
    const bad = jwt.sign({ id: '1', exp: FUTURE }, 'not-the-secret');
    expect(status(apiReq('/api/admin/categories', bad))).toBe(401);
  });

  test('a Bearer token carries no power over admin PAGES', () => {
    const t = jwt.sign({ id: '1', email: 'a@b.c', role: 'super_admin', exp: FUTURE }, SECRET);
    // Pages answer with a redirect to the login screen, never a rendered shell.
    expect(status(apiReq('/admin/art', t))).toBe(302);
  });
});
