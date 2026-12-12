#!/usr/bin/env node
/**
 * logical-audit.mjs — ask the site every question a careful owner would ask,
 * and print a verdict per question.
 *
 * WHY THIS EXISTS
 * ---------------
 * "Deep audit" kept meaning a different set of ad-hoc probes each time. This
 * script fixes the question list and makes the answer repeatable:
 *
 *   node scripts/logical-audit.mjs                        # production
 *   node scripts/logical-audit.mjs http://127.0.0.1:3400   # a local build
 *   node scripts/logical-audit.mjs --db /tmp/x.db ...      # pin the database
 *   node scripts/logical-audit.mjs --cookie /tmp/cj.txt    # add admin checks
 *
 * A question is answered by evidence: an HTTP status, a header, a byte in the
 * HTML, a row in the database. There is no "looks fine" verdict. SKIP is never
 * counted as a pass.
 *
 * EXIT: 0 when every question passes, 1 otherwise.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const Database = (() => {
  try {
    return require('better-sqlite3');
  } catch {
    return null;
  }
})();

/* ------------------------------------------------------------------ */
/*  arguments                                                          */
/* ------------------------------------------------------------------ */
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : '';
};
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
const BASE = (positional[0] || 'https://alayainsider.com').replace(/\/$/, '');
const DB_PATH = flag('db') || process.env.DATABASE_PATH || 'data/alaya.db';
const COOKIE_FILE = flag('cookie');
const IS_LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)/.test(BASE);
const TIMEOUT = 30_000;

/* ------------------------------------------------------------------ */
/*  harness                                                            */
/* ------------------------------------------------------------------ */
const results = [];
let currentGroup = '';

async function ask(id, question, fn, { group, slow } = {}) {
  if (group && group !== currentGroup) {
    currentGroup = group;
    console.log(`\n${group}`);
  }
  let outcome;
  try {
    outcome = await fn();
  } catch (err) {
    outcome = { ok: false, detail: `threw: ${err && err.message ? err.message : String(err)}` };
  }
  const ok = !!(outcome && outcome.ok);
  const skipped = !!(outcome && outcome.skip);
  const known = !!(outcome && outcome.known);
  results.push({ id, question, ok, skipped, known, detail: (outcome && outcome.detail) || '' });
  const mark = skipped ? 'SKIP' : known ? 'KNOW' : ok ? 'PASS' : 'FAIL';
  const line = `  ${mark.padEnd(4)} ${id.padEnd(4)} ${question}`;
  console.log(outcome && outcome.detail ? `${line}\n            ${outcome.detail}` : line);
  if (slow) await sleep(150);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cookie = COOKIE_FILE && fs.existsSync(COOKIE_FILE)
  ? fs
      .readFileSync(COOKIE_FILE, 'utf8')
      .split('\n')
      // curl writes HttpOnly cookies with a leading #HttpOnly_ on the domain.
      .map((l) => l.replace(/^#HttpOnly_/, ''))
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => l.split('\t'))
      .filter((c) => c.length >= 7)
      .map((c) => `${c[5]}=${c[6]}`)
      .join('; ')
  : '';

async function get(pathname, opts = {}) {
  const url = pathname.startsWith('http') ? pathname : BASE + pathname;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const res = await fetch(url, {
      redirect: opts.redirect || 'follow',
      headers: {
        ...(opts.cookie === false ? {} : cookie ? { cookie } : {}),
        'user-agent': 'AlayaLogicalAudit/1.0 (+https://alayainsider.com)',
        ...(opts.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, url: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

async function status(pathname, opts) {
  const r = await get(pathname, opts);
  return r;
}

const ok200 = (r) => r.status >= 200 && r.status < 300;
const stripHtml = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------------ */
/*  the database, when we have one                                     */
/* ------------------------------------------------------------------ */
let db = null;
if (Database && fs.existsSync(DB_PATH)) {
  db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
}

const q = (sql, ...params) => (db ? db.prepare(sql).all(...params) : null);
const q1 = (sql, ...params) => (db ? db.prepare(sql).get(...params) : null);

/* ================================================================== */
/*  A. the front door                                                  */
/* ================================================================== */
console.log(`\nLogical audit — ${BASE}`);
console.log(`database:  ${db ? DB_PATH : 'none (data questions skipped)'}`);
console.log(`admin:     ${cookie ? 'session supplied' : 'no cookie (admin checks expect 401)'}`);

const HOME = await get('/');

await ask('A1', 'the homepage answers 200 and renders real HTML', async () => {
  const bad = !ok200(HOME);
  return { ok: !bad && /<html/i.test(HOME.text) && HOME.text.length > 5000, detail: `${HOME.status}, ${HOME.text.length} bytes` };
}, { group: 'A. The front door' });

await ask('A2', 'the homepage has a title, a description and one <h1>', async () => {
  const title = /<title[^>]*>([^<]+)<\/title>/i.exec(HOME.text)?.[1] || '';
  const desc = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(HOME.text)?.[1] || '';
  const h1 = (HOME.text.match(/<h1[\s>]/gi) || []).length;
  return {
    ok: Boolean(title) && Boolean(desc) && h1 === 1,
    detail: `title="${title.slice(0, 60)}" description=${desc ? `${desc.length} chars` : 'MISSING'} h1=${h1}`,
  };
});

await ask('A3', 'no page in the shut list shows "undefined", "NaN" or "[object Object]"', async () => {
  const offenders = [];
  for (const p of ['/', '/products', '/categories', '/brands', '/search?q=lamp', '/about', '/journal', '/compare']) {
    const r = await get(p);
    const body = stripHtml(r.text);
    for (const token of ['undefined', 'NaN', '[object Object]']) {
      if (body.includes(token)) offenders.push(`${p} → ${token}`);
    }
  }
  return { ok: offenders.length === 0, detail: offenders.join('; ') || 'clean on 8 surfaces' };
}, { slow: true });

await ask('A4', 'trailing slashes do not 404 or 500', async () => {
  const out = [];
  for (const p of ['/products/', '/categories/', '/about/']) {
    const r = await get(p, { redirect: 'manual' });
    if (![200, 301, 308].includes(r.status)) out.push(`${p} ${r.status}`);
  }
  return { ok: out.length === 0, detail: out.join(', ') || '3/3 redirect or serve' };
}, { slow: true });

await ask('A5', 'an unknown path is a real 404 and tells crawlers not to index it', async () => {
  const r = await get('/this-path-does-not-exist-9f2a');
  const noindex = /name="robots"[^>]*content="[^"]*noindex/i.test(r.text) ||
    /x-robots-tag:\s*noindex/i.test(r.headers.get('x-robots-tag') || '');
  return { ok: r.status === 404 && noindex, detail: `status ${r.status}, noindex ${noindex ? 'yes' : 'NO'}` };
});

await ask('A6', 'every 404 on a public detail URL carries a readable page (no JavaScript needed)', async () => {
  // The rule (2026-12-01): if a public URL certainly names nothing, the proxy
  // answers it before Next renders — because notFound() from a page ships an
  // empty <body> in Next 16.4.6 (upstream #99793 / #100596 / #99287).
  const shapes = [
    '/this-path-does-not-exist-9f2a', // a top-level page slug
    '/product/definitely-not-a-product-8f21',
    '/brand/definitely-not-a-brand-8f21',
    '/journal/definitely-not-an-article-8f21',
    '/collections/definitely-not-a-collection-8f21',
    '/compare/definitely-not-a-comparison-8f21',
    '/category/definitely-not-a-category-8f21',
  ];
  const bad = [];
  let checked = 0;
  for (const path of shapes) {
    const r = await get(path);
    const bodyText = stripHtml((/<body[^>]*>([\s\S]*)<\/body>/i.exec(r.text) || [, ''])[1].replace(/<script[\s\S]*?<\/script>/gi, ''));
    checked += 1;
    if (r.status !== 404) bad.push(`${path} → ${r.status}`);
    else if (bodyText.length < 60) bad.push(`${path} → empty body (${bodyText.length} chars)`);
    else if (!/noindex/i.test(r.text)) bad.push(`${path} → no noindex`);
  }
  return {
    ok: bad.length === 0,
    detail: bad.length ? bad.slice(0, 4).join('; ') : `${checked}/${checked} shapes: 404, noindex, ${'>'}60 chars of server HTML`,
  };
}, { slow: true });

await ask('A7', 'an unknown product slug is 404, not 500', async () => {
  const r = await get('/product/no-such-product-9f2a');
  return { ok: r.status === 404 && stripHtml(r.text).length > 20, detail: `status ${r.status}` };
});

/* ================================================================== */
/*  B. product pages                                                   */
/* ================================================================== */
const liveProducts = q(
  `SELECT p.id, p.slug, p.name, p.category_id, p.subcategory_id, p.status
     FROM products p WHERE p.status = 'published' ORDER BY p.name`,
) || [];

const products = liveProducts.length
  ? liveProducts
  : await (async () => {
      const r = await get('/api/products?limit=60');
      try {
        const j = JSON.parse(r.text);
        const list = Array.isArray(j) ? j : j.products || j.data || [];
        return list.map((p) => ({ slug: p.slug, name: p.name }));
      } catch {
        return [];
      }
    })();

await ask('B1', 'every published product page answers 200', async () => {
  if (!products.length) return { skip: true, detail: 'no products to sample' };
  const bad = [];
  for (const p of products) {
    const r = await status(`/product/${p.slug}`);
    if (r.status !== 200) bad.push(`${p.slug} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${products.length - bad.length}/${products.length} 200${bad.length ? ` — ${bad.slice(0, 5).join(', ')}` : ''}` };
}, { slow: true });

await ask('B2', 'each product page names its own product (no cross-wired cache)', async () => {
  const sample = products.slice(0, 12);
  const bad = [];
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    const firstWord = String(p.name).split(' ')[0];
    if (!r.text.includes(firstWord)) bad.push(p.slug);
  }
  return { ok: bad.length === 0, detail: bad.length ? bad.join(', ') : `${sample.length}/${sample.length} match` };
}, { slow: true });

await ask('B3', 'each product page carries exactly one canonical, pointing at itself', async () => {
  const sample = products.slice(0, 8);
  const bad = [];
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    const canon = [...r.text.matchAll(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/gi)].map((m) => m[1]);
    const self = canon.length === 1 && canon[0].replace(/\/$/, '').endsWith(`/product/${p.slug}`);
    if (!self) bad.push(`${p.slug} → ${canon.length} canonical(s): ${canon[0] || 'none'}`);
  }
  return { ok: bad.length === 0, detail: bad.slice(0, 3).join('; ') || `${sample.length}/${sample.length} self-canonical` };
}, { slow: true });

await ask('B4', 'each product page has structured data that parses', async () => {
  const sample = products.slice(0, 6);
  const bad = [];
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    const blocks = [...r.text.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    if (!blocks.length) { bad.push(`${p.slug}: no JSON-LD`); continue; }
    let parsed = true;
    for (const b of blocks) {
      try { JSON.parse(b); } catch { parsed = false; }
    }
    if (!parsed) bad.push(`${p.slug}: invalid JSON`);
    else if (!/Product/.test(blocks.join(''))) bad.push(`${p.slug}: no Product node`);
  }
  return { ok: bad.length === 0, detail: bad.join('; ') || `${sample.length}/${sample.length} valid` };
}, { slow: true });

await ask('B5', 'no product page prints a raw id, a null or an empty label', async () => {
  const sample = products.slice(0, 8);
  const bad = [];
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    const body = stripHtml(r.text);
    if (/\bnull\b/.test(body)) bad.push(`${p.slug}: null`);
    if (/\bundefined\b/.test(body)) bad.push(`${p.slug}: undefined`);
    if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(body)) bad.push(`${p.slug}: uuid visible`);
  }
  return { ok: bad.length === 0, detail: bad.slice(0, 4).join('; ') || `${sample.length} pages clean` };
}, { slow: true });

await ask('B6', 'every image a product page asks for is served', async () => {
  // Next delivers pictures through /_next/image?url=…, so the "local" test has
  // to admit that path — the earlier version skipped every optimized image and
  // reported a vacuous 0/0.
  const sample = products.slice(0, 4);
  const bad = [];
  let checked = 0;
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    const srcs = [...r.text.matchAll(/<img[^>]+src="([^"]+)"/gi)]
      .map((m) => m[1].replace(/&amp;/g, '&'))
      .filter((s) => s.startsWith('/') && !s.startsWith('/_next/static'))
      .slice(0, 5);
    for (const s of srcs) {
      checked += 1;
      const img = await get(s, { headers: { accept: 'image/*' } });
      if (img.status !== 200) bad.push(`${s.slice(0, 60)} ${img.status}`);
    }
  }
  return { ok: checked > 0 && bad.length === 0, detail: `${checked - bad.length}/${checked} images 200${bad.length ? ` — ${bad.slice(0, 3).join(', ')}` : ''}` };
}, { slow: true });

/* ================================================================== */
/*  C. the department → category tree                                  */
/* ================================================================== */
await ask('C1', 'every department page answers 200', async () => {
  const depts = q(
    `SELECT name, slug FROM categories WHERE parent_id IS NULL AND slug <> '__parked-legacy__' ORDER BY name`,
  ) || [];
  if (!depts.length) return { skip: true, detail: 'no database' };
  const bad = [];
  for (const d of depts) {
    const r = await status(`/category/${d.slug}`);
    if (r.status !== 200) bad.push(`${d.slug} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${depts.length - bad.length}/${depts.length} 200${bad.length ? ` — ${bad.join(', ')}` : ''}` };
}, { slow: true });

await ask('C2', 'every nested category page answers 200 at its full path', async () => {
  const rows = q(`SELECT id, name, slug, parent_id FROM categories`) || [];
  if (!rows.length) return { skip: true, detail: 'no database' };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const pathOf = (row) => {
    const parts = [];
    let node = row;
    let guard = 0;
    while (node && guard < 6) {
      parts.unshift(node.slug);
      node = node.parent_id ? byId.get(node.parent_id) : null;
      guard += 1;
    }
    return parts;
  };
  const leaves = rows.filter((r) => r.parent_id && byId.get(r.parent_id)?.parent_id && byId.get(r.parent_id)?.slug !== '__parked-legacy__');
  const sample = leaves.slice(0, 25);
  const bad = [];
  for (const c of sample) {
    const r = await status(`/category/${pathOf(c).join('/')}`);
    if (r.status !== 200) bad.push(`${pathOf(c).join('/')} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${sample.length - bad.length}/${sample.length} 200${bad.length ? ` — ${bad.slice(0, 3).join(', ')}` : ''}` };
}, { slow: true });

await ask('C3', 'the parked anchor is not a public page and not in the nav', async () => {
  const r = await get('/category/__parked-legacy__');
  const home = HOME.text;
  return { ok: r.status === 404 && !home.includes('__parked-legacy__'), detail: `status ${r.status}` };
});

await ask('C4', 'no breadcrumb shows the parked anchor’s name', async () => {
  const sample = products.slice(0, 6);
  const bad = [];
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    if (/Legacy|Uncategor|__parked/i.test(stripHtml(r.text))) bad.push(p.slug);
  }
  return { ok: bad.length === 0, detail: bad.join(', ') || 'clean on 6 pages' };
}, { slow: true });

await ask('C5', 'every brand page answers 200 and names its brand', async () => {
  const brands = q(`SELECT name, slug FROM brands ORDER BY name LIMIT 20`) || [];
  if (!brands.length) return { skip: true, detail: 'no database' };
  const bad = [];
  for (const b of brands) {
    const r = await status(`/brand/${b.slug}`);
    if (r.status !== 200) bad.push(`${b.slug} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${brands.length - bad.length}/${brands.length} 200${bad.length ? ` — ${bad.slice(0, 3).join(', ')}` : ''}` };
}, { slow: true });

/* ================================================================== */
/*  D. search                                                          */
/* ================================================================== */
const firstLive = products[0];

await ask('D1', 'searching an exact product name finds that product', async () => {
  if (!firstLive) return { skip: true, detail: 'no products' };
  const r = await get(`/search?q=${encodeURIComponent(firstLive.name)}`);
  return { ok: ok200(r) && r.text.includes(String(firstLive.name).split(' ')[0]), detail: `status ${r.status}, term "${firstLive.name}"` };
});

await ask('D2', 'an empty query is a page, not an error', async () => {
  const r = await get('/search?q=');
  return { ok: ok200(r) && !/error/i.test(stripHtml(r.text).slice(0, 400)), detail: `status ${r.status}` };
});

await ask('D3', 'a query matched by nothing shows a helpful empty state', async () => {
  const r = await get('/search?q=zzzz-no-such-thing-9182');
  const body = stripHtml(r.text);
  return { ok: ok200(r) && /no results|nothing|didn.t match|couldn.t find/i.test(body), detail: `status ${r.status}` };
});

await ask('D4', 'a SQL-looking query is handled, not executed', async () => {
  const r = await get(`/search?q=${encodeURIComponent("'; DROP TABLE products; --")}`);
  const body = stripHtml(r.text);
  return { ok: ok200(r) && !/sql|syntax error|sqlite/i.test(body), detail: `status ${r.status}` };
});

await ask('D5', 'a script-looking query is escaped, never echoed as HTML', async () => {
  const r = await get(`/search?q=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
  return { ok: ok200(r) && !/<img src=x onerror/i.test(r.text), detail: `status ${r.status}` };
});

await ask('D6', 'search suggest returns JSON, and nothing for an empty term', async () => {
  const a = await get('/api/search/suggest?q=le');
  const b = await get('/api/search/suggest?q=');
  let parsed = false;
  try { JSON.parse(a.text); parsed = true; } catch {}
  return { ok: ok200(a) && parsed && ok200(b), detail: `q=le ${a.status}, q= (empty) ${b.status}` };
});

/* ================================================================== */
/*  E. listing and filters                                             */
/* ================================================================== */
await ask('E1', 'the catalogue lists products and paginates sanely', async () => {
  const r = await get('/products');
  const count = (r.text.match(/data-testid="product-card"/g) || []).length || (r.text.match(/href="\/product\//g) || []).length;
  return { ok: ok200(r) && count > 0, detail: `status ${r.status}, ${count} product links` };
});

await ask('E2', 'a page past the end clamps to the last page and still renders', async () => {
  const r = await get('/products?page=9999');
  return { ok: ok200(r) && !/error|exception/i.test(stripHtml(r.text).slice(0, 300)), detail: `status ${r.status}` };
});

await ask('E3', 'nonsense pagination and sort values fall back instead of failing', async () => {
  const bad = [];
  for (const p of ['/products?page=-5', '/products?page=abc', '/products?sort=DROP', '/products?page=0&sort=']) {
    const r = await status(p);
    if (r.status !== 200) bad.push(`${p} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: bad.join(', ') || '4/4 200' };
}, { slow: true });

await ask('E4', 'a brand filter narrows the list, an unknown one does not explode', async () => {
  const brand = q1(`SELECT slug FROM brands WHERE slug IS NOT NULL LIMIT 1`);
  const known = brand ? await get(`/products?brand=${brand.slug}`) : { status: 200, text: '' };
  const unknown = await get('/products?brand=zzz-no-brand');
  return { ok: ok200(known) && ok200(unknown), detail: `known ${known.status}, unknown ${unknown.status}` };
});

await ask('E5', 'a category filter and an unknown category both answer 200', async () => {
  const cat = q1(`SELECT slug FROM categories WHERE parent_id IS NOT NULL AND slug <> '__parked-legacy__' LIMIT 1`);
  const known = cat ? await get(`/products?category=${cat.slug}`) : { status: 200 };
  const unknown = await get('/products?category=zzz-no-category');
  return { ok: ok200(known) && ok200(unknown), detail: `known ${known.status}, unknown ${unknown.status}` };
});

await ask('E6', 'price and rating filters accept junk without a 500', async () => {
  const bad = [];
  for (const p of ['/products?min_price=abc', '/products?max_price=-1', '/products?min_rating=99', '/products?min_price=10&max_price=5']) {
    const r = await status(p);
    if (r.status !== 200) bad.push(`${p} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: bad.join(', ') || '4/4 200 (5 > 10 is an empty set, not a crash)' };
}, { slow: true });

/* ================================================================== */
/*  F. APIs                                                            */
/* ================================================================== */
await ask('F1', '/api/products returns JSON with a stable shape', async () => {
  const r = await get('/api/products?limit=3');
  let j = null;
  try { j = JSON.parse(r.text); } catch {}
  const list = Array.isArray(j) ? j : j && (j.products || j.data);
  return { ok: ok200(r) && Array.isArray(list), detail: `status ${r.status}, ${Array.isArray(list) ? `${list.length} rows` : 'shape?'}` };
});

await ask('F2', '/api/products clamps an enormous limit', async () => {
  const r = await get('/api/products?limit=100000');
  let j = null;
  try { j = JSON.parse(r.text); } catch {}
  const list = Array.isArray(j) ? j : j && (j.products || j.data);
  return { ok: ok200(r) && (!list || list.length <= 200), detail: `limit=100000 → ${Array.isArray(list) ? list.length : '?'} rows` };
});

await ask('F3', 'an unknown product id is a JSON 404, not an HTML error page', async () => {
  const r = await get('/api/products/does-not-exist-9f2a');
  const isJson = (r.headers.get('content-type') || '').includes('json');
  return { ok: r.status === 404 && isJson, detail: `status ${r.status}, ${isJson ? 'json' : 'not json'}` };
});

await ask('F4', 'a malformed product id is refused, not used in a query', async () => {
  const r = await get(`/api/products/${encodeURIComponent("' OR 1=1 --")}`);
  return { ok: r.status >= 400 && r.status < 500, detail: `status ${r.status}` };
});

await ask('F5', '/api/categories returns the tree without the parked anchor', async () => {
  const r = await get('/api/categories');
  let j = null;
  try { j = JSON.parse(r.text); } catch {}
  const text = r.text;
  return { ok: ok200(r) && Boolean(j) && !text.includes('__parked-legacy__'), detail: `status ${r.status}, ${j ? 'json' : 'shape?'}` };
});

await ask('F6', 'compare refuses nothing it should, and ignores what does not exist', async () => {
  const slugs = products.slice(0, 3).map((p) => p.slug);
  const good = await get(`/api/compare/products?slugs=${slugs.join(',')}`);
  const junk = await get('/api/compare/products?slugs=zzz-one,zzz-two');
  const empty = await get('/api/compare/products?slugs=');
  return {
    ok: ok200(good) && ok200(junk) && ok200(empty),
    detail: `3 products ${good.status}, 0 real ${junk.status}, none ${empty.status}`,
  };
});

await ask('F7', 'every admin API refuses an anonymous caller', async () => {
  const paths = [];
  const walk = (dir, prefix = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, `${prefix}/${entry.name}`);
      else if (/^route\.(ts|js|tsx)$/.test(entry.name)) paths.push(`${prefix}/route`.replace(/\[[^\]]+\]/g, 'test-id'));
    }
  };
  walk('src/app/api/admin');
  const leaked = [];
  for (const p of paths) {
    const r = await status(`/api/admin${p}`, { cookie: false });
    if (![401, 403, 404, 405].includes(r.status)) leaked.push(`${p} → ${r.status}`);
  }
  return { ok: leaked.length === 0, detail: leaked.length ? leaked.slice(0, 6).join(', ') : `${paths.length} admin routes closed` };
}, { slow: true });

await ask('F8', '/api/version reports the build, and production reports no warnings', async () => {
  const r = await get('/api/version');
  let j = null;
  try { j = JSON.parse(r.text); } catch {}
  const warnings = j && Array.isArray(j.warnings) ? j.warnings : null;
  // A local audit run has its own (usually noisier) environment — spare disk
  // warnings are not a website defect. Production must be silent.
  const clean = warnings && (IS_LOCAL || warnings.length === 0);
  return {
    ok: ok200(r) && Boolean(j && j.sha) && Boolean(clean),
    detail: `sha ${j ? String(j.sha).slice(0, 7) : '?'}, builtAt ${j ? j.builtAt : '?'}, warnings ${warnings ? warnings.length : 'missing'}${warnings && warnings.length ? ` — ${String(warnings[0]).slice(0, 70)}` : ''}`,
  };
});

await ask('F9', '/api/system-health does not hand secrets to the public', async () => {
  const r = await get('/api/system-health', { cookie: false });
  if (r.status === 401 || r.status === 403) return { ok: true, detail: `gated (${r.status})` };
  const leaked = /(creators_client_secret|client_secret"\s*:\s*"|AUTH_SECRET|password_hash)/i.test(r.text);
  return { ok: ok200(r) && !leaked, detail: `status ${r.status}, secrets ${leaked ? 'LEAKED' : 'absent'}` };
});

await ask('F10', 'a write to a read-only route is 405, not a 500', async () => {
  const r = await fetch(`${BASE}/api/products`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  return { ok: [405, 401, 403, 400].includes(r.status), detail: `POST /api/products → ${r.status}` };
});

await ask('F11', 'the contact form refuses an empty body politely', async () => {
  const r = await fetch(`${BASE}/api/contact`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  const text = await r.text();
  return { ok: r.status >= 400 && r.status < 500 && !/stack|sqlite|at Object/i.test(text), detail: `status ${r.status}` };
});

/* ================================================================== */
/*  G. the admin, when we are allowed in                               */
/* ================================================================== */
await ask('G1', 'the admin is closed to a visitor without a session', async () => {
  const r = await status('/admin/products', { cookie: false, redirect: 'manual' });
  return { ok: [302, 303, 307, 308, 401].includes(r.status), detail: `status ${r.status}` };
});

if (cookie) {
  for (const [id, p, label] of [
    ['G2', '/admin', 'dashboard'],
    ['G3', '/admin/products', 'products list'],
    ['G4', '/admin/categories', 'taxonomy'],
    ['G5', '/admin/import', 'import'],
    ['G6', '/admin/art', 'art studio'],
    ['G7', '/admin/collections', 'collections'],
    ['G8', '/admin/system-health', 'system health'],
  ]) {
    await ask(id, `the ${label} screen renders for an admin`, async () => {
      const r = await get(p);
      const body = stripHtml(r.text);
      return { ok: ok200(r) && !/undefined|NaN|\[object Object\]/.test(body), detail: `status ${r.status}` };
    }, { group: 'G. The admin', slow: true });
  }

  await ask('G9', 'the products list names the three levels, not the raw column', async () => {
    // The list is a client component: its table is not in the server HTML, so
    // the evidence is the module itself (and the API field it reads).
    const src = fs.readFileSync('src/app/admin/products/page.tsx', 'utf8');
    const header = src.includes('Department / Category');
    const noRawCategory = !/\{p\.category_name \|\| '—'\}/.test(src);
    return {
      ok: header && noRawCategory,
      detail: `header ${header ? 'Department / Category' : 'MISSING'}, raw category column ${noRawCategory ? 'gone' : 'STILL THERE'}`,
    };
  });

  await ask('G10', 'every admin screen answers 200 (23 screens)', async () => {
    const dirs = fs
      .readdirSync('src/app/admin', { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `/admin/${d.name}`)
      .filter((p) => !p.includes('['));
    const bad = [];
    for (const p of dirs) {
      const r = await status(p);
      if (r.status !== 200) bad.push(`${p} ${r.status}`);
    }
    return { ok: bad.length === 0, detail: `${dirs.length - bad.length}/${dirs.length} 200${bad.length ? ` — ${bad.join(', ')}` : ''}` };
  }, { slow: true });
} else {
  await ask('G2', 'admin screens were not exercised', async () => ({ skip: true, detail: 'pass --cookie <curl-cookie-jar> to include them' }));
}

/* ================================================================== */
/*  H. machine surfaces                                                */
/* ================================================================== */
await ask('H1', 'robots.txt allows the shop and points at the sitemap', async () => {
  const r = await get('/robots.txt');
  return { ok: ok200(r) && /sitemap:/i.test(r.text) && !/disallow:\s*\/\s*$/im.test(r.text), detail: `status ${r.status}, ${r.text.length} bytes` };
});

const sitemap = await get('/sitemap.xml');

await ask('H2', 'the sitemap is valid XML made of absolute URLs', async () => {
  const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const relative = locs.filter((l) => !/^https?:\/\//.test(l));
  return {
    ok: ok200(sitemap) && locs.length > 0 && relative.length === 0,
    detail: `status ${sitemap.status}, ${locs.length} URLs, ${relative.length} relative`,
  };
});

await ask('H3', 'every URL in the sitemap answers 200', async () => {
  const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (!locs.length) return { skip: true, detail: 'empty sitemap' };
  const sample = locs.length <= 60 ? locs : [...locs.slice(0, 40), ...locs.slice(-20)];
  const bad = [];
  for (const loc of sample) {
    const r = await status(loc);
    if (r.status !== 200) bad.push(`${loc.replace(BASE, '')} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${sample.length - bad.length}/${sample.length} 200${bad.length ? ` — ${bad.slice(0, 5).join(', ')}` : ''}` };
}, { slow: true });

await ask('H4', 'every lastmod is a real date', async () => {
  const bad = [...sitemap.text.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]).filter((d) => Number.isNaN(Date.parse(d)));
  return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 3).join(', ') : 'all parse' };
});

await ask('H5', 'llms.txt and the web manifest answer 200 with usable content', async () => {
  const a = await get('/llms.txt');
  const b = await get('/manifest.webmanifest');
  let manifest = null;
  try { manifest = JSON.parse(b.text); } catch {}
  return { ok: ok200(a) && a.text.length > 200 && ok200(b) && Boolean(manifest && manifest.name), detail: `llms.txt ${a.status} (${a.text.length} bytes), manifest ${b.status}` };
});

await ask('H6', 'responses carry the hardening headers', async () => {
  const h = HOME.headers;
  const nosniff = h.get('x-content-type-options');
  const frame = h.get('x-frame-options') || h.get('content-security-policy');
  const powered = h.get('x-powered-by');
  return {
    ok: nosniff === 'nosniff' && Boolean(frame) && !powered,
    detail: `nosniff=${nosniff}, frame/csp=${frame ? 'set' : 'MISSING'}, x-powered-by=${powered || 'absent'}`,
  };
});

await ask('H7', 'a 404 returns 404 to a crawler, not a soft 200', async () => {
  const r = await get('/product/definitely-not-a-product-8f21');
  return { ok: r.status === 404, detail: `status ${r.status}` };
});

/* ================================================================== */
/*  I. the data itself                                                 */
/* ================================================================== */
await ask('I1', 'product slugs are unique', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const dupes = q(`SELECT slug, COUNT(*) n FROM products GROUP BY slug HAVING n > 1`);
  return { ok: dupes.length === 0, detail: dupes.length ? dupes.map((d) => `${d.slug}×${d.n}`).join(', ') : 'no duplicates' };
});

await ask('I2', 'no published product points at a missing category', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const rows = q(
    `SELECT p.slug FROM products p
      WHERE p.status = 'published' AND p.category_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.id = p.category_id)`,
  );
  return { ok: rows.length === 0, detail: rows.length ? rows.map((r) => r.slug).join(', ') : 'every category_id resolves' };
});

await ask('I3', 'no category is an orphan (parent_id pointing nowhere)', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const rows = q(
    `SELECT c.slug FROM categories c
      WHERE c.parent_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories p WHERE p.id = c.parent_id)`,
  );
  return { ok: rows.length === 0, detail: rows.length ? rows.map((r) => r.slug).join(', ') : 'tree is whole' };
});

await ask('I4', 'no product is filed under the parked anchor', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const anchor = q1(`SELECT id, name FROM categories WHERE slug = '__parked-legacy__'`);
  if (!anchor) return { ok: true, detail: 'no parked anchor in this database' };
  const rows = q(`SELECT slug FROM products WHERE category_id = ?`, anchor.id);
  return { ok: rows.length === 0, detail: rows.length ? `${rows.length}: ${rows.slice(0, 4).map((r) => r.slug).join(', ')}` : 'none' };
});

await ask('I5', 'a product’s two placement slots sit in one of the two shapes the editor knows', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const rows = q(
    `SELECT p.slug, p.category_id, p.subcategory_id FROM products p
      WHERE p.subcategory_id IS NOT NULL AND p.subcategory_id <> ''
        AND p.category_id IS NOT NULL AND p.category_id <> ''`,
  );
  const parked = q1(`SELECT id FROM categories WHERE slug = '__parked-legacy__'`);
  const nodes = new Map((q(`SELECT id, parent_id FROM categories`) || []).map((c) => [c.id, c]));
  const broken = [];
  const legacy = [];
  for (const r of rows) {
    const cat = nodes.get(r.category_id);
    const sub = nodes.get(r.subcategory_id);
    if (!cat || !sub) { broken.push(`${r.slug} (missing node)`); continue; }
    const present = sub.parent_id === r.category_id; // category → subcategory
    const legacyPair = !cat.parent_id && parked && sub.parent_id === parked.id; // department + legacy leaf
    if (!present && !legacyPair) broken.push(`${r.slug} (${r.category_id} ⇒ ${r.subcategory_id})`);
    if (legacyPair) legacy.push(r.slug);
  }
  return {
    ok: broken.length === 0,
    detail: `${rows.length} pairs: ${rows.length - legacy.length} present-shape, ${legacy.length} legacy (preserved verbatim by the editor)${broken.length ? `, BROKEN: ${broken.slice(0, 4).join(', ')}` : ''}`,
  };
});

await ask('I6', 'every published product has a brand or is deliberately unbranded', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const rows = q(
    `SELECT p.slug FROM products p WHERE p.status = 'published' AND p.brand_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM brands b WHERE b.id = p.brand_id)`,
  );
  return { ok: rows.length === 0, detail: rows.length ? rows.join(', ') : 'no dangling brand ids' };
});

await ask('I7', 'the nav menus only link to pages that exist', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  let links = [];
  try {
    const menus = q(`SELECT items FROM menus`);
    for (const m of menus || []) {
      const items = typeof m.items === 'string' ? JSON.parse(m.items || '[]') : m.items || [];
      const walk = (list) => {
        for (const item of list || []) {
          // menus store `href`; older rows used `url`. Accept both.
          const href = item && (item.href || item.url);
          if (typeof href === 'string' && href.startsWith('/')) links.push(href);
          if (item && Array.isArray(item.children)) walk(item.children);
        }
      };
      walk(items);
    }
  } catch {
    return { skip: true, detail: 'menu shape not readable' };
  }
  if (!links.length) return { skip: true, detail: 'no menu links stored' };
  const unique = [...new Set(links)];
  const bad = [];
  for (const l of unique) {
    const r = await status(l, { redirect: 'manual' });
    if (![200, 301, 302, 307, 308].includes(r.status)) bad.push(`${l} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${unique.length - bad.length}/${unique.length} resolve${bad.length ? ` — ${bad.slice(0, 4).join(', ')}` : ''}` };
}, { slow: true });

await ask('I8', 'the sitemap and the catalogue agree on what is published', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const published = q(`SELECT slug FROM products WHERE status = 'published'`) || [];
  const locs = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const inSitemap = new Set(locs.filter((l) => l.includes('/product/')).map((l) => l.split('/product/')[1]));
  const missing = published.filter((p) => !inSitemap.has(p.slug));
  return {
    ok: missing.length === 0,
    detail: missing.length ? `${missing.length} published but unlisted: ${missing.slice(0, 5).map((m) => m.slug).join(', ')}` : `all ${published.length} published products are listed (${inSitemap.size} product URLs)`,
  };
});

/* ================================================================== */
/*  J. pages that must not be indexed                                  */
/* ================================================================== */
const robotsOf = (r) =>
  /<meta[^>]+name="robots"[^>]+content="([^"]*)"/i.exec(r.text)?.[1] ||
  r.headers.get('x-robots-tag') || '';

await ask('J1', 'search results are noindex, follow', async () => {
  const r = await get('/search?q=lamp');
  const robots = robotsOf(r);
  return { ok: /noindex/i.test(robots) && /follow/i.test(robots), detail: `robots="${robots || 'none'}"` };
});

await ask('J2', 'a saved list is noindex', async () => {
  const r = await get('/saved');
  return { ok: /noindex/i.test(robotsOf(r)), detail: `robots="${robotsOf(r) || 'none'}"` };
});

await ask('J3', 'the published comparisons index is indexable', async () => {
  const r = await get('/compare');
  return { ok: !/noindex/i.test(robotsOf(r)), detail: `robots="${robotsOf(r) || 'none (indexable)'}"` };
});

await ask('J4', 'a shopper-built comparison board is noindex but followable', async () => {
  const two = products.slice(0, 2).map((p) => p.slug).join(',');
  const r = await get(`/compare?slugs=${two}`);
  const robots = robotsOf(r);
  return { ok: /noindex/i.test(robots) && /follow/i.test(robots), detail: `robots="${robots || 'none'}"` };
});

/* ================================================================== */
/*  K. the words, on every public surface                              */
/* ================================================================== */
await ask('K1', 'the departments page calls level 1 a Department', async () => {
  const r = await get('/categories');
  const h1 = (/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(r.text) || [, ''])[1].replace(/<[^>]+>/g, '').trim();
  const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(r.text) || [, ''])[1];
  const ok = /department/i.test(h1) && /department/i.test(title) && !/^categories$/i.test(h1);
  return { ok, detail: `h1="${h1}" title="${title}"` };
});

await ask('K2', 'the public categories API shows departments, never the parked anchor', async () => {
  const r = await get('/api/categories');
  const hidden = /__parked-legacy__|Legacy Storage/i.test(r.text);
  let roots = -1;
  try { roots = (JSON.parse(r.text).categories || []).length; } catch {}
  return { ok: ok200(r) && !hidden && roots > 0, detail: `${roots} public roots, parked anchor ${hidden ? 'EXPOSED' : 'absent'}` };
});

/* ================================================================== */
/*  L. the money path                                                  */
/* ================================================================== */
await ask('L1', 'every published product has an outbound link a shopper can use', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const cols = (q(`PRAGMA table_info(products)`) || []).map((c) => c.name);
  const linkCols = ['affiliate_url', 'india_affiliate_url', 'us_affiliate_url', 'global_affiliate_url', 'amazon_url'].filter((c) => cols.includes(c));
  if (!linkCols.length) return { skip: true, detail: 'no link columns in this schema' };
  const rows = q(`SELECT slug, ${linkCols.join(', ')} FROM products WHERE status = 'published'`);
  const bad = [];
  for (const r of rows) {
    const any = linkCols.map((c) => r[c]).filter((v) => typeof v === 'string' && v.trim());
    if (!any.length) { bad.push(`${r.slug} (no link at all)`); continue; }
    const broken = any.filter((u) => !/^https?:\/\//i.test(u));
    if (broken.length) bad.push(`${r.slug} (${broken[0].slice(0, 40)})`);
  }
  return { ok: bad.length === 0, detail: bad.length ? bad.slice(0, 4).join('; ') : `${rows.length}/${rows.length} have an http(s) link` };
});

await ask('L2', 'every published product has a picture', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const cols = (q(`PRAGMA table_info(products)`) || []).map((c) => c.name);
  const imgCols = ['primary_image', 'image', 'thumbnail'].filter((c) => cols.includes(c));
  if (!imgCols.length) return { skip: true, detail: 'no image columns' };
  const rows = q(`SELECT slug, ${imgCols.join(', ')} FROM products WHERE status = 'published'`);
  const missing = rows.filter((r) => !imgCols.some((c) => typeof r[c] === 'string' && r[c].trim()));
  return { ok: missing.length === 0, detail: missing.length ? missing.slice(0, 4).map((m) => m.slug).join(', ') : `${rows.length}/${rows.length} illustrated` };
});

/* ================================================================== */
/*  M. internal links and metadata hygiene                             */
/* ================================================================== */
await ask('M1', 'every internal link reachable from the homepage resolves', async () => {
  const seen = new Set(['/']);
  const queue = ['/'];
  const links = new Set();
  while (queue.length && seen.size < 60) {
    const p = queue.shift();
    if (!seen.has(p)) seen.add(p);
    let r;
    try { r = await get(p); } catch { continue; }
    if (r.status !== 200) continue;
    const hrefs = [...r.text.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
      .filter((h) => h.startsWith('/') && !h.startsWith('/_next') && !h.startsWith('/api') && !h.startsWith('/admin') && !h.includes('#'));
    for (const h of hrefs.slice(0, 40)) {
      const clean = h.split('?')[0].replace(/\/$/, '') || '/';
      links.add(clean);
      if (!seen.has(clean)) queue.push(clean);
    }
  }
  const bad = [];
  for (const l of links) {
    const r = await get(l, { redirect: 'manual' });
    if (![200, 301, 302, 307, 308].includes(r.status)) bad.push(`${l} ${r.status}`);
  }
  return { ok: bad.length === 0, detail: `${seen.size} pages crawled, ${links.size} links, ${bad.length} broken${bad.length ? ` — ${bad.slice(0, 4).join(', ')}` : ''}` };
});

await ask('M2', 'no two sampled pages share a title', async () => {
  const paths = ['/', '/products', '/categories', '/brands', '/journal', '/compare', '/about', '/contact', ...products.slice(0, 6).map((p) => `/product/${p.slug}`)];
  const titles = new Map();
  const dupes = [];
  for (const p of paths) {
    const r = await get(p);
    const t = (/<title[^>]*>([^<]*)<\/title>/i.exec(r.text) || [, 'missing'])[1].trim();
    if (titles.has(t)) dupes.push(`${t} (${titles.get(t)} & ${p})`);
    else titles.set(t, p);
  }
  return { ok: dupes.length === 0, detail: dupes.length ? dupes.join('; ') : `${paths.length} distinct titles` };
});

await ask('M3', 'every sampled page has a meta description', async () => {
  const paths = ['/', '/products', '/categories', '/journal', '/compare', '/about', ...products.slice(0, 4).map((p) => `/product/${p.slug}`)];
  const missing = [];
  for (const p of paths) {
    const r = await get(p);
    const d = /<meta[^>]+name="description"[^>]+content="([^"]*)"/i.exec(r.text)?.[1] || '';
    if (d.trim().length < 20) missing.push(`${p} ("${d.slice(0, 20)}")`);
  }
  return { ok: missing.length === 0, detail: missing.length ? missing.slice(0, 4).join(', ') : `${paths.length}/${paths.length} described` };
});

await ask('M4', 'every image on a product page has an alt attribute', async () => {
  const sample = products.slice(0, 4);
  const bad = [];
  let total = 0;
  for (const p of sample) {
    const r = await get(`/product/${p.slug}`);
    const imgs = [...r.text.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
    for (const tag of imgs) {
      total += 1;
      if (!/\balt=/.test(tag)) bad.push(`${p.slug}: ${tag.slice(0, 60)}`);
    }
  }
  return { ok: bad.length === 0, detail: `${total - bad.length}/${total} images have alt${bad.length ? ` — ${bad.slice(0, 2).join('; ')}` : ''}` };
});

/* ================================================================== */
/*  N. doors that must stay shut                                       */
/* ================================================================== */
await ask('N1', 'the cron endpoints refuse a caller without the secret', async () => {
  const out = [];
  for (const p of ['/api/cron/amazon-prices', '/api/cron/geolite2']) {
    const r = await fetch(`${BASE}${p}`, { method: 'POST' });
    out.push(`${p} → ${r.status}`);
    if (![401, 403, 405].includes(r.status)) return { ok: false, detail: out.join(', ') };
  }
  return { ok: true, detail: out.join(', ') };
});

await ask('N2', 'the uploads path cannot be walked out of', async () => {
  const r = await get('/uploads/../../etc/passwd');
  const leaked = /root:x:0:0/.test(r.text);
  return { ok: !leaked && r.status < 500, detail: `status ${r.status}, passwd ${leaked ? 'LEAKED' : 'not served'}` };
});

await ask('N3', 'a page past the end clamps to the last real page instead of erroring', async () => {
  // Deliberate contract (products-page-data.ts): /products?page=999 renders the
  // last page with 200 — "never an empty grid". The question is whether the API
  // says the same thing the page does.
  const r = await get('/api/products?page=9999');
  let j = null;
  try { j = JSON.parse(r.text); } catch {}
  const list = Array.isArray(j) ? j : j && (j.products || j.data);
  const pag = j && j.pagination;
  const clamped = pag ? pag.page !== 9999 && pag.page === pag.totalPages : false;
  return {
    ok: ok200(r) && Array.isArray(list) && list.length > 0 && clamped,
    detail: `status ${r.status}, ${Array.isArray(list) ? `${list.length} rows` : 'not a list'}${pag ? `, page ${pag.page}/${pag.totalPages}` : ''}`,
  };
});

await ask('N4', 'the login endpoint refuses an empty body without a stack trace', async () => {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const text = await r.text();
  return { ok: r.status === 400 && !/sqlite|stack/i.test(text), detail: `status ${r.status}` };
});

await ask('N5', 'a script payload sent to the contact form is not echoed back', async () => {
  const r = await fetch(`${BASE}/api/contact`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: '<script>alert(1)</script>', email: 'audit@example.com', message: 'audit probe' }),
  });
  const text = await r.text();
  return { ok: r.status < 500 && !text.includes('<script>alert(1)</script>'), detail: `status ${r.status}, payload ${text.includes('<script>alert(1)</script>') ? 'ECHOED' : 'not echoed'}` };
});

await ask('N6', 'the image optimizer refuses a remote URL it was not configured for', async () => {
  const r = await get(`/_next/image?url=${encodeURIComponent('https://evil.example/x.png')}&w=640&q=75`, { headers: { accept: 'image/*' } });
  return { ok: r.status >= 400 && r.status < 500, detail: `status ${r.status}` };
});

/* ================================================================== */
/*  O. things that are not published yet                               */
/* ================================================================== */
await ask('O1', 'a draft article cannot be read by whoever knows its slug', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const draft = q1(`SELECT slug, status FROM articles WHERE status <> 'published' LIMIT 1`);
  if (!draft) {
    // No draft exists, so the rule is checked at the source instead: the page
    // must filter on status, or the first draft ever written is world-readable.
    const src = fs.readFileSync('src/app/(public)/journal/[slug]/page.tsx', 'utf8');
    const gated = /a\.status = 'published'/.test(src);
    return { ok: gated, detail: gated ? 'no drafts to probe; the page filters status = published' : 'no drafts to probe, and the page has NO status filter' };
  }
  const r = (await status(`/journal/${draft.slug}`)).status;
  return { ok: r === 404, detail: `draft "${draft.slug}" → ${r}` };
});

await ask('O2', 'a draft comparison cannot be read by whoever knows its slug', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const draft = q1(`SELECT slug FROM comparisons WHERE status <> 'published' LIMIT 1`);
  if (!draft) {
    const src = fs.readFileSync('src/app/(public)/compare/[slug]/page.tsx', 'utf8');
    const gated = /status = 'published'/.test(src);
    return { ok: gated, detail: gated ? 'no drafts to probe; the page filters status = published' : 'no drafts to probe, and the page has NO status filter' };
  }
  const r = (await status(`/compare/${draft.slug}`)).status;
  return { ok: r === 404, detail: `draft "${draft.slug}" → ${r}` };
});

await ask('O3', 'an unpublished or deleted product cannot be read', async () => {
  if (!db) return { skip: true, detail: 'no database' };
  const row = q1(`SELECT slug FROM products WHERE status <> 'published' OR deleted_at IS NOT NULL LIMIT 1`);
  if (!row) return { skip: true, detail: 'every product is published' };
  const r = (await status(`/product/${row.slug}`)).status;
  return { ok: r === 404, detail: `"${row.slug}" → ${r}` };
});

/* ================================================================== */
/*  summary                                                            */
/* ================================================================== */
const passed = results.filter((r) => r.ok && !r.known).length;
const failed = results.filter((r) => !r.ok && !r.skipped && !r.known);
const skipped = results.filter((r) => r.skipped);
const known = results.filter((r) => r.known);

console.log('\n' + '─'.repeat(72));
console.log(`${results.length} questions · ${passed} pass · ${failed.length} fail · ${known.length} known upstream · ${skipped.length} skip`);

if (failed.length) {
  console.log('\nFAILED:');
  for (const f of failed) console.log(`  ${f.id}  ${f.question}\n       ${f.detail}`);
}
if (known.length) {
  console.log('\nKNOWN (upstream, recorded not scored):');
  for (const k of known) console.log(`  ${k.id}  ${k.question}\n       ${k.detail}`);
}
if (skipped.length) {
  console.log('\nSKIPPED (not passes):');
  for (const s of skipped) console.log(`  ${s.id}  ${s.question} — ${s.detail}`);
}
console.log('');

const report = { base: BASE, at: new Date().toISOString(), db: db ? DB_PATH : null, results };
const out = path.join('data', 'logs', 'logical-audit.json');
try {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
} catch {
  /* writing the report is a convenience, not a check */
}

process.exit(failed.length === 0 ? 0 : 1);
