import { IP_UNTRUSTABLE, loginIpRateLimitKey } from '@/lib/rate-limit';

describe('login rate limit identity policy', () => {
  it('does not treat a missing or untrusted proxy IP as a shared per-IP quota', () => {
    expect(loginIpRateLimitKey(IP_UNTRUSTABLE)).toBeNull();
  });

  it('keeps the persistent per-IP quota for a trusted client address', () => {
    expect(loginIpRateLimitKey('203.0.113.42')).toBe('login:203.0.113.42');
  });

  it('does not persist arbitrary unknown identifiers when the proxy IP is untrusted', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const route = fs.readFileSync(path.join(process.cwd(), 'src/app/api/auth/login/route.ts'), 'utf8');
    expect(route).toMatch(/if \(user \|\| ip !== IP_UNTRUSTABLE\)\s*\{\s*recordFailure\(user \? accountKey : UNTRUSTABLE_BUCKET, ipKey\);/);
  });
});
