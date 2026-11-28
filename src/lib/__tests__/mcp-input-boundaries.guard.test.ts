import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('MCP public tool cost and input boundaries', () => {
  it('declares maximum lengths for search tools and product slugs', () => {
    const source = read('src/lib/mcp-server.ts');
    expect(source).toContain("query: { type: 'string', maxLength: 100");
    expect(source).toContain("search: { type: 'string', maxLength: 100");
    expect(source).toContain("slug: { type: 'string', maxLength: 120");
  });

  it('normalizes both search strings before they can reach SQL or fuzzy ranking', () => {
    const source = read('src/lib/mcp-server.ts');
    expect(source).toContain("normalizeSearchInput(typeof args.query === 'string' ? args.query : '').query");
    expect(source).toContain("normalizeSearchInput(typeof args.search === 'string' ? args.search : '').query");
    expect(source).toContain('params.push(`%${search}%`, `%${search}%`)');
  });

  it('rejects malformed and oversized product slugs before the database lookup', () => {
    const source = read('src/lib/mcp-server.ts');
    expect(source).toContain('rawSlug.length > 120');
    expect(source).toContain('!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(rawSlug)');
    expect(source.indexOf('rawSlug.length > 120')).toBeLessThan(source.indexOf('.get(slug)'));
  });

  it('limits expensive find_products calls per IP and to one call per batch', () => {
    const source = read('src/app/api/mcp/route.ts');
    expect(source).toContain('const MCP_FIND_PRODUCTS_RATE = 20');
    expect(source).toContain('const MAX_EXPENSIVE_TOOL_CALLS_PER_REQUEST = 1');
    expect(source).toContain("rateLimit(`mcp-find-products:${getClientIP(req)}`, MCP_FIND_PRODUCTS_RATE, 60_000)");
    expect(source).toContain("entries.filter(isFindProductsCall).length");
    expect(source).toContain('if (expensiveCalls > MAX_EXPENSIVE_TOOL_CALLS_PER_REQUEST)');
    expect(source).toContain('status: 429');
    expect(source).toContain('Retry shortly.');
  });
});
