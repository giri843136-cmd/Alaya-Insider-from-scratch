/**
 * GUARD — Supabase key generations are authenticated differently.
 *
 * Owner incident, 2026-11-27: after replacing the exposed key with a newly
 * generated Supabase secret key (the `sb_secret_…` format), backup
 * authentication must not treat it as a JWT. Supabase's new-format keys are API
 * keys, presented in the `apikey` header; the legacy `service_role` key is a JWT
 * and works both as `apikey` and as `Authorization: Bearer`.
 *
 * Sending an `sb_secret_…` value as a Bearer token hands the gateway something it
 * cannot parse — the upload is refused, and the owner sees a failed backup with
 * no useful reason. This guard pins both branches.
 */
import { supabaseAuthHeaders } from '@/lib/offsite-backup';

const JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abc123_-XYZ';

describe('supabaseAuthHeaders', () => {
  it('sends a new-format secret key as apikey ONLY — never as a Bearer token', () => {
    const key = 'sb_secret_9f2cQ7hK1pLx';
    const headers = supabaseAuthHeaders(key);

    expect(headers.apikey).toBe(key);
    expect(headers.Authorization).toBeUndefined();
    expect(JSON.stringify(headers)).not.toMatch(/Bearer/);
  });

  it('keeps the legacy service_role JWT working — apikey and Bearer together', () => {
    const headers = supabaseAuthHeaders(JWT);

    expect(headers.apikey).toBe(JWT);
    expect(headers.Authorization).toBe(`Bearer ${JWT}`);
  });

  it('trims stray whitespace instead of sending a broken header', () => {
    expect(supabaseAuthHeaders('  sb_secret_abc  ').apikey).toBe('sb_secret_abc');
    expect(supabaseAuthHeaders(` ${JWT}\n`).Authorization).toBe(`Bearer ${JWT}`);
  });

  it('never returns anything that could be logged as a separate field', () => {
    // Only the two header names Supabase expects — no stray diagnostic keys.
    for (const key of ['sb_secret_x', JWT]) {
      expect(Object.keys(supabaseAuthHeaders(key)).sort()).toEqual(
        key === JWT ? ['Authorization', 'apikey'] : ['apikey'],
      );
    }
  });

  it('a key that merely starts with eyJ but is not a three-part JWT is treated as opaque', () => {
    const headers = supabaseAuthHeaders('eyJnot-a-real-jwt');
    expect(headers.apikey).toBe('eyJnot-a-real-jwt');
    expect(headers.Authorization).toBeUndefined();
  });
});
