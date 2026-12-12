/**
 * PART 10 — a database outage used to answer the two public read APIs with
 * **500 and an empty body**: nothing for the search box or the catalogue's
 * "load more" to show, and nothing to display. Measured against a running build
 * pointed at a non-database file.
 */
import { serviceUnavailable, SERVICE_UNAVAILABLE_MESSAGE } from '@/lib/api-failure';

const getBody = async (res: Response) => JSON.parse(await res.text());

describe('serviceUnavailable', () => {
  it('answers 503 with a retry hint, not 500', async () => {
    const res = serviceUnavailable({ products: [] });
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('keeps the shape the client already parses, plus a sentence to show', async () => {
    const body = await getBody(serviceUnavailable({ products: [], fuzzy: false }));
    expect(body.products).toEqual([]);
    expect(body.fuzzy).toBe(false);
    expect(body.error).toBe(SERVICE_UNAVAILABLE_MESSAGE);
  });

  it('says nothing technical', () => {
    expect(SERVICE_UNAVAILABLE_MESSAGE).not.toMatch(/SQL|sqlite|database|stack|code/i);
  });
});

describe('the public read APIs are guarded', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('/api/products and /api/search return the shaped failure', () => {
    const products = read('src/app/api/products/route.ts');
    const search = read('src/app/api/search/route.ts');
    expect(products).toContain('serviceUnavailable(');
    expect(search).toContain('serviceUnavailable(');
    for (const src of [products, search]) {
      expect(src).toContain("from '@/lib/api-failure'");
      expect(src).toContain('catch (error)');
    }
  });
});
