import fs from 'node:fs';
import path from 'node:path';

/**
 * The CLI importer is the panel's import, driven from a terminal.
 *
 * The owner's question was "either i need to upload ready to publish file or
 * chunks for 150 times" — so this guards the promise that ONE command does the
 * work: it must exist, it must go through the app's own import rules rather than
 * reimplementing them, and it must not be able to write anything without an
 * explicit `--yes`.
 */
const ROOT = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(ROOT, 'scripts/import-feed.mjs');

function read(): string {
  return fs.readFileSync(SCRIPT, 'utf8');
}

describe('one-command feed import', () => {
  it('exists and is wired to an npm command', () => {
    expect(fs.existsSync(SCRIPT)).toBe(true);
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['import:feed']).toContain('import-feed.mjs');
  });

  it('uses the app\'s own import path, not a second importer', () => {
    const src = read();
    // The same functions the API route calls. A reimplementation here would
    // drift from the panel's rules — the exact class of bug this guards.
    expect(src).toMatch(/from '\.\.\/src\/lib\/product-import\.ts'/);
    expect(src).toMatch(/from '\.\.\/src\/lib\/import-apply\.ts'/);
    // The write loop itself moved into src/lib/feed-import.ts so the CLI and the
    // panel's link import run ONE copy of it. Asserting the loop's home (and that
    // no second copy is pasted back here) is stronger than asserting three
    // imports the script may only have needed while it owned the loop.
    expect(src).toMatch(/from '\.\.\/src\/lib\/feed-import\.ts'/);
    expect(src).toMatch(/importCsvInBatches/);
    expect(src).not.toMatch(/applyRowLoop\(/);
    // And the app's own boot path, so it opens the same database the site does.
    expect(src).toMatch(/ensureDbReady/);
  });

  it('writes nothing unless asked, and reports a plan first', () => {
    const src = read();
    expect(src).toMatch(/--dry-run/);
    // `confirmed` gates every write path.
    expect(src).toMatch(/const confirmed = has\('yes'\)/);
    expect(src).toMatch(/if \(!confirmed\)/);
  });

  it('is resumable, so a dropped connection does not restart the run', () => {
    const src = read();
    expect(src).toMatch(/readJournal/);
    expect(src).toMatch(/writeJournal/);
    // Resuming against a DIFFERENT file must not be possible: the journal is
    // keyed on the file's size, row count and mtime.
    expect(src).toMatch(/fingerprint/);
    expect(src).toMatch(/stat\.size/);
    expect(src).toMatch(/mtimeMs/);
  });

  it('never invents an actor: the audit row points at a real user', () => {
    // activity_logs.user_id is a foreign key to users. A made-up id inserts the
    // product and THEN fails the log, leaving a half-written row behind a
    // "FOREIGN KEY constraint failed" message. The actor is resolved up front.
    const src = read();
    expect(src).toMatch(/resolveActor/);
    expect(src).toMatch(/FROM users/);
  });

  it('reads --yes even when npm eats it (the silent no-op bug)', () => {
    // `npm run import:feed <file> --yes` does NOT pass --yes to the script: npm
    // claims it as its own flag and exports npm_config_yes instead. The
    // documented command therefore printed a plan and imported nothing, and the
    // owner would have believed 56,769 products were in the catalogue. The flag
    // reader must fall back to npm's translation.
    const src = read();
    expect(src).toMatch(/npm_config_/);
    expect(src).toMatch(/envFlag\(/);
    // and --no-images / --no-resume survive as npm_config_images=false
    expect(src).toMatch(/slice\(3\)/);
  });

  it('binds the resume journal to the target catalogue, not just the file', () => {
    // A journal left by a half-finished run against another database used to
    // "resume" past rows that were never written here, finishing with a
    // success message and a third of the catalogue missing.
    const src = read();
    expect(src).toMatch(/catalogueKey\(\)/);
    expect(src).toMatch(/resolveDbLocation/);
    const fp = src.match(/const fingerprint = `([^`]+)`/);
    expect(fp).toBeTruthy();
    expect(fp![1]).toMatch(/catalogueKey\(\)/);
  });

  it('batches under the image ceiling', () => {
    const src = read();
    const m = src.match(/const BATCH = (\d+)/);
    expect(m).toBeTruthy();
    expect(Number(m![1])).toBeLessThanOrEqual(400);
  });
});
