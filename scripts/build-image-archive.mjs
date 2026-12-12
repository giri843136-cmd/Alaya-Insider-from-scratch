#!/usr/bin/env node
/**
 * BUILD THE IMAGE ARCHIVE FOR A WHOLE FEED — on the machine that can reach the
 * supplier.
 *
 * WHY THIS EXISTS. The importer downloads each product photograph ON THE
 * SERVER, and Tata CLiQ's CDN answers that server with HTTP 403. The permission
 * is real and the CSV is correct; the refusal is transport. The site already
 * knows how to take photographs a browser obtained — one zip with a
 * `manifest.csv` — but that path was built for 400 pictures and refuses more
 * than 64 MB or 5,000 files, because it is read inside one web request.
 *
 * The full catalogue is 56,769 products and 53,487 distinct photographs. So this
 * script writes the archive as MANY VOLUMES beside ONE manifest, and
 * `scripts/import-feed.mjs --images <dir>` stores them volume by volume.
 *
 *   node scripts/build-image-archive.mjs <feed.csv> --out <dir> [options]
 *
 * WHAT IT DOES
 *
 *   1. Reads the CSV and collects every distinct supplier image URL (the
 *      denominator is the file's own links, not a guess).
 *   2. Downloads each one, ONCE, with a plain, self-identifying request. No
 *      `Referer` and no spoofed `User-Agent`: getting past a hotlink filter by
 *      pretending to be a browser is circumventing a control, and a permission
 *      to use a photograph is not a permission to bypass the shop's delivery
 *      rules. If this machine is refused too, the script says so and stops.
 *   3. Validates the bytes are really an image (JPEG/PNG/WebP/AVIF/GIF magic),
 *      so an HTML error page can never become a product photograph.
 *   4. Writes `manifest.csv` (file → the exact `source_url` the feed carried)
 *      and `part-NNN.zip` volumes, and a `download-report.json` naming every
 *      failure.
 *
 * IT IS RESUMABLE, because 53,487 downloads is hours of work on a home
 * connection: files already on disk are skipped on the next run, and the
 * manifest is rewritten from what is present. Interrupt it as often as you like.
 *
 * CHECK FIRST, ALWAYS:
 *   node scripts/build-image-archive.mjs <feed.csv> --out <dir> --check
 * downloads 8 images, prints the host's answers, and exits. If those say 403,
 * the archive cannot be built from this machine and the script tells you so
 * instead of leaving you to discover it eight hours later.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

/* The build/read halves live in src/ so the importer and this script cannot
 * disagree about file names, volume limits or the manifest's columns. */
const src = async () =>
  import(path.join(ROOT, 'src/lib/supplier-image-archive-volumes.ts')).catch(() => null);

const UA = 'AlayaInsiderArchiveBuilder/1.0 (+https://alayainsider.com; contact ops@alayainsider.com)';

function usage() {
  console.log(`
Build the image archive for a feed, on the machine that can reach the supplier.

  node scripts/build-image-archive.mjs <feed.csv> --out <dir> [options]

  --out <dir>        where to write manifest.csv + part-NNN.zip (required)
  --check            download 8 images, print the answers, write nothing
  --limit N          stop after N images (a pilot)
  --concurrency N    parallel downloads (default 4; be a polite guest)
  --timeout N        seconds per download (default 20)
  --manifest-only    rebuild manifest.csv from what is already in --out
  --keep-failures    retry images that failed on an earlier run

The result is imported with the feed in ONE command:

  node scripts/import-feed.mjs <feed.csv> --images <dir> --yes
`);
}

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  if (at !== -1) {
    const v = process.argv[at + 1];
    if (v && !v.startsWith('--')) return v;
  }
  return fallback;
}

const has = (name) => process.argv.includes(`--${name}`);

/** Minimal RFC4180 reader: these feeds quote product names containing commas. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const IMAGE_CELLS = ['primary_image', 'thumbnail', 'gallery_images', 'image_url', 'gallery_image_1', 'gallery_image_2'];

/** Every distinct image URL in the file, with the product it belongs to. */
function collectImages(csvText) {
  const rows = parseCsv(csvText);
  if (!rows.length) throw new Error('the CSV is empty');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => header.indexOf(name);
  const skuAt = col('sku');
  const nameAt = col('name');
  const cellAt = IMAGE_CELLS.map((c) => col(c)).filter((i) => i !== -1);
  if (!cellAt.length) throw new Error(`the CSV has none of these image columns: ${IMAGE_CELLS.join(', ')}`);

  const seen = new Map();
  for (const r of rows.slice(1)) {
    for (const at of cellAt) {
      const cell = (r[at] || '').trim();
      if (!cell) continue;
      for (const piece of cell.split('|')) {
        const url = piece.trim();
        if (!/^https?:\/\//i.test(url)) continue;
        if (seen.has(url)) {
          seen.get(url).uses += 1;
          continue;
        }
        seen.set(url, {
          url,
          productId: skuAt === -1 ? '' : (r[skuAt] || '').trim(),
          productName: nameAt === -1 ? '' : (r[nameAt] || '').trim(),
          order: seen.size + 1,
          uses: 1,
        });
      }
    }
  }
  return [...seen.values()];
}

/** The bytes must be an image this site would serve — the same formats the uploader accepts. */
function sniffImage(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'gif';
  if (bytes.length >= 16 && bytes.toString('ascii', 4, 8) === 'ftyp' && /^(avif|avis)$/.test(bytes.toString('ascii', 8, 12))) return 'avif';
  return null;
}

/** A stable, collision-resistant name for one URL — the SAME key the importer uses. */
function fileKey(url) {
  const u = new URL(url);
  return `${u.hostname.replace(/[^a-z0-9]+/gi, '-')}-${crypto.createHash('sha256').update(`${u.pathname}${u.search}`).digest('hex').slice(0, 16)}`;
}

async function downloadOnce(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' },
    });
    if (!res.ok) {
      const hint =
        res.status === 403
          ? ' (the CDN wants a browser: this machine is being refused, so stop and read the note below)'
          : res.status === 404
            ? ' (the picture is gone from the supplier)'
            : '';
      return { ok: false, status: res.status, reason: `the image host answered HTTP ${res.status}${hint}` };
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    const ext = sniffImage(bytes);
    if (!ext) return { ok: false, status: res.status, reason: 'the response is not an image (an error page, not a photograph)' };
    if (bytes.length > 12 * 1024 * 1024) return { ok: false, status: res.status, reason: `the image is ${(bytes.length / 1048576).toFixed(1)} MB, larger than a product photo may be` };
    return { ok: true, bytes, ext };
  } catch (e) {
    const aborted = e?.name === 'AbortError';
    return { ok: false, status: 0, reason: aborted ? `the download took longer than ${Math.round(timeoutMs / 1000)} s` : `the download failed (${e?.code || e?.message || 'network error'})` };
  } finally {
    clearTimeout(timer);
  }
}

function readState(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { files: {}, failures: {} };
  }
}

function writeJson(file, value) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2));
  fs.renameSync(temp, file);
}

async function main() {
  const feed = process.argv[2];
  if (!feed || feed.startsWith('--')) {
    usage();
    process.exit(1);
  }
  if (!fs.existsSync(feed)) {
    console.error(`No such file: ${feed}`);
    process.exit(1);
  }
  const out = path.resolve(arg('out', ''));
  if (!arg('out')) {
    console.error('--out <dir> is required: the archive needs a folder of its own.');
    usage();
    process.exit(1);
  }
  const check = has('check');
  const limit = Number(arg('limit', '0')) || 0;
  const concurrency = Math.max(1, Number(arg('concurrency', '4')) || 4);
  const timeoutMs = Math.max(5, Number(arg('timeout', '20')) || 20) * 1000;
  const manifestOnly = has('manifest-only');
  const keepFailures = has('keep-failures');

  fs.mkdirSync(out, { recursive: true });
  const filesDir = path.join(out, 'files');
  const statePath = path.join(out, '.download-state.json');
  const reportPath = path.join(out, 'download-report.json');

  console.log(`\nFeed:  ${feed}`);
  console.log(`Out:   ${out}`);

  const images = collectImages(fs.readFileSync(feed, 'utf8'));
  console.log(`Distinct supplier images in this file: ${images.length}`);
  if (!images.length) {
    console.error('\nThis file carries no supplier image links, so there is nothing to archive.');
    process.exit(1);
  }
  const hosts = [...new Set(images.map((i) => new URL(i.url).hostname))];
  console.log(`Hosts: ${hosts.join(', ')}`);

  // ---- --check: one honest question before eight hours of downloading -------
  if (check) {
    const sample = images.slice(0, 8);
    console.log(`\nChecking ${sample.length} images (nothing is written)…\n`);
    let refused = 0;
    for (const image of sample) {
      const r = await downloadOnce(image.url, timeoutMs);
      if (r.ok) console.log(`  OK    ${r.ext.padEnd(4)} ${(r.bytes.length / 1024).toFixed(0).padStart(5)} KB  ${image.url.slice(0, 96)}`);
      else {
        if (r.status === 403) refused += 1;
        console.log(`  FAIL         ${r.reason}\n        ${image.url.slice(0, 96)}`);
      }
    }
    if (refused) {
      console.log(`
${refused} of ${sample.length} were refused with HTTP 403.

That means this machine is being treated like the server was, and building a
53,487-image archive here would spend hours producing nothing. The photographs
open in a browser because a browser is a browser; a script is not.

What to do instead — and it is the honest route, not a workaround:

  Open a few of these links in your browser. If they load, download them from
  the browser the way you already did for the 83-product archive, and build the
  manifest from what you saved:

    node scripts/build-image-archive.mjs ${path.basename(feed)} --out ${path.relative(process.cwd(), out) || out} --manifest-only

  For the whole catalogue that is 53,487 files, so this is only worth doing if
  you have a browser-based bulk download that you are comfortable with. Do not
  paste a cookie or a Referer into a script to get past the 403: a permission to
  display the photograph was never a permission to defeat the shop's delivery
  control.`);
    } else {
      console.log('\nNo refusals. Re-run without --check to build the archive.');
    }
    return;
  }

  const state = readState(statePath);
  const pending = manifestOnly
    ? []
    : images.filter((image) => {
        const name = state.files[image.url];
        if (name && fs.existsSync(path.join(filesDir, name))) return false;
        if (!keepFailures && state.failures[image.url]) return false;
        return true;
      });
  if (limit) pending.length = Math.min(pending.length, limit);

  const alreadyHave = images.length - pending.length;
  console.log(`Already downloaded: ${alreadyHave}${pending.length ? `, to fetch: ${pending.length}` : ''}`);

  if (pending.length) {
    fs.mkdirSync(filesDir, { recursive: true });
    let cursor = 0;
    let done = 0;
    let stored = 0;
    let refused = 0;
    let consecutive403 = 0;
    const started = Date.now();

    const worker = async () => {
      while (cursor < pending.length) {
        const image = pending[cursor++];
        const result = await downloadOnce(image.url, timeoutMs);
        done += 1;
        if (result.ok) {
          const name = `${fileKey(image.url)}.${result.ext}`;
          const target = path.join(filesDir, name);
          if (!fs.existsSync(target)) fs.writeFileSync(target, result.bytes);
          state.files[image.url] = name;
          delete state.failures[image.url];
          stored += 1;
          consecutive403 = 0;
        } else {
          state.failures[image.url] = result.reason;
          if (result.status === 403) {
            refused += 1;
            consecutive403 += 1;
          }
        }
        if (done % 25 === 0 || done === pending.length) {
          const rate = done / Math.max(1, (Date.now() - started) / 1000);
          const eta = rate > 0 ? Math.round((pending.length - done) / rate / 60) : 0;
          writeJson(statePath, state);
          process.stdout.write(
            `\r  ${done}/${pending.length}  stored ${stored}  failed ${done - stored}  ${rate.toFixed(1)}/s  ~${eta} min left   `,
          );
        }
        // A CDN that refuses this machine will refuse every one of the next
        // 53,000 requests. Stopping after 20 is the difference between a
        // five-second answer and an hour of noise.
        if (consecutive403 >= 20) {
          console.log('\n\nStopping: 20 refusals in a row (HTTP 403). This machine is being refused, so the');
          console.log('rest of the archive cannot be built here. Run with --check to see the host\'s answers,');
          console.log('and see the note there about the browser route.');
          cursor = pending.length;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
    writeJson(statePath, state);
    process.stdout.write('\n');
    if (refused) console.log(`  refused with 403: ${refused}`);
  }

  // ---- the manifest, from what is actually on disk ---------------------------
  const volumeLib = await src();
  if (!volumeLib) {
    console.error(
      'Could not load src/lib/supplier-image-archive-volumes.ts. Run this from the repository root\n' +
        '(it uses the same manifest writer and volume plan the importer reads).',
    );
    process.exit(1);
  }

  const entries = [];
  const report = { generatedAt: new Date().toISOString(), feed: path.basename(feed), found: images.length, stored: 0, failed: 0, missing: [] };
  for (const image of images) {
    const name = state.files[image.url];
    if (!name || !fs.existsSync(path.join(filesDir, name))) {
      report.failed += 1;
      if (report.missing.length < 200) report.missing.push({ sourceUrl: image.url, reason: state.failures[image.url] || 'not downloaded' });
      continue;
    }
    report.stored += 1;
    entries.push({
      zipName: name,
      sourceUrl: image.url,
      productId: image.productId || null,
      productName: image.productName || '',
      isPrimary: image.order === 1,
      order: image.order,
      bytes: fs.statSync(path.join(filesDir, name)).size,
    });
  }

  if (!entries.length) {
    console.error('\nNo images were downloaded, so there is no archive to write.');
    console.error('Run with --check to see why the image host is refusing this machine.');
    writeJson(reportPath, report);
    process.exit(1);
  }

  fs.writeFileSync(path.join(out, 'manifest.csv'), volumeLib.manifestCsv(entries));
  console.log(`\nManifest: ${entries.length} pictures bound to their source URLs`);

  // ---- volumes --------------------------------------------------------------
  for (const old of fs.readdirSync(out).filter((f) => /^part-\d+\.zip$/i.test(f))) fs.unlinkSync(path.join(out, old));
  const { volumes } = volumeLib.planArchiveVolumes(entries);
  let written = 0;
  volumes.forEach((volume, index) => {
    const name = `part-${String(index + 1).padStart(3, '0')}.zip`;
    const bytes = volumeLib.writeZip(
      volume.map((v) => ({ name: v.zipName, data: fs.readFileSync(path.join(filesDir, v.zipName)) })),
    );
    fs.writeFileSync(path.join(out, name), bytes);
    written += bytes.length;
    console.log(`  ${name}  ${volume.length} pictures  ${(bytes.length / 1048576).toFixed(1)} MB`);
  });

  report.volumes = volumes.length;
  report.bytes = written;
  writeJson(reportPath, report);

  console.log(`\nDone: ${volumes.length} volume(s), ${(written / 1048576).toFixed(1)} MB, ${entries.length} of ${images.length} pictures.`);
  if (report.failed) {
    console.log(`\n${report.failed} picture(s) could not be obtained — see ${path.basename(reportPath)}.`);
    console.log('Re-run the same command (that retries only what is missing), or import now: rows whose');
    console.log('picture is absent are refused honestly rather than shown with a borrowed photo.');
  }
  console.log(`
Import it, with the feed, in one command:

  node scripts/import-feed.mjs ${feed} --images ${out} --yes`);
}

main().catch((e) => {
  console.error('\nArchive build failed:', e?.message || e);
  process.exit(1);
});
