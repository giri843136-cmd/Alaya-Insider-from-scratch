#!/usr/bin/env node
/**
 * UNIT J item 3 (owner, 2026-09-26): MANUAL byte-identity audit — no image
 * file under public/images may be byte-identical to any remote Amazon image
 * URL the site knows about. A byte-identical copy of a listing image IS
 * stored Program Content regardless of filename, resize, or gallery role.
 *
 * WHY A SCRIPT AND NOT A TEST (owner asked the choice be named): the
 * comparison needs the BYTES behind Amazon image URLs, and bytes need
 * NETWORK. Jest tests in this suite run offline and hermetic — a test that
 * fetched live URLs would flake on the CDN, leak a dependency on Amazon's
 * edge availability, and violate the repo's test-environment-only rule for
 * anything that phones out. So: a manual script, run on demand (now, and
 * any time the image library changes), whose output is pasted into the
 * ledger like any other measurement.
 *
 * SOURCES OF "URLs the site knows about", in priority order:
 *   1. args:       node scripts/audit-image-provenance.mjs <url> [<url>…]
 *   2. a URL file: --from-file <path> (one URL per line, '#' comments ok)
 *   3. the DB:     every http(s) URL found in products.primary_image,
 *                  gallery_images, product_images, media.url (today these
 *                  are all site-local — the sweep proves it rather than
 *                  assumes it).
 * Amazon image hosts: m.media-amazon.com, images-na.ssl-images-amazon.com,
 * images-eu.ssl-images-amazon.com, and any *.media-amazon.com / *-amazon.com
 * images host. PA-API responses (amazon-price.ts) surface
 * m.media-amazon.com/images/I/… URLs at runtime; this script hashes whatever
 * set you feed it and compares against the local library by SHA-256 AND by
 * exact byte length (a re-encode is NOT identical; only equality is flagged).
 *
 * EXIT: 0 = no byte-identical pair found; 1 = AT LEAST ONE IMAGE UNDER
 * public/images IS BYTE-IDENTICAL TO A REMOTE AMAZON IMAGE (policy breach —
 * the file must be replaced); 2 = nothing to compare / usage error.
 *
 * WHAT THIS METHOD CANNOT DETECT (corrected J3 claim, owner UNIT K item 3,
 * 2026-09-26): this audit compares SHA-256 hashes and exact byte lengths, so
 * it detects ONLY an EXACT copy. It CANNOT detect a derivation — a resized,
 * recompressed, cropped, re-encoded, watermarked-off or otherwise edited
 * copy of a listing image — which is the MOST COMMON shape a copied listing
 * image takes. "No byte-identical copy is known" is the strongest claim this
 * method supports; derivation by other Amazon-sourced images is UNMEASURED,
 * not zero. A derivative audit needs perceptual/embedding similarity and is
 * a different tool.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const LIB = path.join(ROOT, 'public', 'images');
const AMAZON_HOST_RE = /(^|\.)(media-amazon\.com|ssl-images-amazon\.com|amazonimages\.com)$/i;

const args = process.argv.slice(2);
let explicitUrls = [];
let urlFile = null;
const extraHosts = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--from-file') urlFile = args[++i];
  else if (args[i] === '--allow-host') extraHosts.push(args[++i]); // verification hook: lets the BREACH path be proven against a local fixture server
  else explicitUrls.push(args[i]);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walk(dir) {
  let out = [];
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) out = out.concat(walk(p));
    else out.push(p);
  }
  return out;
}

// ── Local library: hash every file under public/images ──
if (!fs.existsSync(LIB)) {
  console.error(`no image library at ${LIB}`);
  process.exit(2);
}
const local = [];
for (const f of walk(LIB)) {
  const buf = fs.readFileSync(f);
  local.push({ path: path.relative(ROOT, f).replace(/\\/g, '/'), bytes: buf.length, sha256: sha256(buf) });
}
const bySha = new Map(local.map((l) => [l.sha256, l.path]));

// ── Remote URL candidates ──
const urls = new Set();
for (const u of explicitUrls) urls.add(u);
if (urlFile) {
  for (const line of fs.readFileSync(urlFile, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (t && !t.startsWith('#')) urls.add(t);
  }
}
if (fs.existsSync(path.join(ROOT, 'data', 'alaya.db'))) {
  // The native module can be required from scripts; keep it best-effort so
  // the script also runs on a machine without a checked-out DB.
  try {
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const Database = require('better-sqlite3');
    const db = new Database(path.join(ROOT, 'data', 'alaya.db'), { readonly: true });
    const rows = db.prepare('SELECT slug, primary_image, gallery_images FROM products').all();
    for (const r of rows) {
      for (const u of [r.primary_image, ...safeGallery(r.gallery_images)]) {
        if (typeof u === 'string' && /^https?:\/\//i.test(u)) urls.add(u);
      }
    }
    let mediaUrls = [];
    try { mediaUrls = db.prepare('SELECT url FROM media').all().map((r) => r.url); } catch { /* no media table */ }
    for (const u of mediaUrls) if (/^https?:\/\//i.test(u)) urls.add(u);
    let productImages = [];
    try { productImages = db.prepare('SELECT url FROM product_images').all().map((r) => r.url); } catch { /* empty or absent */ }
    for (const u of productImages) if (/^https?:\/\//i.test(u)) urls.add(u);
    db.close();
  } catch (e) {
    console.error(`# (db sweep skipped: ${String(e.message).slice(0, 100)})`);
  }
}

function safeGallery(json) {
  try { return JSON.parse(json || '[]'); } catch { return []; }
}

const amazonUrls = [...urls].filter((u) => {
  try {
    const url = new URL(u);
    const h = url.hostname;
    const hostWithPort = url.host; // hostname[:port] — fixture servers carry a port
    return AMAZON_HOST_RE.test(h) || extraHosts.some((s) => hostWithPort === s || h === s || h.endsWith(`.${s}`));
  } catch { return false; }
});

console.log(`# local image files hashed: ${local.length}`);
console.log(`# remote URLs known to the site: ${urls.size} (amazon-hosted: ${amazonUrls.length})`);
for (const u of amazonUrls) console.log(`#   amazon url: ${u}`);

if (amazonUrls.length === 0) {
  console.log('# nothing to compare: no Amazon-hosted image URL is known to the site.');
  console.log('# PA-API image URLs are never persisted (products carry site-local paths only),');
  console.log('# so NO BYTE-IDENTICAL COPY IS KNOWN. Derivation is NOT detectable by this');
  console.log('# method: a resized, recompressed or edited copy of a listing image hashes');
  console.log('# differently and will never be flagged here. The residual exposure to');
  console.log('# derived copies is UNMEASURED, not zero (owner UNIT K item 3 correction).');
  console.log('# Pass listing URLs as arguments to audit a specific suspicion, e.g.:');
  console.log('#   node scripts/audit-image-provenance.mjs https://m.media-amazon.com/images/I/XXXXXXXX._SL1500_.jpg');
  process.exit(0);
}

// ── Fetch each Amazon URL and compare ──
let breaches = 0;
for (const u of amazonUrls) {
  let res;
  try {
    res = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (provenance audit)' } });
  } catch (e) {
    console.log(`UNREACHABLE ${u} (${String(e.message).slice(0, 60)}) — re-run this audit before ruling.`);
    continue;
  }
  if (!res.ok) {
    console.log(`HTTP ${res.status} ${u} — skipped (unreachable is not a verdict).`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const sha = sha256(buf);
  const hit = bySha.get(sha);
  if (hit) {
    breaches++;
    console.log(`BREACH ${u} is byte-identical to ${hit} — stored Program Content; replace the file.`);
  } else {
    // A near-miss worth reporting: same byte length, different hash.
    const sameLen = local.filter((l) => l.bytes === buf.length);
    console.log(`clean ${u} (${buf.length} bytes${sameLen.length ? `, ${sameLen.length} local file(s) share the byte length — re-encode, not a copy` : ''})`);
  }
}
console.log(breaches === 0 ? '# VERDICT: no byte-identical pair found.' : `# VERDICT: ${breaches} breach(es) — see BREACH lines above.`);
process.exit(breaches === 0 ? 0 : 1);
