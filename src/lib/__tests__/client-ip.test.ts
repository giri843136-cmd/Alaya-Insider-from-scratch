/**
 * Hostinger Node.js visitor IP handling:
 * - X-Real-IP is the preferred Hostinger CDN-provided client address.
 * - A single X-Forwarded-For value remains a compatibility fallback.
 * - Never trust the left-most entry of a multi-hop chain.
 */
import { getClientIP, IP_UNTRUSTABLE } from '../rate-limit';

function reqWithHeaders(headers: Record<string, string>): Request {
  return new Request('https://alayainsider.com/api/auth/login', { method: 'POST', headers });
}

describe('getClientIP (Hostinger proxy-aware resolution)', () => {
  it('prefers X-Real-IP from Hostinger even when XFF contains an attacker-controlled prefix', () => {
    const req = reqWithHeaders({
      'x-real-ip': '198.51.100.7',
      'x-forwarded-for': '8.8.8.8, 1.2.3.4, 198.51.100.7',
    });
    expect(getClientIP(req)).toBe('198.51.100.7');
  });

  it('accepts a valid X-Real-IP even when no XFF header is present', () => {
    expect(getClientIP(reqWithHeaders({ 'x-real-ip': '203.0.113.42' }))).toBe('203.0.113.42');
  });

  it('rejects a malformed X-Real-IP rather than falling back to an attacker-controlled XFF', () => {
    expect(getClientIP(reqWithHeaders({
      'x-real-ip': 'not-an-ip',
      'x-forwarded-for': '203.0.113.42',
    }))).toBe(IP_UNTRUSTABLE);
  });

  it('rejects multi-element XFF if the Hostinger real-IP header is absent', () => {
    expect(getClientIP(reqWithHeaders({ 'x-forwarded-for': '8.8.8.8,1.2.3.4' }))).toBe(IP_UNTRUSTABLE);
    expect(getClientIP(reqWithHeaders({ 'x-forwarded-for': '8.8.8.8, 1.2.3.4,10.0.0.1' }))).toBe(IP_UNTRUSTABLE);
  });

  it('accepts a single XFF value as a compatibility fallback', () => {
    expect(getClientIP(reqWithHeaders({ 'x-forwarded-for': '198.51.100.7' }))).toBe('198.51.100.7');
  });

  it('accepts a valid IPv6 address from X-Real-IP', () => {
    expect(getClientIP(reqWithHeaders({ 'x-real-ip': '2001:db8::1' }))).toBe('2001:db8::1');
  });

  it('rejects malformed, missing and out-of-range addresses', () => {
    expect(getClientIP(reqWithHeaders({ 'x-real-ip': 'not-an-ip' }))).toBe(IP_UNTRUSTABLE);
    expect(getClientIP(reqWithHeaders({ 'x-real-ip': '999.1.1.1' }))).toBe(IP_UNTRUSTABLE);
    expect(getClientIP(reqWithHeaders({}))).toBe(IP_UNTRUSTABLE);
  });

  it('rejects malformed IPv6 strings instead of treating them as rate-limit identities', () => {
    for (const value of [':::::', '2001:db8:::1', '1:2:3:4:5:6:7:8:9', '[2001:db8::1]']) {
      expect(getClientIP(reqWithHeaders({ 'x-real-ip': value }))).toBe(IP_UNTRUSTABLE);
      expect(getClientIP(reqWithHeaders({ 'x-forwarded-for': value }))).toBe(IP_UNTRUSTABLE);
    }
  });
});
