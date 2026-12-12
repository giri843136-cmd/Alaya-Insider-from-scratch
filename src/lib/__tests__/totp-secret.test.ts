import { encryptTotpSecret, readTotpSecret, isEncryptedTotpSecret } from '@/lib/totp-secret';

describe('TOTP secret encryption at rest', () => {
  const original = process.env.AUTH_SECRET;
  beforeEach(() => {
    process.env.AUTH_SECRET = 'test-totp-secret-value-long-enough-for-ci-only';
  });
  afterAll(() => {
    if (original === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = original;
  });

  it('encrypts a newly generated seed with an authenticated ciphertext envelope', () => {
    const seed = 'JBSWY3DPEHPK3PXP';
    const stored = encryptTotpSecret(seed);
    expect(stored).toMatch(/^alaya-totp:v1:/);
    expect(stored).not.toContain(seed);
    expect(isEncryptedTotpSecret(stored)).toBe(true);
    expect(readTotpSecret(stored)).toEqual({ secret: seed, legacyPlaintext: false });
  });

  it('reads legacy plaintext seeds so existing enrolled users keep logging in', () => {
    expect(readTotpSecret('JBSWY3DPEHPK3PXP')).toEqual({
      secret: 'JBSWY3DPEHPK3PXP',
      legacyPlaintext: true,
    });
    expect(isEncryptedTotpSecret('JBSWY3DPEHPK3PXP')).toBe(false);
  });

  it('refuses ciphertext when AUTH_SECRET has been rotated', () => {
    const stored = encryptTotpSecret('JBSWY3DPEHPK3PXP');
    process.env.AUTH_SECRET = 'different-totp-secret-value-long-enough-for-ci';
    expect(() => readTotpSecret(stored)).toThrow();
  });

  it('does not accept a truncated ciphertext envelope', () => {
    expect(() => readTotpSecret('alaya-totp:v1:AAAA')).toThrow(/malformed/i);
  });
});
