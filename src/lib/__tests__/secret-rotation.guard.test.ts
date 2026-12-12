/**
 * Secret-rotation visibility guard (SECURITY incident, 2026-09-20).
 *
 * AUTH_SECRET is not only the JWT signing key — creators-api.ts derives the
 * AES-256-GCM key for credentials at rest from it
 * (sha256("alaya-creators:" + AUTH_SECRET)). Rotating the secret therefore
 * permanently invalidates every stored ciphertext. The failure mode to
 * prevent is SILENT undecryptable blobs: these tests pin that
 *   1. rotation makes decryptSecret THROW (never return garbage), and
 *   2. storedSecretHealth flips to { stored: true, readable: false } so the
 *      admin console can warn the human who owns the credentials.
 *
 * PERMANENT ORDERING RULE (ledger): rotate AUTH_SECRET before TASK 22/32
 * ever store a Creators credential.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.DATABASE_PATH = path.join(os.tmpdir(), `auth-rotation-test-${process.pid}.db`);

const Database = require('better-sqlite3');
{
  const db = new Database(process.env.DATABASE_PATH);
  db.prepare('CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, group_name TEXT, updated_at TEXT)').run();
  db.close();
}

const SECRET_A = 'rotation-secret-A-0123456789abcdef';
const SECRET_B = 'rotation-secret-B-0123456789abcdef';

process.env.AUTH_SECRET = SECRET_A;
const api = require('@/lib/creators-api');

afterAll(() => { try { fs.unlinkSync(process.env.DATABASE_PATH); } catch { /* ignore */ } });

describe('AUTH_SECRET rotation visibility', () => {
  test('decryptSecret throws (not silent) after rotation', () => {
    const ct = api.encryptSecret('pa-api-secret-value');
    expect(api.decryptSecret(ct)).toBe('pa-api-secret-value');
    process.env.AUTH_SECRET = SECRET_B;
    expect(() => api.decryptSecret(ct)).toThrow();
  });

  test('storedSecretHealth: nothing stored -> readable null', () => {
    process.env.AUTH_SECRET = SECRET_A;
    expect(api.storedSecretHealth('us')).toEqual({ stored: false, readable: null });
  });

  test('storedSecretHealth flips to unreadable after rotation (visible, not silent)', () => {
    process.env.AUTH_SECRET = SECRET_A;
    const ct = api.encryptSecret('pa-api-secret-value');
    const Database2 = require('better-sqlite3');
    const db = new Database2(process.env.DATABASE_PATH);
    db.prepare("INSERT OR REPLACE INTO site_settings (key, value) VALUES ('creators_secret_enc', ?)").run(ct);
    db.close();
    expect(api.storedSecretHealth('in')).toEqual({ stored: true, readable: true });
    process.env.AUTH_SECRET = SECRET_B;
    expect(api.storedSecretHealth('in')).toEqual({ stored: true, readable: false });
  });
});
