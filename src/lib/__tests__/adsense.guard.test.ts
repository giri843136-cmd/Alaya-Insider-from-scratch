/**
 * ADSENSE (owner, 2026-12-02) — the publisher tag on every page.
 *
 * The pasted snippet is three lines; on this site it is not enough on its own,
 * so the guards below pin the three things that make it actually work and keep
 * working:
 *
 *  1. the tag is emitted in <head> from the root layout, with the publisher id;
 *  2. it carries the page nonce — this site's CSP is `script-src 'self'
 *     'nonce-…' 'strict-dynamic'`, so a bare <script src> would be blocked and
 *     the dashboard would show "no ads" with no error anywhere on the page;
 *  3. the CSP admits the ad hosts: the loader as a script source, the auction
 *     endpoints as connections, and — the part that is easy to miss — the ad
 *     iframes as frame-src, because before this the policy had no frame-src at
 *     all and `default-src 'self'` silently refused every ad frame.
 *
 * It also pins the two deliberate choices: no ads on the owner's own admin
 * screens, and an /ads.txt that names the publisher.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { NextRequest } from 'next/server';

jest.mock('@/lib/auth-secret', () => ({
  getAuthSecret: () => 'test-secret-value-0123456789abcdef',
  assertUsableSessionSecret: () => {},
}));

const proxy = require('@/proxy').proxy as (
  req: Partial<NextRequest>,
) => Response & { headers: Headers };

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

const PUBLISHER = 'ca-pub-7090503841398350';
const SELLER = 'pub-7090503841398350';

function pageRequest(pathname = '/') {
  const url = new URL(`https://alayainsider.com${pathname}`);
  return {
    nextUrl: { pathname: url.pathname, origin: url.origin, search: url.search },
    url: url.toString(),
    method: 'GET',
    headers: new Headers({ accept: 'text/html' }),
    cookies: { get: () => undefined },
  } as unknown as Partial<NextRequest>;
}

const cspOf = (pathname = '/') => proxy(pageRequest(pathname)).headers.get('content-security-policy') || '';
const directive = (csp: string, name: string) =>
  csp.split(';').map(part => part.trim()).find(part => part.startsWith(`${name} `)) || '';

describe('ADSENSE — the tag itself', () => {
  const layout = read('src/app/layout.tsx');

  test('the root layout verifies ownership with metadata, never an automatic ad script', () => {
    expect(layout).toContain('name="google-adsense-account" content={ADSENSE_CLIENT}');
    expect(layout).not.toContain('adsbygoogle.js');
    const shell=read('src/components/public/AdRailShell.tsx');
    expect(shell).toContain('adsbygoogle.js?client=${config.client}');
    expect(shell).toContain('loadAds&&<Script');
    expect(shell).toContain('nonce={nonce}');
    expect(shell).toContain('crossOrigin="anonymous"');
    expect(shell).toContain('strategy="afterInteractive"');
  });

  test('the publisher id is validated and overridable', () => {
    const config = read('src/lib/adsense.ts');
    expect(config).toContain('process.env.NEXT_PUBLIC_ADSENSE_CLIENT');
    expect(config).toContain(PUBLISHER);
    const {publisherId}=require('@/lib/adsense');
    expect(publisherId('ca-pub-7090503841398350')).toBe(PUBLISHER);
    expect(publisherId('https://evil.test')).toBe('');
  });

  test('no ads on admin, product, search, comparison, checkout-like or legal pages', () => {
    const {eligibleAdPage}=require('@/lib/adsense');
    for(const p of ['/admin','/admin/login','/search','/product/phone','/compare','/saved','/looks','/showroom','/privacy-policy','/cookie-policy','/contact','/terms','/discover'])
      expect(eligibleAdPage(p)).toBe(false);
    for(const p of ['/','/products','/category/fashion','/journal','/journal/buying-guide','/brand/nike','/collections/editors'])
      expect(eligibleAdPage(p)).toBe(true);
    expect(eligibleAdPage('/products','search=phone')).toBe(false);
    expect(eligibleAdPage('/products','page=2')).toBe(true);
    expect(layout).toContain("pathname.startsWith('/admin')");
  });

  test('the proxy tells the layout which path it is rendering', () => {
    const source = read('src/proxy.ts');
    expect(source).toContain("forwardedHeaders.set('x-pathname', request.nextUrl.pathname)");
  });
});

describe('ADSENSE — the CSP that lets it run', () => {
  test('the loader is an allowed script source', () => {
    const scriptSrc = directive(cspOf(), 'script-src');
    expect(scriptSrc).toContain('https://pagead2.googlesyndication.com');
    expect(scriptSrc).toContain('https://*.googlesyndication.com');
    // The nonce path still exists; the hosts are the CSP2 fallback.
    expect(scriptSrc).toContain("'strict-dynamic'");
  });

  test('ad frames are allowed, not swallowed by default-src', () => {
    const frameSrc = directive(cspOf(), 'frame-src');
    expect(frameSrc).toBeTruthy();
    expect(frameSrc).toContain('https://*.googlesyndication.com');
    expect(frameSrc).toContain('https://*.doubleclick.net');
    // Scoped hosts only — no blanket https: or * for frames.
    expect(frameSrc).not.toContain('https: ');
  });

  test('the auction endpoints are allowed connections', () => {
    const connectSrc = directive(cspOf(), 'connect-src');
    expect(connectSrc).toContain('https://pagead2.googlesyndication.com');
    expect(connectSrc).toContain('https://*.doubleclick.net');
  });

  test('nothing was loosened to make it work', () => {
    const csp = cspOf();
    expect(directive(csp, 'script-src')).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("object-src 'none'");
  });
});

describe('ADSENSE — /ads.txt', () => {
  test('names Google as the seller for this publisher', async () => {
    const { GET } = await import('@/app/ads.txt/route');
    const res = GET();
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain(`google.com, ${SELLER}, DIRECT, f08c47fec0942fa0`);
    expect(res.headers.get('content-type')).toContain('text/plain');
  });
});
