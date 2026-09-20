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
