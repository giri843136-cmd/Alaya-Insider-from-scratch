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

function pageRequest(pathname = '/', accept = 'text/html') {
  const url = new URL(`https://alayainsider.com${pathname}`);
  return {
    nextUrl: { pathname: url.pathname, origin: url.origin, search: url.search },
    url: url.toString(),
    method: 'GET',
    headers: new Headers({ accept }),
    cookies: { get: () => undefined },
  } as unknown as Partial<NextRequest>;
}

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('per-request nonce Content Security Policy', () => {
  it('generates a fresh nonce for each public HTML request and keeps the no-shared-cache policy', () => {
    const first = proxy(pageRequest('/'));
    const second = proxy(pageRequest('/'));

    const csp1 = first.headers.get('content-security-policy') || '';
    const csp2 = second.headers.get('content-security-policy') || '';
    const nonce1 = csp1.match(/'nonce-([^']+)'/)?.[1];
    const nonce2 = csp2.match(/'nonce-([^']+)'/)?.[1];

    expect(nonce1).toBeTruthy();
    expect(nonce2).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);
    expect(csp1).toContain("'strict-dynamic'");
    expect(csp1).toContain('https://www.googletagmanager.com');
    expect(csp1).toContain('https://*.amazon-adsystem.com');
    expect(csp1.split(';').find(part => part.trim().startsWith('script-src'))).not.toContain("'unsafe-inline'");
    expect(first.headers.get('cache-control')).toContain('private');
    expect(first.headers.get('cache-control')).toContain('must-revalidate');
    expect(first.headers.get('cdn-cache-control')).toBe('no-store');
    expect(first.headers.get('surrogate-control')).toBe('no-store');
  });

  it('does not attach a page-script nonce to API and machine-readable responses', () => {
    for (const pathname of ['/api/contact', '/sitemap.xml', '/manifest.webmanifest']) {
      const response = proxy(pageRequest(pathname));
      expect(response.headers.get('content-security-policy')).toBeNull();
    }
  });

  it('forwards the nonce and CSP on the request to Next.js rendering', () => {
    const source = read('src/proxy.ts');
    expect(source).toContain("forwardedHeaders.set('x-nonce', nonce)");
    expect(source).toContain("forwardedHeaders.set('Content-Security-Policy', csp)");
    expect(source).toContain('gateway(request, forwardedHeaders)');
    expect(source).toContain('NextResponse.next({ request: { headers: forwardedHeaders } })');
  });

  it('passes the nonce to every authored inline or external script component', () => {
    const layout = read('src/app/layout.tsx');
    const analytics = read('src/components/analytics/ConsentAnalytics.tsx');
    expect(layout).toContain("const nonce = (await headers()).get('x-nonce') || undefined");
    expect(layout).toContain('nonce={nonce}');
    expect(layout).toContain('<ConsentAnalytics gaId={GA_ID} nonce={nonce} />');
    expect(layout).toContain('<Script key={src} src={src} nonce={nonce}');
    expect(analytics.match(/nonce=\{nonce\}/g) || []).toHaveLength(2);
  });

  it('nonce-authorizes every page-level JSON-LD script surface', () => {
    const pages = [
      'src/app/(public)/about/page.tsx',
      'src/app/(public)/contact/page.tsx',
      'src/app/(public)/page.tsx',
      'src/app/(public)/journal/[slug]/page.tsx',
      'src/app/(public)/product/[slug]/page.tsx',
      'src/app/(public)/category/[...slug]/page.tsx',
    ];
    for (const file of pages) {
      const source = read(file);
      expect(source).toContain("from '@/lib/csp-nonce'");
      expect(source).toMatch(/<script[^>]*nonce=\{nonce\}/s);
    }
  });

  it('does not leave a static unsafe-inline script policy in next.config', () => {
    const config = read('next.config.mjs');
    expect(config).not.toContain('Content-Security-Policy');
    expect(config).not.toMatch(/script-src[^\n]*unsafe-inline/);
  });
});

describe('legacy navigation URLs from the Search Console 404 report', () => {
  it.each([
    ['/shop', '/products'],
    ['/shop/?utm_source=legacy', '/products?utm_source=legacy'],
    ['/wishlist', '/saved'],
    ['/wishlist/', '/saved'],
  ])('permanently redirects %s in one hop', (source, target) => {
    const response = proxy(pageRequest(source));
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://alayainsider.com' + target);
    expect(response.headers.get('cdn-cache-control')).toBe('no-store');
  });
  it('does not broaden redirects to unrelated missing URLs', () => {
    for (const pathname of ['/shop/missing', '/wishlist/missing', '/track-order', '/products/product-63-skillet']) {
      const response = proxy(pageRequest(pathname));
      expect(response.headers.get('location')).toBeNull();
    }
  });
});
