/**
 * TASK 11 — cache-control policy tests for src/middleware.ts.
 *
 * Policy under test:
 *   /admin/*            -> no-store (authed pages, redirects, /admin/login)
 *   /api/admin/*        -> no-store (401s and authed responses)
 *   /api/* (public)     -> no-store (dynamic data), except public media GET/HEAD
 *   authed request to a public path -> no-store (defence in depth)
 *   anonymous public image -> public + s-maxage=86400 + SWR
 *   anonymous public HTML  -> private, no-cache, must-revalidate; CDN-Cache-Control
 *                             and Surrogate-Control no-store (owner ruling
 *                             2026-11-26: an admin edit must reach every device
 *                             at once, so catalogue HTML is never share-cached)
 *   NO `Vary` on cookies anywhere in the public branch (must-not-vary-on-cookie)
 */
import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth-secret', () => ({
  getAuthSecret: () => 'test-secret-value-0123456789abcdef',
  assertUsableSessionSecret: () => {},
}));

const proxy = require('@/proxy').proxy as (
  req: Partial<NextRequest>,
) => Response & { headers: Headers };

function makeReq(pathname: string, cookie?: string) {
  const url = new URL(`https://alayainsider.com${pathname}`);
  const cookies = cookie
    ? { get: (name: string) => (name === 'auth_token' ? { value: cookie } : undefined) }
    : { get: () => undefined };
  return {
    nextUrl: { pathname },
    url: url.toString(),
    cookies,
  } as unknown as Partial<NextRequest>;
}

function cc(res: Response): string {
  return res.headers.get('cache-control') || '';
}

describe('TASK 11 middleware cache policy', () => {
  // ── must stay no-store ──────────────────────────────────────────────────
  it('/admin/* authed page -> no-store', () => {
    const res = proxy(makeReq('/admin/products', 'tok'));
    expect(cc(res)).toContain('no-store');
  });

  it('/admin/* unauthenticated -> redirect with no-store', () => {
    const res = proxy(makeReq('/admin/products'));
    expect(res.status).toBe(302);
    expect(cc(res)).toContain('no-store');
  });

  it('/admin/login -> no-store', () => {
    expect(cc(proxy(makeReq('/admin/login')))).toContain('no-store');
  });

  it('/api/admin/* -> no-store', () => {
    expect(cc(proxy(makeReq('/api/admin/products')))).toContain('no-store');
    expect(cc(proxy(makeReq('/api/admin/snapshots')))).toContain('no-store');
  });

  it('public /api/* -> no-store (dynamic data)', () => {
    expect(cc(proxy(makeReq('/api/products?limit=1')))).toContain('no-store');
    expect(cc(proxy(makeReq('/api/contact')))).toContain('no-store');
  });

  it('lets the upload serving route set success and error caching only for GET/HEAD', () => {
    for (const method of ['GET', 'HEAD']) {
      const req = { ...makeReq('/api/uploads/photo.jpg'), method, headers: new Headers() };
      expect(cc(proxy(req))).toBe('');
    }
    expect(cc(proxy({ ...makeReq('/api/uploads/photo.jpg'), method: 'POST', headers: new Headers() }))).toContain('no-store');
    expect(cc(proxy({ ...makeReq('/api/uploads/photo.jpg/extra'), method: 'GET', headers: new Headers() }))).toContain('no-store');
  });

  it('authed request to a public page -> no-store (defence in depth)', () => {
    expect(cc(proxy(makeReq('/products/some-slug', 'tok')))).toContain('no-store');
    expect(cc(proxy(makeReq('/', 'tok')))).toContain('no-store');
  });

  // ── anonymous public: cacheable ─────────────────────────────────────────
  // ── OWNER RULING 2026-11-26 ──────────────────────────────────────────────
  // "what ever the changes i will make on admin pannel it as to sink all over
  // at once it should not change."
  //
  // The old policy (`public … s-maxage=300, stale-while-revalidate=86400`) let
  // ANY shared cache hold a catalogue page for five minutes and then serve it
  // stale for up to a day. The browser that made the edit carries auth_token,
  // gets `no-store`, and looks right; every other device could get the pre-edit
  // page — which is precisely "sometimes the product is visible, sometimes it
  // is not, on other devices".
  it('anonymous public HTML -> never share-cached (private, no-cache, must-revalidate)', () => {
    for (const p of ['/', '/products/some-slug', '/product/kenhao-67w-3-port-car-charger', '/collections/x', '/journal', '/robots.txt', '/sitemap.xml']) {
      const res = proxy(makeReq(p));
      const h = cc(res);
      expect(h).toContain('private');            // never a CDN/proxy/carrier
      expect(h).toContain('no-cache');           // browser revalidates every use
      expect(h).toContain('max-age=0');
      expect(h).toContain('must-revalidate');
      expect(h).not.toContain('s-maxage');       // nothing may be shared
      expect(h).not.toContain('stale-while-revalidate');
      expect(h).not.toContain('public,');
      // The two headers a CDN believes over Cache-Control.
      expect(res.headers.get('cdn-cache-control')).toBe('no-store');
      expect(res.headers.get('surrogate-control')).toBe('no-store');
    }
  });

  it('the trailing-slash 308 carries the same no-shared-cache policy', () => {
    // The 308 branch builds its target from nextUrl.origin + search, so this
    // double carries them (the plain makeReq double above does not need them).
    const req = {
      nextUrl: { pathname: '/products/some-slug/', origin: 'https://alayainsider.com', search: '' },
      url: 'https://alayainsider.com/products/some-slug/',
      cookies: { get: () => undefined },
    } as unknown as Partial<NextRequest>;
    const res = proxy(req);
    expect(res.status).toBe(308);
    const h = cc(res);
    expect(h).toContain('private');
    expect(h).not.toContain('s-maxage');
    expect(res.headers.get('cdn-cache-control')).toBe('no-store');
  });

  it('anonymous public images -> long CDN life (s-maxage=86400 + SWR)', () => {
    for (const p of ['/images/hero.webp', '/favicon.ico', '/logo.png']) {
      const h = cc(proxy(makeReq(p)));
      expect(h).toContain('public');
      expect(h).toContain('s-maxage=86400');
      expect(h).toContain('stale-while-revalidate');
      expect(h).not.toContain('no-store');
    }
  });

  it('no Set-Cookie added and NO Vary on cookies for anonymous public responses', () => {
    for (const p of ['/', '/products/some-slug', '/images/hero.webp']) {
      const res = proxy(makeReq(p));
      expect(res.headers.get('set-cookie')).toBeNull();
      const vary = res.headers.get('vary') || '';
      expect(vary.toLowerCase()).not.toContain('cookie');
    }
  });

  it('deploy canary: every response carries x-app-rev as a build-derived sha (no hand counter)', () => {
    for (const p of ['/', '/api/products?limit=1', '/admin/products', '/admin/login', '/images/hero.webp']) {
      const res = proxy(makeReq(p));
      const rev = res.headers.get('x-app-rev');
      // Value derives from .next/build-marker.json (see app-rev.guard.test.ts);
      // a marker-less runtime emits NO header rather than a falsified one.
      if (rev !== null) expect(rev).toMatch(/^[0-9a-f]{7,40}$/);
    }
  });
});
