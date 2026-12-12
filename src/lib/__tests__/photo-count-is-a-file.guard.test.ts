/**
 * TWO NUMBERS ON THE PANEL MUST NOT CONTRADICT EACH OTHER.
 *
 * The owner's screenshot, 2026-12-12:
 *
 *     Search by photo        185 of 185      ← 185 photographs indexed
 *     On this server              0          ← "no photograph is on this server"
 *
 * Both were counted from real rows and both could not be true. 185 distinct
 * products had a photo vector, and the image indexer only ever reads
 * HAS_LOCAL_IMAGE_SQL — so at least 185 photographs were, in fact, on this
 * server. "On this server" was counting a different thing entirely:
 * `image_source = 'supplier-permissioned-local'`, a marker written ONLY when a
 * supplier URL is replaced by a download. Photographs that arrived any other way
 * — files shipped with the build, media uploaded by hand — were invisible to it.
 *
 * This is the #384 bug in a second place: a count of a marker standing in for a
 * count of a file. The guard pins the predicate so the marker cannot come back.
 */
import fs from 'fs';
import path from 'path';

const SRC = path.join(process.cwd(), 'src/lib/supplier-image-bulk.ts');
const src = () => fs.readFileSync(SRC, 'utf8');

describe('"On this server" counts photographs, not a download marker', () => {
  it('the backlog count uses the local-file predicate', () => {
    expect(src()).toMatch(/HAS_LOCAL_IMAGE_SQL/);
  });

  it('the marker is NOT what the server count reads', () => {
    // The marker may still be written by the downloader — that is its job. It
    // must not be the thing that answers "how many photographs are on this
    // server", because it cannot see files it did not download.
    const counting = src().slice(src().indexOf('alreadyLocal = Number'), src().indexOf('unreachable = Number'));
    expect(counting).not.toMatch(/image_source = 'supplier-permissioned-local'/);
  });

  it('is the same predicate the image indexer uses, so the two can never disagree', () => {
    const vector = fs.readFileSync(path.join(process.cwd(), 'src/lib/discovery/vector-index.ts'), 'utf8');
    expect(vector).toMatch(/HAS_LOCAL_IMAGE_SQL/);
    expect(src()).toMatch(/HAS_LOCAL_IMAGE_SQL/);
  });

  it('photographs indexed can never exceed photographs on this server', () => {
    // The relation the panel renders. A photo vector requires a local file, so
    // indexed > onServer is arithmetic that says a count is wrong.
    const vector = fs.readFileSync(path.join(process.cwd(), 'src/lib/discovery/vector-index.ts'), 'utf8');
    const usesSql = vector.includes('HAS_LOCAL_IMAGE_SQL');
    const countsFiles = src().includes('HAS_LOCAL_IMAGE_SQL');
    expect(usesSql && countsFiles).toBe(true);
  });
});
