/**
 * TASK 9 — IMAGE PROVENANCE CSV.
 *
 * The owner's rule (UNIT J, 2026-09-26): "an imported or uploaded product image
 * must carry a recorded source — an image with no recorded source is flagged
 * UNVERIFIED rather than blocked, because blocking would stop the owner working."
 *
 * The site enforces that at every write path and shows it in the editor. What was
 * missing is the VIEW ACROSS THE WHOLE CATALOGUE: a spreadsheet an owner can sort
 * by "UNVERIFIED" or by "alt is just the product name" and fix the worst rows
 * first, without opening editors one at a time.
 *
 * Two columns carry the judgement, and both are computed from what the page would
 * actually EMIT — never from what the row intended:
 *
 *   provenance   `normalizeImageSource(image_source)` — the SAME validator the
 *                write paths use, so "scraped-from-the-listing" or junk shows as
 *                UNVERIFIED here exactly as it does at the door.
 *   alt_origin   `authored` when image_alt is set; `product-name fallback` when the
 *                page will emit the product name instead (the common case, and the
 *                one worth reviewing); `empty` when neither exists.
 *
 * SAFETY: every field is spreadsheet data pasted by a human, so this is a CSV
 * INJECTION surface. A cell beginning `=`, `+`, `-`, `@`, tab or CR is prefixed
 * with an apostrophe so Excel/Sheets treat it as text, never as a formula. The
 * apostrophe is added at serialisation only — the stored value is untouched.
 */
import fs from 'fs';
import path from 'path';
import getDb from './db';
import { normalizeImageSource } from './image-provenance';
import { resolveMediaStorage } from './media-storage';

export interface ProvenanceRow {
  section: 'products' | 'product_images' | 'media';
  productSlug: string;
  productName: string;
  image: string;
  sourceRaw: string;
  /** The lawful value, or 'UNVERIFIED' — never a cleaned-up guess. */
  provenance: string;
  alt: string;
  altOrigin: 'authored' | 'product-name fallback' | 'empty';
  /** For site-local paths only: does the file exist on disk right now? */
  filePresent: 'yes' | 'no' | 'remote';
}

export interface ProvenanceCsv {
  csv: string;
  rows: number;
  unverified: number;
  altFallbacks: number;
  missingFiles: number;
  error?: string;
}

export const PROVENANCE_HEADERS = [
  'section',
  'product_slug',
  'product_name',
  'image',
  'source_recorded',
  'provenance',
  'alt',
  'alt_origin',
  'file_present',
] as const;

/**
 * CSV cell: quote when needed, and defuse leading formula characters.
 * A quoted value is still interpreted as a formula by Excel unless the text is
 * preceded by an apostrophe, so the prefix goes INSIDE the quotes.
 */
export function csvCell(value: string): string {
  let v = value ?? '';
  // Spreadsheet applications may ignore leading whitespace before a formula.
  if (/^[\u0000-\u0020\uFEFF]*[=+\-@]/.test(v)) v = `'${v}`;
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function toCsv(rows: ProvenanceRow[]): string {
  const lines = [PROVENANCE_HEADERS.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.section,
        r.productSlug,
        r.productName,
        r.image,
        r.sourceRaw,
        r.provenance,
        r.alt,
        r.altOrigin,
        r.filePresent,
      ]
        .map((v) => csvCell(String(v ?? '')))
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

function parseGallery(raw: unknown): string[] {
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object') return String((entry as any).url || (entry as any).src || '');
        return '';
      })
      .map((v) => v.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function pathIsInside(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/**
 * Check only site-local files beneath the configured roots. Resolve both the
 * root and candidate so traversal and symlinks cannot make this export probe
 * arbitrary files elsewhere on the host.
 */
export function fileState(
  image: string,
  roots: string[] = [path.join(process.cwd(), 'public'), path.join(process.cwd(), 'storage')],
  uploadRoot?: string,
): 'yes' | 'no' | 'remote' {
  if (/^(?:https?:)?\/\//i.test(image) || /^data:/i.test(image) || /^[a-z][a-z0-9+.-]*:/i.test(image)) {
    return 'remote';
  }
  if (!image || image.includes(String.fromCharCode(92)) || image.includes(String.fromCharCode(0))) return 'no';

  // Uploaded media is served as /api/uploads/<leaf> from the same persistent
  // directory used by the upload route, not from public/ or storage/.
  if (image.startsWith('/api/uploads/')) {
    const match = image.match(/^\/api\/uploads\/([A-Za-z0-9._-]+)$/);
    if (!match) return 'no';
    let root: string;
    try {
      root = fs.realpathSync(uploadRoot ?? resolveMediaStorage().dir);
    } catch {
      return 'no';
    }
    const candidate = path.resolve(root, match[1]);
    if (!pathIsInside(candidate, root)) return 'no';
    try {
      const realCandidate = fs.realpathSync(candidate);
      return pathIsInside(realCandidate, root) && fs.statSync(realCandidate).isFile() ? 'yes' : 'no';
    } catch {
      return 'no';
    }
  }

  const relativePath = image.replace(/^\/+/, '');
  if (!relativePath) return 'no';

  for (const root of roots) {
    try {
      const realRoot = fs.realpathSync(root);
      const candidate = path.resolve(realRoot, relativePath);
      if (!pathIsInside(candidate, realRoot)) continue;

      const realCandidate = fs.realpathSync(candidate);
      if (!pathIsInside(realCandidate, realRoot)) continue;
      if (fs.statSync(realCandidate).isFile()) return 'yes';
    } catch {
      // Missing, inaccessible, or external symlink target: never probe further.
    }
  }
  return 'no';
}

export function buildProvenanceRows(): ProvenanceRow[] {
  const db = getDb();
  const rows: ProvenanceRow[] = [];

  const products = db
    .prepare(`SELECT id, slug, name, primary_image, gallery_images, image_alt, image_source FROM products`)
    .all() as Array<{
    id: string;
    slug: string;
    name: string;
    primary_image: string | null;
    gallery_images: string | null;
    image_alt: string | null;
    image_source: string | null;
  }>;

  const push = (opts: {
    section: ProvenanceRow['section'];
    slug: string;
    name: string;
    image: string;
    sourceRaw: string;
    alt: string;
    fallbackAlt: string;
  }) => {
    const image = (opts.image || '').trim();
    if (!image) return;
    const authored = (opts.alt || '').trim();
    const fallback = (opts.fallbackAlt || '').trim();
    const alt = authored || fallback;
    const normalized = normalizeImageSource(opts.sourceRaw);
    rows.push({
      section: opts.section,
      productSlug: opts.slug,
      productName: opts.name,
      image,
      sourceRaw: (opts.sourceRaw || '').trim(),
      provenance: normalized === '' ? 'UNVERIFIED' : normalized,
      alt,
      altOrigin: authored ? 'authored' : fallback ? 'product-name fallback' : 'empty',
      filePresent: fileState(image),
    });
  };

  for (const p of products) {
    push({
      section: 'products',
      slug: p.slug,
      name: p.name,
      image: p.primary_image || '',
      sourceRaw: p.image_source || '',
      alt: p.image_alt || '',
      fallbackAlt: p.name,
    });
    for (const galleryImage of parseGallery(p.gallery_images)) {
      push({
        section: 'products',
        slug: p.slug,
        name: p.name,
        image: galleryImage,
        sourceRaw: p.image_source || '',
        alt: p.image_alt || '',
        fallbackAlt: p.name,
      });
    }
  }

  try {
    const extra = db
      .prepare(
        `SELECT pi.url, pi.alt_text, pr.slug, pr.name, pr.image_source
           FROM product_images pi LEFT JOIN products pr ON pr.id = pi.product_id
          ORDER BY pr.slug, pi.sort_order`,
      )
      .all() as Array<{
      url: string;
      alt_text: string | null;
      slug: string | null;
      name: string | null;
      image_source: string | null;
    }>;
    for (const row of extra) {
      push({
        section: 'product_images',
        slug: row.slug || '',
        name: row.name || '',
        image: row.url || '',
        sourceRaw: row.image_source || '',
        alt: row.alt_text || '',
        fallbackAlt: row.name || '',
      });
    }
  } catch { /* table absent in an older schema */ }

  try {
    const media = db.prepare(`SELECT url, alt_text, source, original_name FROM media ORDER BY created_at`).all() as Array<{
      url: string;
      alt_text: string | null;
      source: string | null;
      original_name: string | null;
    }>;
    for (const row of media) {
      push({
        section: 'media',
        slug: '',
        name: row.original_name || '',
        image: row.url || '',
        sourceRaw: row.source || '',
        alt: row.alt_text || '',
        fallbackAlt: '',
      });
    }
  } catch { /* source column not migrated yet */ }

  return rows;
}

export function buildProvenanceCsv(): ProvenanceCsv {
  try {
    const rows = buildProvenanceRows();
    return {
      csv: toCsv(rows),
      rows: rows.length,
      unverified: rows.filter((r) => r.provenance === 'UNVERIFIED').length,
      altFallbacks: rows.filter((r) => r.altOrigin === 'product-name fallback').length,
      missingFiles: rows.filter((r) => r.filePresent === 'no').length,
    };
  } catch (error) {
    return {
      csv: `${PROVENANCE_HEADERS.join(',')}\n`,
      rows: 0,
      unverified: 0,
      altFallbacks: 0,
      missingFiles: 0,
      error: error instanceof Error ? error.message : 'unknown database error',
    };
  }
}
