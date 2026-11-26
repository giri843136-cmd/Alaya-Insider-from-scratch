/**
 * PART 17 — observability. The brief: extend what is there, no new service, one
 * structured line, never a customer's data, no excessive logging.
 *
 * Measured before this helper: 65 free-form `console.*` sentences and nothing
 * preventing a future caller from logging an address or a token.
 */
import { logEvent, redactValue } from '@/lib/log';

describe('logEvent', () => {
  const lines: string[] = [];
  const capture = (method: 'info' | 'warn' | 'error') => (line: string) => { lines.push(line); void method; };
  let spies: jest.SpyInstance[] = [];

  beforeEach(() => {
    lines.length = 0;
    spies = [
      jest.spyOn(console, 'info').mockImplementation(capture('info')),
      jest.spyOn(console, 'warn').mockImplementation(capture('warn')),
      jest.spyOn(console, 'error').mockImplementation(capture('error')),
    ];
  });
  afterEach(() => spies.forEach((s) => s.mockRestore()));

  it('writes exactly one parseable JSON line per event', () => {
    logEvent('error', 'api.search.failed', { route: 'api.search' });
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.event).toBe('api.search.failed');
    expect(parsed.level).toBe('error');
    expect(parsed.route).toBe('api.search');
    expect(typeof parsed.ts).toBe('string');
    expect(new Date(parsed.ts).toString()).not.toBe('Invalid Date');
  });

  it('routes the level to the matching console method', () => {
    const info = jest.spyOn(console, 'info');
    logEvent('info', 'page.viewed');
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('never writes a customer address, token or cookie, even if asked to', () => {
    logEvent('warn', 'form.rejected', {
      email: 'reader@example.com',
      password: 'hunter2',
      token: 'eyJhbGciOi',
      cookie: 'auth_token=abc',
      ip: '203.0.113.9',
      message: 'Please keep your name under 120 characters',
    });
    const line = lines[0];
    expect(line).not.toContain('reader@example.com');
    expect(line).not.toContain('hunter2');
    expect(line).not.toContain('eyJhbGciOi');
    expect(line).not.toContain('auth_token=abc');
    expect(line).not.toContain('203.0.113.9');
    // The copy the operator needs survives.
    expect(JSON.parse(line).message).toContain('120 characters');
    expect(JSON.parse(line).email).toBe('[redacted]');
  });

  it('truncates long strings so a log line cannot carry a payload', () => {
    logEvent('error', 'api.failed', { error: new Error('x'.repeat(5000)) });
    expect(lines[0].length).toBeLessThan(1200);
  });

  it('does not walk an object graph forever', () => {
    const deep: any = { a: { b: { c: { d: { e: 'too far' } } } } };
    expect(JSON.stringify(redactValue(deep))).toContain('[object]');
  });
});

describe('the failure paths use it', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('the two public APIs log a named event, not a sentence', () => {
    const products = read('src/app/api/products/route.ts');
    const search = read('src/app/api/search/route.ts');
    expect(products).toContain("logEvent('error', 'api.products.failed'");
    expect(search).toContain("logEvent('error', 'api.search.failed'");
  });
});
