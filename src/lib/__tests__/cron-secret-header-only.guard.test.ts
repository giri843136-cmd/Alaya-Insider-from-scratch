import fs from 'node:fs';
import path from 'node:path';

describe('cron secrets are header-only', () => {
  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
  it.each([
    'src/app/api/cron/amazon-prices/route.ts',
    'src/app/api/cron/geolite2/route.ts',
  ])('%s never accepts a query-string secret', (file) => {
    const source = read(file);
    expect(source).toContain("req.headers.get('x-cron-secret')");
    expect(source).toContain('headerSecret.trim() === secret');
    expect(source).not.toContain("searchParams.get('secret')");
  });
});

describe('production Content Security Policy hardening', () => {
  it('removes unsafe-eval from production and blocks object embeds', () => {
    const source = read('next.config.mjs');
    expect(source).toContain("process.env.NODE_ENV === 'development'");
    expect(source).toContain("object-src 'none'");
    expect(source).toContain("manifest-src 'self'");
    expect(source).toContain(": \"script-src 'self' 'unsafe-inline'");
  });
});
