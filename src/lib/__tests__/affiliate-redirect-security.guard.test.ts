import fs from 'node:fs';
import path from 'node:path';
import { safeOutboundUrl } from '@/lib/outbound-url';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('affiliate redirect security', () => {
  it('accepts ordinary absolute HTTP and HTTPS destinations', () => {
    expect(safeOutboundUrl('https://www.amazon.in/dp/B0D2R2MXXJ?tag=alaya-21'))
      .toBe('https://www.amazon.in/dp/B0D2R2MXXJ?tag=alaya-21');
    expect(safeOutboundUrl('http://retailer.example/item/123'))
      .toBe('http://retailer.example/item/123');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '//evil.example/redirect',
    '/relative/path',
    'https://trusted.example@evil.example/path',
    'https://user:password@retailer.example/path',
    String.raw`https://retailer.example\\.evil.example/path`,
    '',
    null,
    42,
  ])('rejects unsafe or non-absolute destinations: %s', (value) => {
    expect(safeOutboundUrl(value)).toBe('');
  });

  it('revalidates product and standalone affiliate destinations at the public redirect boundary', () => {
    const source = read('src/app/go/[slug]/route.ts');
    expect(source).toContain("import { safeOutboundUrl } from '@/lib/outbound-url'");
    expect(source).toContain('candidates.map(safeOutboundUrl).find(Boolean)');
    expect(source).toContain('const parsed = safeOutboundUrl(link.destination_url)');
    expect(source).toContain('if (parsed)');
    expect(source).toContain("rateLimit(`affiliate-redirect:${getClientIP(req)}`, 120, 60_000)");
    expect(source).toContain('return redirectResponse(url.toString())');
  });

  it('validates affiliate destination URLs and bounded metadata before database insertion', () => {
    const source = read('src/app/api/affiliate-links/route.ts');
    expect(source).toContain('safeOutboundUrl(rawDestination.value)');
    expect(source).toContain('const slug = slugResult.value.toLowerCase()');
    expect(source).toContain('DESTINATION_TYPES.has(rawDestinationType)');
    expect(source).toContain("SELECT id FROM products WHERE id = ? AND deleted_at IS NULL");
    expect(source).toContain("Destination URL must be a valid absolute HTTP or HTTPS URL without embedded credentials.");
    expect(source).toContain('Affiliate link could not be saved.');
  });
});
