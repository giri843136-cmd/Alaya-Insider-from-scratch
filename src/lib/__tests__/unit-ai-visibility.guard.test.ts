/**
 * AI VISIBILITY SURFACE — structured data, llms.txt, content signals
 * (owner brief, 2026-11-24: "structured meaning 0/14 … llms.txt not served …
 * content signals 0/3").
 *
 * What this suite pins, in the order the brief lists them:
 *
 *   1. NOTHING INVENTED. `sameAs` is built from site_settings; the three
 *      profile URLs that used to be hardcoded in the layout are gone, because
 *      no such account is declared in the panel and a profile link for an
 *      account that does not exist is a false claim about the business.
 *
 *   2. NOTHING UNESCAPED. A description containing `</script>` must not be able
 *      to leave the <script> element — `safeJsonLd` escapes `<`, `>` and `&`.
 *
 *   3. A PAGE SAYS WHAT IT IS. Home has a WebPage, a category a CollectionPage
 *      with its ItemList, About an AboutPage, Contact a ContactPage — each with
 *      its breadcrumb in the same graph.
 *
 *   4. AGENT INDEX. /llms.txt answers text/plain with the llmstxt.org shape
 *      (H1, blockquote summary, `## Section` of `- [title](url)` links).
 *
 *   5. CONTENT SIGNALS. robots.txt declares search/ai-input/ai-train, and the
 *      crawl rules that were already passing are unchanged.
 */
import fs from 'fs';
import path from 'path';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => ({
    prepare: () => ({ all: () => [], get: () => ({ n: 0 }) }),
  }),
}));

import { safeJsonLd, jsonLdGraph, organizationNode, webSiteNode } from '../structured-data';
import { GET as robotsGet } from '../../app/robots.txt/route';
import { GET as llmsGet } from '../../app/llms.txt/route';

const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('structured data — escaping', () => {
  test('a description can never close the script element', () => {
    const out = safeJsonLd({ description: '</script><img src=x onerror=alert(1)>', amp: 'a & b' });
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
    expect(out).not.toContain('&');
    // still parseable, and still the same string for the consumer
    expect(JSON.parse(out).description).toContain('</script>');
    expect(JSON.parse(out).amp).toBe('a & b');
  });

  test('a graph is one object with @context and @graph', () => {
    const g = jsonLdGraph([{ '@type': 'A' }, null, { '@type': 'B' }]);
    expect(g['@context']).toBe('https://schema.org');
    expect(g['@graph'].map((n: any) => n['@type'])).toEqual(['A', 'B']);
  });
});

describe('structured data — nothing invented', () => {
  test('no profile link is emitted when the settings are empty', () => {
    const identity = {
      name: 'Alaya Insider',
      url: 'https://alayainsider.com',
      email: '',
      description: 'x',
      sameAs: [] as string[],
    };
    const org = organizationNode(identity);
    expect(org.sameAs).toBeUndefined();
    expect(org.email).toBeUndefined();
    expect(org.contactPoint).toBeUndefined();
    expect(webSiteNode(identity)['@type']).toBe('WebSite');
  });

  test('the layout no longer hardcodes social profiles', () => {
    const layout = read('src/app/layout.tsx');
    expect(layout).not.toMatch(/instagram\.com\/alayainsider/);
    expect(layout).not.toMatch(/pinterest\.com\/alayainsider/);
    expect(layout).not.toMatch(/twitter\.com\/alayainsider/);
    // and the graph is built from the settings reader
    expect(layout).toMatch(/getSiteIdentity\(\)/);
    expect(layout).toMatch(/safeJsonLd\(/);
  });

  test('the contact email is the one the panel edits', () => {
    const lib = read('src/lib/structured-data.ts');
    expect(lib).toMatch(/site_settings/);
    expect(lib).toMatch(/contact_email/);
  });
});

describe('structured data — every page type declares itself', () => {
  test('home: WebPage + breadcrumb', () => {
    expect(read('src/app/(public)/page.tsx')).toMatch(/webPageNode\(siteIdentity/);
  });

  test('category: CollectionPage with the ItemList the page renders', () => {
    const page = read('src/app/(public)/category/[...slug]/page.tsx');
    expect(page).toMatch(/collectionPageNode\(siteIdentity/);
    expect(page).toMatch(/breadcrumbNode\(categoryPath/);
    expect(page).toMatch(/products: enrichedProducts\.map/);
  });

  test('about: AboutPage · contact: ContactPage', () => {
    expect(read('src/app/(public)/about/page.tsx')).toMatch(/type: 'AboutPage'/);
    expect(read('src/app/(public)/contact/page.tsx')).toMatch(/type: 'ContactPage'/);
  });

  test('contact is a server page again, so it can carry metadata and JSON-LD', () => {
    const page = read('src/app/(public)/contact/page.tsx');
    expect(page.startsWith("'use client'")).toBe(false);
    expect(page).toMatch(/export const metadata/);
    // the form itself stays a client component
    expect(read('src/components/public/ContactForm.tsx').startsWith("'use client'")).toBe(true);
  });
});

describe('agent surfaces', () => {
  test('robots.txt keeps its crawl rules and declares the content signals', async () => {
    const res = robotsGet();
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    // the rules that were already passing are still here
    expect(body).toContain('User-Agent: *');
    expect(body).toContain('Allow: /');
    expect(body).toContain('Disallow: /admin/');
    expect(body).toContain('Disallow: /api/');
    expect(body).toContain('Sitemap: https://alayainsider.com/sitemap.xml');
    // the three signals, three separate answers
    expect(body).toMatch(/Content-Signal:.*search=yes/);
    expect(body).toMatch(/Content-Signal:.*ai-input=yes/);
    expect(body).toMatch(/Content-Signal:.*ai-train=no/);
  });

  test('llms.txt answers text/plain in the llmstxt.org shape', async () => {
    const res = llmsGet();
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(body).toMatch(/^# Alaya Insider/);
    expect(body).toMatch(/^> /m);
    expect(body).toContain('## Departments');
    // links are markdown links with a title, not bare URLs
    expect(body).toMatch(/^- \[[^\]]+\]\(https:\/\/alayainsider\.com\/[^)]*\)/m);
    // no private surface leaks into the agent index
    expect(body).not.toContain('/admin');
    expect(body).not.toContain('/api/');
    expect(body).not.toContain('/login');
  });

  test('the static llms.txt that competed with the route is gone', () => {
    expect(fs.existsSync(path.join(process.cwd(), 'public/llms.txt'))).toBe(false);
  });
});
