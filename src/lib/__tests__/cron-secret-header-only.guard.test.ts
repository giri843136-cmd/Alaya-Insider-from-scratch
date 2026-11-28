import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('cron secrets are header-only', () => {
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
  it('uses nonce scripts without unsafe-inline and allows unsafe-eval only in development', () => {
    const source = read('src/proxy.ts');
    const config = read('next.config.mjs');
    const policy = source.split('function contentSecurityPolicy')[1].split('return [')[0];
    expect(source).toContain("const isDev = process.env.NODE_ENV === 'development'");
    expect(source).toContain("...(isDev ? [\"'unsafe-eval'\"] : [])");
    expect(policy).not.toContain("'unsafe-inline'");
    expect(source).toContain("object-src 'none'");
    expect(source).toContain("manifest-src 'self'");
    expect(config).not.toContain('Content-Security-Policy');
  });
});
