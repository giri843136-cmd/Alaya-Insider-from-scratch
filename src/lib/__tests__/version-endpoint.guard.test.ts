/**
 * GUARD — "which build is this device talking to?" must be answerable from any
 * device, without a session, and never from a cache.
 *
 * Owner report (2026-11-26): the same site works in one place and not on other
 * devices. With server-rendered HTML and conservative CSS, the usual cause is
 * that the devices are talking to different builds — an edge/CDN copy, a second
 * host, or a cached page. /api/version makes that a one-line comparison.
 *
 * Pinned here:
 *   - no session required (an operator's phone is often not logged in);
 *   - the answer is NEVER cacheable, or it cannot answer the question;
 *   - it names the build (sha/builtAt) and whether the catalogue's images
 *     really exist on this host;
 *   - it publishes a CONTENT fingerprint — the catalogue as this server sees
 *     it — so "sometimes it shows, sometimes it does not" can be split into
 *     cache (same fingerprint) vs two stores (different fingerprint);
 *   - it leaks nothing: no paths, no env values, no secrets;
 *   - an unreadable database or missing marker degrades to nulls, not a 500.
 */
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.DATABASE_PATH = process.env.DATABASE_PATH || path.join(os.tmpdir(), `version-${process.pid}.db`);

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

describe('/api/version', () => {
  let GET: any;

  beforeAll(async () => {
    const { initializeDatabase } = await import('@/lib/schema');
    initializeDatabase();
    ({ GET } = await import('@/app/api/version/route'));
  });

  it('answers without a session', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
  });

  it('is never cached — a cached answer to this question is worthless', async () => {
    const res = await GET();
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
  });

  it('names the build this host is running', async () => {
    const body = await (await GET()).json();
    expect(body).toHaveProperty('sha');
    expect(body).toHaveProperty('builtAt');
    expect(body.serverTime).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('reports image integrity for THIS deployment', async () => {
    const body = await (await GET()).json();
    expect(body.images).toEqual(
      expect.objectContaining({ ok: expect.any(Boolean), checked: expect.any(Number), missingCount: expect.any(Number) }),
    );
    expect(typeof body.products).toBe('number');
  });

  it('publishes the catalogue fingerprint this server actually holds', async () => {
    const body = await (await GET()).json();
    expect(body.content).toEqual(
      expect.objectContaining({
        fingerprint: expect.stringMatching(/^[0-9a-f]{12}$/),
        products: expect.any(Number),
        published: expect.any(Number),
        categories: expect.any(Number),
        brands: expect.any(Number),
      }),
    );
    expect(body.content.published).toBeLessThanOrEqual(body.content.products);
    // Stable across two reads of an unchanged database — otherwise the
    // fingerprint could never settle a "is my edit live?" argument.
    const again = await (await GET()).json();
    expect(again.content.fingerprint).toBe(body.content.fingerprint);
  });

  it('names the process that answered, so a rolling deploy is visible', async () => {
    const body = await (await GET()).json();
    expect(body.instance).toEqual(
      expect.objectContaining({ pid: expect.any(Number), startedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) }),
    );
  });

  it('leaks nothing beyond the build fingerprint', async () => {
    const text = await (await GET()).text();
    expect(text).not.toMatch(/DATABASE_PATH|\/home\/|AUTH_SECRET|password|postgres:\/\//i);
  });
});
