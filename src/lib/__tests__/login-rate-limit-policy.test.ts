import { IP_UNTRUSTABLE, loginIpRateLimitKey } from '@/lib/rate-limit';

describe('login rate limit identity policy', () => {
  it('does not treat a missing or untrusted proxy IP as a shared per-IP quota', () => {
    expect(loginIpRateLimitKey(IP_UNTRUSTABLE)).toBeNull();
  });

  it('keeps the persistent per-IP quota for a trusted client address', () => {
    expect(loginIpRateLimitKey('203.0.113.42')).toBe('login:203.0.113.42');
  });
});
