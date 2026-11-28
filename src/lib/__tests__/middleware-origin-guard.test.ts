import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth-secret', () => ({
  getAuthSecret: () => 'test-secret-value-0123456789abcdef',
  assertUsableSessionSecret: () => {},
}));

const proxy = require('@/proxy').proxy as (
  req: Partial<NextRequest>,
) => Response & { headers: Headers };

function request(
  method: string,
  headers: Record<string, string> = {},
  cookie = 'test-session',
  /** What the SERVER thinks it is — a bind address behind a proxy, in prod. */
  nextOrigin = 'https://alayainsider.com',
) {
  const origin = 'https://alayainsider.com';
  return {
    nextUrl: { pathname: '/api/contact', origin: nextOrigin, search: '' },
    url: origin + '/api/contact',
    method,
    headers: new Headers(headers),
    cookies: {
      get: (name: string) => (name === 'auth_token' && cookie ? { value: cookie } : undefined),
    },
  } as unknown as Partial<NextRequest>;
}

describe('cookie-authenticated mutation origin guard', () => {
  it('rejects a cross-origin POST when the browser attaches a session cookie', () => {
    const response = proxy(request('POST', { origin: 'https://attacker.example' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('allows an exact same-origin POST', () => {
    expect(proxy(request('POST', { origin: 'https://alayainsider.com' })).status).toBe(200);
  });

  it('uses Fetch Metadata when Origin is absent', () => {
    expect(proxy(request('PATCH', { 'sec-fetch-site': 'same-origin' })).status).toBe(200);
    expect(proxy(request('PATCH', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it('fails closed when a cookie-authenticated write has neither Origin nor Fetch Metadata', () => {
    expect(proxy(request('DELETE')).status).toBe(403);
  });

  it('does not block safe navigation requests', () => {
    expect(proxy(request('GET', { origin: 'https://attacker.example' })).status).toBe(200);
  });

  it('does not exempt mixed cookie and Bearer requests from CSRF checks', () => {
    expect(proxy(request('POST', {
      authorization: 'Bearer explicit-api-token',
      origin: 'https://attacker.example',
    })).status).toBe(403);
  });

  it('keeps Bearer-only API clients independent of ambient-cookie CSRF checks', () => {
    expect(proxy(request('POST', { authorization: 'Bearer explicit-api-token' }, '')).status).toBe(200);
  });

  // ── OWNER REPORT 2026-11-29: "Enable 2FA → Cross-origin request rejected" ──
  // Behind Hostinger's proxy the middleware's nextUrl.origin is the BIND
  // ADDRESS (0.0.0.0 / internal port), never the public origin. Comparing the
  // browser's Origin to it rejected every cookie-authenticated write. These
  // pin the real production shape, which the old suite never exercised.
  describe('behind a proxy (nextUrl.origin is the bind address)', () => {
    const BIND = 'http://0.0.0.0:3000';

    it('accepts the browser Origin that matches the Host header', () => {
      const response = proxy(
        request('POST', { origin: 'https://alayainsider.com', host: 'alayainsider.com' }, 'test-session', BIND),
      );
      expect(response.status).toBe(200);
    });

    it('accepts the configured site origin even when Host was rewritten', () => {
      const response = proxy(
        request('POST', { origin: 'https://alayainsider.com', host: '10.0.0.7:3000' }, 'test-session', BIND),
      );
      expect(response.status).toBe(200);
    });

    it('accepts the edge-reported public host', () => {
      const response = proxy(
        request(
          'POST',
          {
            origin: 'https://alayainsider.com',
            host: '10.0.0.7:3000',
            'x-forwarded-host': 'alayainsider.com',
            'x-forwarded-proto': 'https',
          },
          'test-session',
          BIND,
        ),
      );
      expect(response.status).toBe(200);
    });

    it('still rejects a foreign Origin — the attack this guard exists for', () => {
      const response = proxy(
        request('POST', { origin: 'https://attacker.example', host: 'alayainsider.com' }, 'test-session', BIND),
      );
      expect(response.status).toBe(403);
    });

    it('rejects a host that merely CONTAINS the site name', () => {
      for (const evil of ['https://alayainsider.com.evil.example', 'https://alayainsider.com@evil.example']) {
        expect(proxy(request('POST', { origin: evil, host: 'alayainsider.com' }, 'test-session', BIND)).status).toBe(403);
      }
    });

    it('rejects a subdomain of the site unless it is www', () => {
      expect(
        proxy(request('POST', { origin: 'https://admin.alayainsider.com', host: 'alayainsider.com' }, 'test-session', BIND)).status,
      ).toBe(403);
    });
  });
});
