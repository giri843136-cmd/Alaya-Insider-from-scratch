import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth-secret', () => ({
  getAuthSecret: () => 'test-secret-value-0123456789abcdef',
  assertUsableSessionSecret: () => {},
}));

const middleware = require('@/middleware').middleware as (
  req: Partial<NextRequest>,
) => Response & { headers: Headers };

function request(method: string, headers: Record<string, string> = {}, cookie = 'test-session') {
  const origin = 'https://alayainsider.com';
  return {
    nextUrl: { pathname: '/api/contact', origin, search: '' },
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
    const response = middleware(request('POST', { origin: 'https://attacker.example' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('allows an exact same-origin POST', () => {
    expect(middleware(request('POST', { origin: 'https://alayainsider.com' })).status).toBe(200);
  });

  it('uses Fetch Metadata when Origin is absent', () => {
    expect(middleware(request('PATCH', { 'sec-fetch-site': 'same-origin' })).status).toBe(200);
    expect(middleware(request('PATCH', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it('fails closed when a cookie-authenticated write has neither Origin nor Fetch Metadata', () => {
    expect(middleware(request('DELETE')).status).toBe(403);
  });

  it('does not block safe navigation requests', () => {
    expect(middleware(request('GET', { origin: 'https://attacker.example' })).status).toBe(200);
  });

  it('does not exempt mixed cookie and Bearer requests from CSRF checks', () => {
    expect(middleware(request('POST', {
      authorization: 'Bearer explicit-api-token',
      origin: 'https://attacker.example',
    })).status).toBe(403);
  });

  it('keeps Bearer-only API clients independent of ambient-cookie CSRF checks', () => {
    expect(middleware(request('POST', { authorization: 'Bearer explicit-api-token' }, '')).status).toBe(200);
  });
});
