import fs from 'node:fs';
import path from 'node:path';

/**
 * GUARD — the probe must stay a question, never a weapon or a crawler.
 *
 * It exists to answer one thing on the production host ("may this machine fetch
 * a supplier photograph?"), because the sandbox the fix was written in cannot
 * reach the CDN at all and the 403 on record is from a different day and a
 * different host. Answering it must not cost anything if it is misused.
 */
const ROOT = path.resolve(__dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ROUTE = 'src/app/api/admin/image-fetch-probe/route.ts';

describe('image fetch probe', () => {
  const src = read(ROUTE);

  it('is admin-gated, like every other diagnostic', () => {
    expect(src).toMatch(/getAuthUser/);
    expect(src).toMatch(/status: 401/);
  });

  it('refuses to fetch a host we have no permission for', () => {
    // Without this the probe is an open SSRF: "fetch any URL as the server".
    expect(src).toMatch(/isSupplierImageUrl/);
    expect(src).toMatch(/status: 400/);
  });

  it('reads a few bytes, not the photograph', () => {
    // A 4 MB image must never land in memory just to learn the status code.
    expect(src).toMatch(/reader\.read\(\)/);
    expect(src).toMatch(/reader\.cancel\(\)/);
    expect(src).not.toMatch(/arrayBuffer\(\)/);
    expect(src).not.toMatch(/readFile/);
  });

  it('writes nothing and needs no database', () => {
    expect(src).not.toMatch(/INSERT|UPDATE|DELETE|\.run\(/);
    expect(src).not.toMatch(/ensureDbReady|getDb/);
  });

  it('tries both shapes, so a 403 names which one to fix', () => {
    // "Refused" alone is not actionable; "refused for the importer, accepted for
    // a browser" points straight at the header fix.
    expect(src).toMatch(/asImporter/);
    expect(src).toMatch(/asBrowser/);
    expect(src).toMatch(/referer/i);
  });

  it('always ends with a verdict a human can act on', () => {
    expect(src).toMatch(/verdict/);
    expect(src).toMatch(/ok,/);
    // Every branch must say something, not fall through to undefined.
    const branches = (src.match(/verdict\s*=/g) ?? []).length;
    expect(branches).toBeGreaterThanOrEqual(5);
  });
});
