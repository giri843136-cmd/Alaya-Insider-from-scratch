/**
 * GUARD — the shared cron secret is compared in constant time, and a host with
 * no secret fails closed.
 *
 * Four routes used to compare `CRON_SECRET` with `===`. This pins the shared
 * implementation they now use, including the two ways a hand-rolled check
 * usually goes wrong: accepting an empty expected secret, and accepting a
 * query-string secret that ends up in access logs.
 */
import { presentedCronSecret, verifyCronSecret } from '@/lib/cron-auth';

const headers = (entries: Record<string, string>) => ({
  get: (name: string) => {
    const found = Object.entries(entries).find(([key]) => key.toLowerCase() === name.toLowerCase());
    return found ? found[1] : null;
  },
});

describe('cron secret verification', () => {
  const original = process.env.CRON_SECRET;

  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it('accepts the configured secret in either supported header', () => {
    process.env.CRON_SECRET = 'shhh-only-in-env';
    expect(verifyCronSecret(headers({ 'x-cron-secret': 'shhh-only-in-env' }))).toBe(true);
    expect(verifyCronSecret(headers({ 'x-api-key': 'shhh-only-in-env' }))).toBe(true);
  });

  it('accepts a secret that arrives with surrounding whitespace', () => {
    process.env.CRON_SECRET = ' spaced-secret ';
    expect(verifyCronSecret(headers({ 'x-cron-secret': '  spaced-secret  ' }))).toBe(true);
  });

  it('rejects a wrong secret, a prefix and a longer guess', () => {
    process.env.CRON_SECRET = 'correct-horse';
    expect(verifyCronSecret(headers({ 'x-cron-secret': 'wrong-horse' }))).toBe(false);
    expect(verifyCronSecret(headers({ 'x-cron-secret': 'correct' }))).toBe(false);
    expect(verifyCronSecret(headers({ 'x-cron-secret': 'correct-horse-and-cart' }))).toBe(false);
    expect(verifyCronSecret(headers({ 'x-cron-secret': '' }))).toBe(false);
    expect(verifyCronSecret(headers({}))).toBe(false);
  });

  it('never accepts a query-string secret', () => {
    process.env.CRON_SECRET = 'header-only';
    // The helper only reads headers: a URL carrying ?secret= cannot authorize.
    const queryOnly = headers({});
    expect(presentedCronSecret(queryOnly)).toBe('');
    expect(verifyCronSecret(queryOnly)).toBe(false);
  });

  it('fails closed when CRON_SECRET is unset or blank', () => {
    delete process.env.CRON_SECRET;
    expect(verifyCronSecret(headers({ 'x-cron-secret': '' }))).toBe(false);
    expect(verifyCronSecret(headers({ 'x-cron-secret': 'anything' }))).toBe(false);

    process.env.CRON_SECRET = '   ';
    expect(verifyCronSecret(headers({ 'x-cron-secret': '   ' }))).toBe(false);
  });

  it('does not throw on guesses of any length (digest compare, not raw bytes)', () => {
    process.env.CRON_SECRET = 'a'.repeat(64);
    for (const guess of ['', 'a', 'a'.repeat(63), 'a'.repeat(64), 'a'.repeat(4096), '😀']) {
      expect(() => verifyCronSecret(headers({ 'x-cron-secret': guess }))).not.toThrow();
    }
  });

  it('all four cron/debug routes delegate to the shared helper', () => {
    const fs = require('fs');
    const path = require('path');
    const routes = [
      'src/app/api/cron/snapshot/route.ts',
      'src/app/api/cron/amazon-prices/route.ts',
      'src/app/api/cron/geolite2/route.ts',
      'src/app/api/debug/peer-ip/route.ts',
    ];
    for (const route of routes) {
      const source = fs.readFileSync(path.join(process.cwd(), route), 'utf8');
      expect(`${route}: ${source.includes('verifyCronSecret(') || source.includes('isCronAuthorized(')}`).toBe(`${route}: true`);
      // No route may keep its own string comparison against the secret.
      expect(`${route}: ${/trim\(\)\s*===\s*(secret|expected)/.test(source)}`).toBe(`${route}: false`);
    }
  });
});
