import { NextRequest, NextResponse } from 'next/server';
import { existsSync } from 'fs';
import { join } from 'path';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { parseImportCsv, amazonUrl, type ImportRow } from '@/lib/product-import';

interface RowOutcome {
  line: number;
  name: string;
  ok: boolean;
  error?: string;
  slug?: string;
  warnings?: string[];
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

function insertProduct(row: ImportRow, userId: string): RowOutcome {
  const db = getDb();
  const warnings = [...row.warnings];
  const base: RowOutcome = { line: row.line, name: row.name, ok: false, warnings: [] };

  const baseSlug = slugify(row.name, { lower: true, strict: true });
  const slug = uniqueSlug(baseSlug);
  if (!slug) return { ...base, error: 'could not slugify name' };
  // P4: silent re-suffixing was a lie by omission — the user must learn the
  // row they wrote is not the row stored.
  if (slug !== baseSlug) {
    warnings.push(`slug already existed — stored as "${slug}" instead of "${baseSlug}"`);
  }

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

  const imgWarn = imageWarning(row.primary_image);
  if (imgWarn) warnings.push(imgWarn);

  const inUrl = row.india_asin ? amazonUrl('in', row.india_asin) : '';
  const usUrl = row.us_asin ? amazonUrl('com', row.us_asin) : '';
  const legacyUrl = usUrl || inUrl;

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
    const results: RowOutcome[] = [];
    const tx = db.transaction((userId: string) => {
      for (const row of parsed.rows) {
        if (row.errors.length) {
          results.push({ line: row.line, name: row.name, ok: false, error: row.errors.join('; ') });
          continue;
        }
        try {
          results.push(insertProduct(row, userId));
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
