import fs from 'node:fs';
import path from 'node:path';
import { safeOutboundUrl } from '@/lib/outbound-url';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('affiliate redirect destination validation', () => {
  it.each([
    ['javascript:alert(1)', ''],
    ['data:text/html,hello', ''],
    ['vbscript:msgbox(1)', ''],
    ['file:///etc/passwd', ''],
    ['//evil.example/path', ''],
    ['https://trusted.example@evil.example/path', ''],
    ['https://user:password@trusted.example/path', ''],
    ['not a url', ''],
  ])('rejects unsafe destination %s', (input, expected) => {
    expect(safeOutboundUrl(input)).toBe(expected);
  });

  it.each([
    ['https://www.amazon.in/dp/B0ABCDEF12?tag=alaya-21', 'https://www.amazon.in/dp/B0ABCDEF12?tag=alaya-21'],
    ['http://shop.example/products?id=7', 'http://shop.example/products?id=7'],
  ])('preserves valid HTTP(S) affiliate destinations', (input, expected) => {
    expect(safeOutboundUrl(input)).toBe(expected);
  });

  it('validates affiliate destinations and metadata before inserting a link', () => {
    const source = read('src/app/api/affiliate-links/route.ts');
    expect(source).toContain("import { safeOutboundUrl } from '@/lib/outbound-url'");
    expect(source).toContain('const destinationUrl = safeOutboundUrl(body.destination_url)');
    expect(source).toContain('if (!destinationUrl || destinationUrl.length > 2048)');
    expect(source).toContain('!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)');
    expect(source).toContain('if (productId && !getDb().prepare');
    expect(source).toContain('if (body.is_active !== undefined && typeof body.is_active !== \'boolean\')');
    expect(source.indexOf('const destinationUrl = safeOutboundUrl')).toBeLessThan(
      source.indexOf('INSERT INTO affiliate_links'),
    );
  });

  it('rate-limits redirect writes across workers and stores only same-site referrer paths', () => {
    const source = read('src/app/go/[slug]/route.ts');
    expect(source).toContain("import { getClientIP, rateLimit } from '@/lib/rate-limit'");
    expect(source).toContain("rateLimit(`affiliate-redirect:${getClientIP(req)}`, 120, 60_000)");
    expect(source).toContain("status: 429");
    expect(source).toContain("Retry-After': '60'");
    expect(source).toContain('function safeReferrerPath(req: NextRequest)');
    expect(source).toContain('referrer.origin === req.nextUrl.origin');
    expect(source).toContain('referrer.pathname.slice(0, 500)');
    expect(source).not.toContain("req.headers.get('referer') || ''");
  });

  it('normalizes slugs and rejects repeated, leading or trailing hyphens', () => {
    const source = read('src/app/api/affiliate-links/route.ts');
    expect(source).toContain('body.slug.trim().toLowerCase()');
    expect(source).toContain("!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)");
    expect(source).toContain('slug.length < 2 || slug.length > 100');
  });

  it('rejects control characters in affiliate metadata and product identifiers', () => {
    const source = read('src/app/api/affiliate-links/route.ts');
    expect(source).toContain('character.charCodeAt(0)');
    expect(source).toContain('code <= 0x1f || code === 0x7f');
    expect(source).toContain('optionalText(body.product_id, 128)');
    expect(source).toContain('contain no control characters');
  });

  it('validates and persists the standalone destination type', () => {
    const source = read('src/app/api/affiliate-links/route.ts');
    expect(source).toContain("['global', 'india', 'us'].includes(destinationType)");
    expect(source).toContain('destination_type, marketplace, affiliate_network');
    expect(source).toContain('destinationUrl,');
    expect(source).toContain('destinationType,');
  });

  it('turns a duplicate slug into a safe conflict response', () => {
    const source = read('src/app/api/affiliate-links/route.ts');
    expect(source).toContain('That affiliate slug is already in use.');
    expect(source).toContain('detailLower.includes(\'unique constraint failed: affiliate_links.slug\')');
    expect(source).toContain('status: 409');
    expect(source).toContain("console.error('Affiliate link create failed:'");
  });

  it('revalidates product and custom affiliate destinations at the final redirect boundary', () => {
    const source = read('src/app/go/[slug]/route.ts');
    expect(source).toContain("import { safeOutboundUrl } from '@/lib/outbound-url'");
    expect(source).toContain('const redirectUrl = candidates.map(safeOutboundUrl).find(Boolean) || \'\'');
    expect(source).toContain('const safeDestination = safeOutboundUrl(link.destination_url)');
    expect(source).toContain('const dest = new URL(safeDestination)');
    expect(source).toContain('dest.searchParams.set(key, value.trim())');
    expect(source.indexOf('if (safeDestination)')).toBeLessThan(
      source.indexOf('INSERT INTO affiliate_clicks', source.indexOf('const safeDestination')),
    );
  });
});
