/**
 * CLIENT ERROR REPORTING — a crashed page must leave a trace the operator can
 * actually find, without collecting anything about the visitor.
 *
 * Before this, `error.tsx` wrote to the visitor's own browser console. The
 * operator's only route to "is the site broken?" was a customer complaint.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';

const SECRET = 'test-secret-value-0123456789abcdef';
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-clierr-')), 'alaya.db');
  process.env.DATABASE_PATH = file;
  process.env.AUTH_SECRET = SECRET;
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@/lib/db-path').resetDbLocationCache?.();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const db = require('@/lib/db').default();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@/lib/schema').initializeDatabase();
  return { file, db };
}

describe('parseClientErrorReport', () => {
  const parse = (body: unknown) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { parseClientErrorReport } = require('@/lib/client-error-report');
    return parseClientErrorReport(body);
  };

  it('accepts the three fields the boundary sends', () => {
    const out = parse({ message: 'Cannot read properties of null', digest: 'abc123', path: '/products/x' });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.report).toEqual({ message: 'Cannot read properties of null', digest: 'abc123', path: '/products/x' });
  });

  it('rejects an absolute or protocol-relative URL as the path', () => {
    for (const bad of ['https://evil.example/x', '//evil.example', 'products', '', 42]) {
      expect(`${JSON.stringify(bad)}: ${parse({ message: 'x', path: bad }).ok}`).toBe(`${JSON.stringify(bad)}: false`);
    }
  });

  it('keeps the path and drops the query (a search query is visitor speech)', () => {
    const out = parse({ message: 'x', path: '/search?q=private+medical+thing#top' });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.report.path).toBe('/search');
  });

  it('flattens control characters so one report is one log line', () => {
    const out = parse({ message: 'line one\n\tline two\u0000', path: '/a' });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.report.message).toBe('line one line two');
  });

  it('caps message and digest instead of storing a document', () => {
    const out = parse({ message: 'm'.repeat(5000), digest: 'd'.repeat(500), path: '/a' });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.report.message.length).toBe(300);
      expect(out.report.digest.length).toBe(64);
    }
  });

  it('refuses a body with no message or no body at all', () => {
    expect(parse({ path: '/a' }).ok).toBe(false);
    expect(parse(null).ok).toBe(false);
    expect(parse('nope').ok).toBe(false);
  });
});

describe('POST /api/client-error', () => {
  const cleanups: string[] = [];
  afterAll(() => {
    delete process.env.DATABASE_PATH;
    for (const f of cleanups) fs.rmSync(path.dirname(f), { recursive: true, force: true });
  });

  const post = async (body: unknown, ip = '203.0.113.7') => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { POST } = require('@/app/api/client-error/route');
    const request = new NextRequest('http://localhost/api/client-error', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-real-ip': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return POST(request);
  };

  it('records the crash where the operator will see it', async () => {
    const { file, db } = setup();
    cleanups.push(file);

    const response = await post({ message: 'Boom on the shelf', digest: 'd-1', path: '/products/mug' }, '198.51.100.1');
    expect(response.status).toBe(204);

    const rows = db.prepare("SELECT action, entity_id, details FROM activity_logs WHERE action = 'client_error'").all();
    expect(rows).toHaveLength(1);
    expect(rows[0].entity_id).toBe('/products/mug');
    expect(JSON.parse(rows[0].details)).toEqual({ message: 'Boom on the shelf', digest: 'd-1' });
  }, 30_000);

  it('answers 204 and records nothing for junk', async () => {
    const { file, db } = setup();
    cleanups.push(file);

    expect((await post('not json', '198.51.100.2')).status).toBe(204);
    expect((await post({ path: '/a' }, '198.51.100.3')).status).toBe(204);
    expect((await post({ message: 'x', path: 'https://evil.example' }, '198.51.100.4')).status).toBe(204);
    expect(db.prepare("SELECT COUNT(*) AS n FROM activity_logs WHERE action = 'client_error'").get()).toEqual({ n: 0 });
  }, 30_000);

  it('is rate limited, and still answers 204 when it refuses', async () => {
    const { file, db } = setup();
    cleanups.push(file);

    for (let i = 0; i < 12; i += 1) {
      const response = await post({ message: `flood ${i}`, path: '/a' }, '198.51.100.9');
      expect(response.status).toBe(204);
    }
    const recorded = (db.prepare("SELECT COUNT(*) AS n FROM activity_logs WHERE action = 'client_error'").get() as any).n;
    // 10 per minute per IP: the flood cannot fill the operator's log.
    expect(recorded).toBe(10);
  }, 30_000);

  it('both error boundaries report, and neither blocks the page', () => {
    for (const file of ['src/app/error.tsx', 'src/app/global-error.tsx']) {
      const source = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
      expect(`${file}: ${source.includes("fetch('/api/client-error'")}`).toBe(`${file}: true`);
      expect(`${file}: ${source.includes('keepalive: true')}`).toBe(`${file}: true`);
      // Reporting is wrapped: the reporter must never be the second failure.
      expect(`${file}: ${/catch\s*\{/.test(source)}`).toBe(`${file}: true`);
      // No identifiers, no stack, no query string leave the browser.
      for (const forbidden of ['localStorage', 'document.cookie', 'error.stack', 'location.search']) {
        expect(`${file} ${forbidden}: ${source.includes(forbidden)}`).toBe(`${file} ${forbidden}: false`);
      }
    }
  });
});
