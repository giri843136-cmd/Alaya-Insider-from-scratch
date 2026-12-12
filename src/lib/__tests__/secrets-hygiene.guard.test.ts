/**
 * Secrets-hygiene guard (SECURITY incident, 2026-09-20).
 *
 * The incident this closes: alaya-deploy.tar.gz — tracked on main since
 * 815e048 (2026-08-24) — carried a real .env (AUTH_SECRET, ADMIN_SEED_PASSWORD)
 * and was anonymously fetchable via raw.githubusercontent.com. .gitignore
 * blocked .env itself but not archives CONTAINING one, which is how this
 * survived. The guard enforces the class that actually failed:
 *   1. no tracked .env (only .env.example), key material, or id_rsa files;
 *   2. no tracked .tar.gz/.tgz/.zip outside public/uploads (deploy artifacts
 *      do not belong in git);
 *   3. no tracked archive of any kind may contain an .env member (this is the
 *      exact evasion that leaked — scan members, not filenames alone).
 *      Note: the tracked .zip source snapshot was verified secret-free
 *      (member-by-member audit) but is removed anyway — same class.
 */
import { execSync } from 'child_process';
import path from 'path';

const PROJECT = path.resolve(__dirname, '../..');

const tracked = (): string[] =>
  execSync('git ls-files -z', { cwd: PROJECT, maxBuffer: 32 * 1024 * 1024 })
    .toString()
    .split('\0')
    .filter(Boolean)
    .map(p => p.replace(/\\/g, '/'));

describe('secrets-hygiene guard', () => {
  test('no tracked .env / key material / id_rsa files (.env.example allowed)', () => {
    const offenders = tracked().filter(
      p =>
        /(^|\/)\.env$/.test(p) ||
        /\.(pem|key|p12|pfx)$/.test(p) ||
        /id_rsa|id_ed25519/.test(p),
    );
    expect(offenders).toEqual([]);
  });

  test('no tracked tar/zip archives outside public/uploads (deploy artifacts stay out of git)', () => {
    const offenders = tracked().filter(
      p => /\.(tar\.gz|tgz|zip)$/.test(p) && !p.startsWith('public/uploads/'),
    );
    expect(offenders).toEqual([]);
  });

  test('no tracked archive contains an .env member (the evasion that leaked)', () => {
    const archives = tracked().filter(p => /\.(tar\.gz|tgz|zip)$/.test(p));
    const offenders: string[] = [];
    for (const a of archives) {
      const abs = path.join(PROJECT, a);
      const listing = /\.zip$/.test(a)
        ? execSync(`unzip -Z1 "${abs}"`, { maxBuffer: 64 * 1024 * 1024 }).toString()
        : execSync(`tar -tzf "${abs}"`, { maxBuffer: 64 * 1024 * 1024 }).toString();
      const members = listing.split('\n').map(m => m.trim());
      if (members.some(m => /(^|\/)\.env$/.test(m))) offenders.push(a);
    }
    expect(offenders).toEqual([]);
  });
});
