import fs from 'node:fs';
import path from 'node:path';

function source(file: string) {
  return fs.readFileSync(path.join(process.cwd(), file), 'utf8');
}

describe('account security regression guards', () => {
  it('never creates an account with a predictable fallback password', () => {
    const route = source('src/app/api/users/route.ts');
    expect(route).toContain("if (!password) missing.push('password')");
    expect(route).toContain('password.length < 12');
    expect(route).toContain("Buffer.byteLength(password, 'utf8') > 72");
    expect(route).toContain('hashPassword(password)');
    expect(route).not.toContain('changeme123');
  });

  it('requires a strong bootstrap password before creating the first admin', () => {
    const schema = source('src/lib/schema.ts');
    expect(schema).toContain('seedPassword.length < 12');
    expect(schema).toContain("Buffer.byteLength(seedPassword, 'utf8') > 72");
  });

  it('restricts the user directory to privileged administrators', () => {
    const route = source('src/app/api/users/route.ts');
    expect(route).toContain('if (!user || !user.permissions.all)');
  });

  it('requires the current password and throttles 2FA disable', () => {
    const route = source('src/app/api/auth/2fa/disable/route.ts');
    expect(route).toContain('verifyPassword(body.current_password, user.password_hash)');
    expect(route).toContain("rateLimit(`2fa-disable:${authUser.id}`, 5, 10 * 60_000)");
    expect(route).toContain("strftime('%Y-%m-%d %H:%M:%f', 'now')");
    expect(route).toContain("response.cookies.set('auth_token'");
  });

  it('stores administrator-uploaded images in the deployment-external directory', () => {
    const route = source('src/app/api/upload/route.ts');
    expect(route).toContain('ensureMediaStorage().dir');
    expect(route).toContain('Persistent image storage is unavailable');
    expect(route).toContain('detectSafeImageMime(buffer)');
  });
});
