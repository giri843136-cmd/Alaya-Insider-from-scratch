/**
 * THE NIGHTLY BACKUP MUST NOT UPLOAD A FILE BIGGER THAN THE BUCKET ACCEPTS.
 *
 * Live evidence, 2026-12-12T17:16:22Z:
 *
 *   lastRun: { ok: false,
 *     reason: "snapshot upload failed: … 413 Payload too large …
 *              The object exceeded the maximum allowed size" }
 *
 * The catalogue snapshot is a JSON dump of 57,636 products. It was PUT to
 * Supabase Storage as ONE object, against a hard per-object limit, so the upload
 * was refused every night and the run aborted BEFORE writing the manifest — the
 * database parts uploaded and then belonged to nothing.
 *
 * Why this is the most serious test in the suite: the last backup that finished
 * is 2026-12-11T16:05. The verifier only accepts an archive younger than 30
 * hours. There is no verified restorable off-host copy of the catalogue right
 * now, and every night it stays broken is another night a disk failure is total.
 *
 * The parts machinery already in this file splits the DATABASE copy correctly.
 * The guard asserts the SNAPSHOT goes through the same split rather than one
 * PUT, so the failure cannot silently return when the catalogue grows again.
 */
import fs from 'fs';
import path from 'path';

const SRC = path.join(process.cwd(), 'src/lib/offsite-backup.ts');
const src = () => fs.readFileSync(SRC, 'utf8');

describe('the off-site snapshot is uploaded in parts, not as one object', () => {
  it('splits the snapshot by PART_BYTES', () => {
    const seedBlock = src().slice(src().indexOf('const seedPath = persistentSeedPath'));
    expect(seedBlock).toMatch(/Math\.ceil\(seedGzBytes \/ PART_BYTES\)/);
  });

  it('uploads each part separately and checks every response', () => {
    const seedBlock = src().slice(src().indexOf('const seedPath = persistentSeedPath'));
    expect(seedBlock).toMatch(/seedParts\.push/);
    expect(seedBlock).toMatch(/!seedResponse\.ok/);
  });

  it('records where the snapshot went, so a restore can find it', () => {
    expect(src()).toMatch(/seed_parts:/);
  });

  it('never PUTs the whole seed buffer in a single request again', () => {
    // The bug in one line: `seed` as the request body. Parts must be subarrays.
    const seedBlock = src().slice(src().indexOf('const seedPath = persistentSeedPath'));
    expect(seedBlock).not.toMatch(/\n\s+seed as unknown as BodyInit/);
    expect(seedBlock).toMatch(/chunk as unknown as BodyInit/);
  });

  it('compresses the snapshot from disk and labels it as gzip', () => {
    // No restore path reads the off-host snapshot automatically; the .gz name
    // tells a person following docs/OFFSITE-BACKUP.md to gunzip it.
    const seedBlock = src().slice(src().indexOf('const seedPath = persistentSeedPath'));
    expect(seedBlock).toMatch(/gzipFile\(seedSource, seedGz\)/);
    expect(seedBlock).toMatch(/catalogue-seed\.json\.gz`/);
    expect(seedBlock).not.toMatch(/readFileSync\(seedPath\)/);
  });
});
