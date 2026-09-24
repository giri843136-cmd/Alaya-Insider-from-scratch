import { NextRequest, NextResponse } from 'next/server';
import { existsSync } from 'fs';
import { join } from 'path';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { parseImportCsv, amazonUrl, slugifyName, normalizeTitleKey, type ImportRow } from '@/lib/product-import';

interface RowOutcome {
  line: number;
  name: string;
  ok: boolean;
  error?: string;
  slug?: string;
  warnings?: string[];
  updated?: boolean;
}

/**
 * P4 (owner ruling + amendment, 2026-09-22): the importer NEVER invents a
 * page. The old ensureCategory/ensureBrand auto-created rows for unknown
 * names — a brand page anchored on a name nobody chose is a thin page under
 * Amazon policy, and an auto-created category is WORSE: it also rewrites
 * the navigation tree. Both are refused now with the same message shape.
 */
function findCategoryId(name: string): string | null {
  const slug = slugify(name, { lower: true, strict: true });
  const row = getDb().prepare('SELECT id FROM categories WHERE name = ? OR slug = ?').get(name, slug) as any;
  return row?.id ?? null;
}

function findBrandId(name: string): string | null {
  const slug = slugify(name, { lower: true, strict: true });
  const row = getDb().prepare('SELECT id FROM brands WHERE name = ? OR slug = ?').get(name, slug) as any;
  return row?.id ?? null;
}

/**
 * P4: local image paths are checked against the real image library so the
 * user learns "the row they wrote is not the row stored". External URLs
 * cannot be verified from here and say so.
 */
function imageWarning(primaryImage: string): string | null {
  if (!primaryImage) return null;
  if (/^https?:\/\//i.test(primaryImage)) {
    return `primary_image "${primaryImage}" is an external URL — it could not be verified against this site's image library`;
  }
  const rel = primaryImage.startsWith('/') ? primaryImage.slice(1) : primaryImage;
  if (!existsSync(join(process.cwd(), 'public', rel))) {
    return `primary_image "${primaryImage}" does not exist in the site's image library (public/) — the page will show no image until it is uploaded`;
  }
  return null;
}

function uniqueSlug(base: string): string {
  const db = getDb();
  let slug = base;
  let n = 2;
  while (db.prepare('SELECT id FROM products WHERE slug = ?').get(slug)) {
    slug = `${base}-${n}`;
    n++;
  }
  return slug;
}

/**
 * INCIDENT UNIT 2 (owner question 2, 2026-09-24): identity resolution maps,
 * built ONCE per import from the products table.
 *
 * THE KEY RULE: the ASIN is the stable external key. A row carrying an ASIN
 * that already exists on an ALIVE product UPDATES that product in place
 * (named in the outcome warnings) instead of minting a -2 near-duplicate. An
 * ASIN on a SOFT-DELETED row is REFUSED — never silently resurrected. A row
 * with NO asin falls back to the normalized TITLE, but a title match is a
 * named duplicate REFUSAL, never a silent re-suffix or overwrite.
 *
 * The importer still never auto-creates brands/categories, and publish
 * validation is unchanged (import creates/updates carry the same semantics
 * as before; the editor + publish path own the publish blockers).
 */
interface IdentityMaps {
  aliveByIndiaAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  aliveByUsAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  aliveByTitle: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedByIndiaAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedByUsAsin: Map<string, { id: string; slug: string; name: string; status: string }>;
  deletedByTitle: Map<string, { id: string; slug: string; name: string; status: string }>;
}

function buildIdentityMaps(): IdentityMaps {
  const rows = getDb().prepare(
    'SELECT id, name, slug, status, deleted_at, india_affiliate_url, us_affiliate_url, affiliate_url, global_affiliate_url FROM products',
  ).all() as any[];
  const asinOf = (u: unknown): string | null => {
    const m = typeof u === 'string' ? u.match(/dp\/([A-Z0-9]{10})/) : null;
    return m ? m[1] : null;
  };
  const maps: IdentityMaps = {
    aliveByIndiaAsin: new Map(), aliveByUsAsin: new Map(), aliveByTitle: new Map(),
    deletedByIndiaAsin: new Map(), deletedByUsAsin: new Map(), deletedByTitle: new Map(),
  };
  for (const r of rows) {
    const dead = r.deleted_at != null;
    const inMap = dead ? (dead ? maps.deletedByIndiaAsin : maps.aliveByIndiaAsin) : maps.aliveByIndiaAsin;
    const usMap = dead ? maps.deletedByUsAsin : maps.aliveByUsAsin;
    const titleMap = dead ? maps.deletedByTitle : maps.aliveByTitle;
    for (const u of [r.india_affiliate_url, r.affiliate_url, r.global_affiliate_url]) {
      const a = asinOf(u);
      if (a && !inMap.has(a)) inMap.set(a, r);
    }
    const us = asinOf(r.us_affiliate_url);
    if (us && !usMap.has(us)) usMap.set(us, r);
    const tk = normalizeTitleKey(r.name);
    if (tk && !titleMap.has(tk)) titleMap.set(tk, r);
  }
  return maps;
}

const CONTENT_FIELDS = [
  'short_description', 'why_we_recommend', 'best_for', 'buying_advice',
  'seo_title', 'seo_description',
] as const;

function insertProduct(row: ImportRow, userId: string, identity: IdentityMaps): RowOutcome {
  const db = getDb();
  const warnings = [...row.warnings];
  const base: RowOutcome = { line: row.line, name: row.name, ok: false, warnings: [] };

  const baseSlug = row.slug || slugifyName(row.name);
  const categoryId = findCategoryId(row.category);
  if (!categoryId) {
    return { ...base, error: `Unknown category "${row.category}" — create it in the admin first (importers never auto-create categories)` };
  }
  let brandId: string | null = null;
  if (row.brand) {
    brandId = findBrandId(row.brand);
    if (!brandId) {
      return { ...base, error: `Unknown brand "${row.brand}" — create it in the admin first (importers never auto-create brands)` };
    }
  }

  const inUrl = row.india_asin ? amazonUrl('in', row.india_asin) : '';
  const usUrl = row.us_asin ? amazonUrl('com', row.us_asin) : '';
  const legacyUrl = usUrl || inUrl;

  // ── ASIN identity: match alive → update in place; match deleted → refuse ──
  const asinMatch =
    (row.india_asin && identity.aliveByIndiaAsin.get(row.india_asin)) ||
    (row.us_asin && identity.aliveByUsAsin.get(row.us_asin)) ||
    null;
  if (asinMatch) {
    const existing = getDb().prepare('SELECT * FROM products WHERE id = ?').get(asinMatch.id) as any;
    const imgWarn = imageWarning(row.primary_image);
    if (imgWarn) warnings.push(imgWarn);
    const matchAsin = row.india_asin || row.us_asin;
    warnings.push(
      `matched existing product "${asinMatch.slug}" by asin ${matchAsin} — updated in place, no new row created`,
    );

    // Absent-in-CSV keeps the stored value (the row the operator wrote is
    // not silently rewritten by cells they did not supply). An EXPLICIT
    // empty cell clears — matching the admin PUT semantics.
    const keep = (supplied: boolean | undefined, incoming: unknown, stored: unknown): unknown =>
      supplied === true ? incoming : stored;
    const sup = row.supplied ?? {};
    const cols: [string, unknown][] = [
      ['name', row.name], ['brand_id', brandId], ['category_id', categoryId],
      ['current_price', keep(sup.current_price, row.current_price, existing.current_price)],
      ['currency', keep(sup.currency, row.currency, existing.currency)],
      ['rating', keep(sup.rating, row.rating, existing.rating)],
      ['review_count', keep(sup.review_count, row.review_count, existing.review_count)],
      ['primary_image', keep(sup.primary_image, row.primary_image || '', existing.primary_image)],
      ['image_alt', keep(sup.primary_image, row.name, existing.image_alt)],
      ['short_description', keep(sup.short_description, row.short_description || '', existing.short_description)],
      ['why_we_recommend', keep(sup.why_we_recommend, row.why_we_recommend || '', existing.why_we_recommend)],
      ['best_for', keep(sup.best_for, row.best_for || '', existing.best_for)],
      ['pros', keep(sup.pros, JSON.stringify(row.pros), existing.pros)],
      ['cons', keep(sup.cons, JSON.stringify(row.cons), existing.cons)],
      ['buying_advice', keep(sup.buying_advice, row.buying_advice || '', existing.buying_advice)],
      ['tags', keep(sup.tags, JSON.stringify(row.tags), existing.tags)],
      ['status', row.statusSupplied ? (row.status === 'published' ? 'published' : 'draft') : existing.status],
      ['affiliate_url', legacyUrl], ['global_affiliate_url', usUrl],
      ['global_active', inUrl ? 1 : 0],
      ['india_affiliate_url', inUrl], ['india_active', inUrl ? 1 : 0],
      ['us_affiliate_url', usUrl],
      ['seo_title', keep(sup.seo_title, row.seo_title || '', existing.seo_title)],
      ['seo_description', keep(sup.seo_description, row.seo_description || '', existing.seo_description)],
      ['updated_by', userId],
    ];
    // The slug is NEVER changed by an import update — the URL stays stable.
    db.prepare(
      `UPDATE products SET ${cols.map(c => `${c[0]} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...cols.map(c => c[1]), asinMatch.id);

    db.prepare('INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
      .run(uuid(), userId, 'imported', 'product', asinMatch.id,
        `Product "${asinMatch.slug}" updated in place from CSV (asin ${matchAsin} match)`);

    // Future imports must match the UPDATED row (same map instance).
    if (row.india_asin && !identity.aliveByIndiaAsin.has(row.india_asin)) {
      identity.aliveByIndiaAsin.set(row.india_asin, asinMatch);
    }
    if (row.us_asin && !identity.aliveByUsAsin.has(row.us_asin)) {
      identity.aliveByUsAsin.set(row.us_asin, asinMatch);
    }

    return { line: row.line, name: row.name, ok: true, slug: asinMatch.slug, warnings, updated: true };
  }

  const deletedMatch =
    (row.india_asin && identity.deletedByIndiaAsin.get(row.india_asin)) ||
    (row.us_asin && identity.deletedByUsAsin.get(row.us_asin)) ||
    null;
  if (deletedMatch) {
    return {
      ...base,
      error:
        `asin ${row.india_asin || row.us_asin} matches "${deletedMatch.slug}" which is archived (soft-deleted) — ` +
        `restore it from the admin Archived filter instead of importing; this importer never silently resurrects an archived product`,
    };
  }

  // ── Title fallback (explicit, never silent): no asin matched, but the
  // normalized title already exists → REFUSE, naming the existing row. With
  // an asin present this is an AMBIGUITY (new listing vs same product?) and
  // the operator must resolve it — never a silent -2 near-duplicate.
  const titleKey = normalizeTitleKey(row.name);
  const titleMatch = titleKey ? identity.aliveByTitle.get(titleKey) : null;
  if (titleMatch) {
    if (row.india_asin || row.us_asin) {
      return {
        ...base,
        error:
          `ambiguity: asin ${row.india_asin || row.us_asin} is not in the catalogue but a product named "${titleMatch.name}" already exists ` +
          `(slug "${titleMatch.slug}", status ${titleMatch.status}) — if this is the same product, import with its existing asin to update it; ` +
          `if it is genuinely new, rename the row. Refused rather than minting a near-duplicate page.`,
      };
    }
    return {
      ...base,
      error:
        `a product with this title already exists (slug "${titleMatch.slug}", status ${titleMatch.status}) — import refused. ` +
        `Give the row an asin column to update the existing product by its stable key, or rename this row.`,
    };
  }

  const imgWarn = imageWarning(row.primary_image);
  if (imgWarn) warnings.push(imgWarn);

  // ── Create path (unchanged semantics: brand/category refusals above, the
  // slug is the name's slugify unless the operator supplied a matching one).
  const slug = uniqueSlug(baseSlug);
  if (!slug) return { ...base, error: 'could not slugify name' };
  if (slug !== baseSlug) {
    warnings.push(`slug already existed — stored as "${slug}" instead of "${baseSlug}"`);
  }

  const id = uuid();
  const status = row.status === 'published' ? 'published' : 'draft';
  // Column/value pairs — literal-safe, no hand-counted placeholder lists.
  const cols: [string, unknown][] = [
    ['id', id], ['name', row.name], ['slug', slug], ['brand_id', brandId], ['category_id', categoryId],
    ['sku', ''],
    // TASK 4: commercial fields default to NULL (never fabricated 0/priceless
    // defaults) — the columns are only populated when the CSV supplies a value.
    ['current_price', row.current_price], ['previous_price', null],
    ['currency', row.currency], ['rating', row.rating], ['review_count', row.review_count],
    ['primary_image', row.primary_image || ''], ['gallery_images', '[]'], ['thumbnail', ''],
    ['image_alt', row.name], ['short_description', row.short_description || ''],
    ['full_description', ''], ['why_we_recommend', row.why_we_recommend || ''], ['best_for', row.best_for || ''],
    ['benefits', '[]'], ['pros', JSON.stringify(row.pros)], ['cons', JSON.stringify(row.cons)],
    ['buying_advice', row.buying_advice || ''], ['specifications', '{}'], ['tags', JSON.stringify(row.tags)],
    ['status', status], ['is_featured', 0], ['is_trending', 0], ['is_editors_pick', 0],
    ['affiliate_url', legacyUrl], ['marketplace', ''], ['affiliate_network', 'Amazon Associates'],
    ['tracking_id', ''], ['cta_text', 'Check Price'], ['global_affiliate_url', usUrl],
    ['global_affiliate_network', 'Amazon Associates'], ['global_tracking_id', 'alayainsider-20'],
    ['global_cta_label', 'Explore Global Options'], ['global_active', inUrl ? 1 : 0],
    ['india_affiliate_url', inUrl], ['india_affiliate_network', 'Amazon Associates'],
    ['india_tracking_id', 'alayainsider-21'], ['india_cta_label', 'Explore India'],
    ['india_active', inUrl ? 1 : 0], ['us_affiliate_url', usUrl], ['additional_retailers', '[]'],
    ['seo_title', row.seo_title || ''], ['seo_description', row.seo_description || ''],
    ['canonical_url', ''], ['focus_keyword', ''], ['created_by', userId],
    ['published_at', status === 'published' ? new Date().toISOString() : null],
  ];
  db.prepare(
    `INSERT INTO products (${cols.map(c => c[0]).join(',')}) VALUES (${cols.map(() => '?').join(',')})`
  ).run(...cols.map(c => c[1]));

  db.prepare('INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
    .run(uuid(), userId, 'imported', 'product', id, `Product "${row.name}" imported from CSV (${status})`);

  // Register the new row in the identity maps so later rows in the SAME file
  // resolve against it (in-file duplicate asin/title are parser-refused, but
  // the maps stay truthful anyway).
  if (row.india_asin) identity.aliveByIndiaAsin.set(row.india_asin, { id, slug, name: row.name, status });
  if (row.us_asin) identity.aliveByUsAsin.set(row.us_asin, { id, slug, name: row.name, status });
  if (titleKey) identity.aliveByTitle.set(titleKey, { id, slug, name: row.name, status });

  return { line: row.line, name: row.name, ok: true, slug, warnings };
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    await ensureDbReady();

    // UNIT 1: the picker submits multipart/form-data (file field "file");
    // JSON {csv} remains accepted for API callers. The body is always read
    // as text — UTF-8, BOM stripped inside the parser.
    const contentType = req.headers.get('content-type') || '';
    let csv = '';
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const f = form.get('file');
      if (!(f instanceof File)) {
        return NextResponse.json({ error: 'Attach a .csv file in the "file" field' }, { status: 400 });
      }
      csv = await f.text();
    } else {
      const body = await req.json();
      csv = typeof body?.csv === 'string' ? body.csv : '';
    }
    if (!csv.trim()) {
      return NextResponse.json({ error: 'csv is required' }, { status: 400 });
    }

    // UNIT 1 ceilings, enforced server-side (the client picker enforces the
    // same): oversized input is a named error, never a truncated import.
    const BYTE_CEILING = 2 * 1024 * 1024;
    const ROW_CEILING = 5000;
    if (Buffer.byteLength(csv, 'utf8') > BYTE_CEILING) {
      return NextResponse.json(
        { error: `CSV exceeds the 2 MB per-submission limit — split the file (chunked import: ${Math.ceil(Buffer.byteLength(csv, 'utf8') / BYTE_CEILING)} parts of ≤2 MB each)` },
        { status: 413 },
      );
    }
    const parsed = parseImportCsv(csv);
    if (!parsed.rows.length) {
      return NextResponse.json({ error: 'No data rows found — check the header row' }, { status: 400 });
    }
    if (parsed.rows.length > ROW_CEILING) {
      return NextResponse.json(
        { error: `CSV carries ${parsed.rows.length} rows — the per-submission limit is ${ROW_CEILING}. Split the file into chunks of ≤${ROW_CEILING} rows and import them in order.` },
        { status: 413 },
      );
    }
    const OVERFLOW_WARN = 1000;

    const db = getDb();
    const identity = buildIdentityMaps();
    const results: RowOutcome[] = [];
    let updatedCount = 0;
    const tx = db.transaction((userId: string) => {
      for (const row of parsed.rows) {
        if (row.errors.length) {
          // INCIDENT UNIT 2: the parser's asin-ceiling error is blunt — when
          // the row carries NO asin and the normalized title matches an alive
          // product, the honest refusal is the identity one (update by asin,
          // or rename), not a demand for an ASIN the operator may not have.
          const onlyAsinCeiling =
            row.errors.length === 1 && row.errors[0] === 'needs india_asin and/or us_asin';
          const titleKey = normalizeTitleKey(row.name);
          const titleMatch = onlyAsinCeiling && titleKey ? identity.aliveByTitle.get(titleKey) : null;
          if (titleMatch) {
            results.push({
              line: row.line, name: row.name, ok: false,
              error:
                `a product with this title already exists (slug "${titleMatch.slug}", status ${titleMatch.status}) — import refused. ` +
                `Give the row an asin column to update the existing product by its stable key, or rename this row.`,
            });
            continue;
          }
          results.push({ line: row.line, name: row.name, ok: false, error: row.errors.join('; ') });
          continue;
        }
        try {
          const outcome = insertProduct(row, userId, identity);
          if (outcome.ok && outcome.updated) updatedCount++;
          results.push(outcome);
        } catch (e: any) {
          results.push({ line: row.line, name: row.name, ok: false, error: e?.message || 'insert failed' });
        }
      }
    });
    tx(user.id);

    const imported = results.filter(r => r.ok).length;
    return NextResponse.json({
      ok: true,
      imported,
      updated: updatedCount,
      created: imported - updatedCount,
      failed: results.length - imported,
      unknownColumns: parsed.unknownColumns,
      rows: results,
      ...(parsed.rows.length > OVERFLOW_WARN
        ? { notice: `Large import (${parsed.rows.length} rows). Import ran in one transaction — a failed insert marks only its own row failed; verify the count before re-running anything.` }
        : {}),
    }, { status: 200 });
  } catch (e: any) {
    console.error('Product import error:', e);
    return NextResponse.json({ error: 'Failed to import products' }, { status: 500 });
  }
}
