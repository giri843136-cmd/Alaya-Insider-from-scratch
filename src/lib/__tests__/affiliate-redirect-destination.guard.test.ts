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
    expect(source).toContain('if (!/^[a-z0-9][a-z0-9-]{1,99}$/.test(slug))');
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
