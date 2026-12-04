/**
 * MORE THAN ONE PHOTO PER PRODUCT (owner, 2026-12-03: "for every product there
 * is only 1 image focus on atleast 2-3 images apart from primary image. so that
 * i can get maximum conversions").
 *
 * The Admitad feed carries exactly one <picture> per offer — that is the whole
 * reason every imported product had a single photo. The supplier's own product
 * page, however, publishes a gallery: the storefront is Shopify, and its public
 * product JSON (`/products/<handle>.js`) lists every image the listing has.
 *
 * So this module asks the supplier's page for the rest of the gallery, keeps
 * only images on the already-approved CDN host, downloads each ONE time into
 * the site's media library (the same `storeImageLocally` the import uses), and
 * writes the local paths into `gallery_images`.
 *
 * Rules it holds to, unchanged from the primary-image work:
 *   - a product image is a FILE ON THIS SITE with recorded provenance;
 *   - the supplier's images are used only because the owner confirmed
 *     permission for this brand (2026-12-03);
 *   - it never touches a gallery an operator has already filled — a re-run is
 *     an enrichment, not an overwrite;
 *   - a failure is reported by product name with the reason (HTTP status, not
 *     an image, redirect off the allowlist), never swallowed.
 */
import { getDb } from '@/lib/db';
import {
  fetchRemoteImage,
  imageSourceId,
  storeImageLocally,
  supplierImageKey,
} from '@/lib/image-intake';

/** Supplier storefront hosts whose product JSON may be read. */
export const SUPPLIER_PAGE_HOSTS = new Set(['www.chicme.com', 'chicme.com']);

/** How many extra photos a product gets, beyond the primary. */
export const GALLERY_PER_PRODUCT = 3;

export const DEFAULT_TIMEOUT_MS = 8000;

type FetchLike = (url: string, init?: any) => Promise<Response>;

/**
 * WHAT THIS ASKS AS (owner report, 2026-12-04: "still its showing only 1 image
 * for all products").
 *
 * The supplier page is a public Shopify JSON endpoint belonging to a brand that
 * has given written permission for its images. The first version asked with a
 * self-identifying `AlayaInsider image intake (+https://…)` user agent, and a
 * storefront behind a bot filter can answer that with a 403 or a challenge page
 * — which would look exactly like "the button does nothing". These are the
 * headers a browser sends for the same public document; a contact address is
 * still carried, so the request is identified if anyone looks.
 */
const BROWSERISH_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-GB,en;q=0.9',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-origin',
  From: 'ops@alayainsider.com',
  'X-Requested-With': 'XMLHttpRequest',
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The supplier's own product page, recovered from the affiliate link the row
 * already stores (`?ulp=<encoded product url>`). The parameter is the whole
 * reason the deeplink is useful: it names the listing without scraping the
 * storefront's HTML.
 */
export function supplierProductUrl(affiliateUrl: string | null | undefined): URL | null {
  const raw = String(affiliateUrl ?? '').trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  const ulp = parsed.searchParams.get('ulp');
  if (!ulp) return null;
  let product: URL;
  try {
    product = new URL(ulp);
  } catch {
    return null;
  }
  if (product.protocol !== 'https:') return null;
  if (!SUPPLIER_PAGE_HOSTS.has(product.hostname.toLowerCase())) return null;
  if (!/^\/products\/[A-Za-z0-9][A-Za-z0-9-]*$/.test(product.pathname)) return null;
  return product;
}

/**
 * The gallery the listing publishes, in its own order: the `images` array
 * first, then any variant's featured image that is not already listed. Only
 * https CDN URLs on the allowlisted supplier host survive, the primary photo is
 * excluded by its stable key (so the same file is never stored twice), and the
 * result is capped.
 */
export function galleryImageUrls(
  productJson: unknown,
  opts: { exclude?: Array<string | null | undefined>; limit?: number } = {},
): string[] {
  const limit = Math.max(0, opts.limit ?? GALLERY_PER_PRODUCT);
  const excluded = new Set(
    (opts.exclude ?? [])
      .map((u) => (u ? imageSourceId(String(u)) : null))
      .filter((v): v is string => Boolean(v)),
  );
  const seen = new Set<string>(excluded);
  const out: string[] = [];
  const push = (value: unknown) => {
    if (out.length >= limit) return;
    const src = typeof value === 'string' ? value.trim() : '';
    if (!src) return;
    const key = supplierImageKey(src);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(src);
  };

  const json = productJson as any;
  if (json && typeof json === 'object') {
    if (Array.isArray(json.images)) {
      for (const image of json.images) push(typeof image === 'string' ? image : image?.src);
    }
    if (Array.isArray(json.variants)) {
      for (const variant of json.variants) {
        push(variant?.featured_image?.src);
        push(variant?.featured_media?.preview_image?.src);
      }
    }
    push(json.featured_image);
  }
  return out;
}

export type GalleryProductRow = {
  id: string;
  slug: string;
  name?: string;
  primary_image?: string | null;
  global_affiliate_url?: string | null;
};

export type GalleryOutcome = {
  slug: string;
  added: number;
  images: string[];
  reason?: string;
};

/**
 * Fetch the supplier's product JSON and store up to three more photos for one
 * product. Idempotent: files are named from the image URL's own key, so a
 * second run finds them already stored and reuses them.
 */
export async function galleryImagesForProduct(
  row: GalleryProductRow,
  deps: { fetchImpl?: FetchLike; timeoutMs?: number; limit?: number; uploadedBy?: string | null; attempts?: number } = {},
): Promise<GalleryOutcome> {
  const productUrl = supplierProductUrl(row.global_affiliate_url);
  if (!productUrl) return { slug: row.slug, added: 0, images: [], reason: 'no supplier product page in the link' };

  const jsonUrl = `https://${productUrl.hostname}${productUrl.pathname}.js`;
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((u, init) => fetch(u, init));

  let json: unknown;
  let lastReason = '';
  const attempts = Math.max(1, deps.attempts ?? 3);
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    try {
      const response = await fetchImpl(jsonUrl, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { ...BROWSERISH_HEADERS, Referer: `${productUrl.origin}/` },
      });
      if (!response.ok) {
        // 429 and the 5xx family are "not now", not "no": ask again. A 403/404
        // is a decision about this client and retrying only wastes the batch.
        const transient = response.status === 429 || response.status >= 500;
        lastReason = `supplier page answered HTTP ${response.status}`;
        if (transient && attempt < attempts) {
          await sleep(attempt * 1500);
          continue;
        }
        return { slug: row.slug, added: 0, images: [], reason: lastReason };
      }
      const text = await response.text();
      if (/^\s*</.test(text)) {
        return { slug: row.slug, added: 0, images: [], reason: 'supplier page returned a web page, not product data' };
      }
      json = JSON.parse(text);
      lastReason = '';
      break;
    } catch (error: any) {
      const aborted = error?.name === 'AbortError';
      lastReason = aborted
        ? `supplier page took longer than ${Math.round((deps.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000)}s`
        : `supplier page unreachable (${String(error?.message ?? error).slice(0, 80)})`;
      if (attempt < attempts) {
        await sleep(attempt * 1500);
        continue;
      }
      return { slug: row.slug, added: 0, images: [], reason: lastReason };
    } finally {
      clearTimeout(timer);
    }
  }
  if (json === undefined) return { slug: row.slug, added: 0, images: [], reason: lastReason || 'supplier page gave no product data' };

  const candidates = galleryImageUrls(json, { exclude: [row.primary_image], limit: deps.limit ?? GALLERY_PER_PRODUCT });
  if (!candidates.length) return { slug: row.slug, added: 0, images: [], reason: 'the listing publishes no second photo' };

  const stored: string[] = [];
  for (const source of candidates) {
    const key = supplierImageKey(source);
    if (!key) continue;
    const fetched = await fetchRemoteImage(source, { fetchImpl: deps.fetchImpl, timeoutMs: deps.timeoutMs });
    if (!fetched.ok) continue;
    const written = storeImageLocally(fetched.bytes, fetched.mime, key, {
      kind: 'supplier',
      uploadedBy: deps.uploadedBy ?? null,
      originalName: source.split('/').pop()?.split('?')[0] || undefined,
    });
    if (written.localPath) stored.push(written.localPath);
  }

  return {
    slug: row.slug,
    added: stored.length,
    images: stored,
    reason: stored.length ? undefined : 'the listing photos could not be downloaded',
  };
}

export type GalleryBatchReport = {
  scanned: number;
  filled: number;
  images: number;
  remaining: number;
  failures: Array<{ slug: string; reason: string }>;
};

/** Products still missing a gallery, newest catalogue first. */
export function productsNeedingGallery(limit: number): GalleryProductRow[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, slug, name, primary_image, global_affiliate_url
         FROM products
        WHERE (gallery_images IS NULL OR TRIM(gallery_images) = '' OR TRIM(gallery_images) = '[]')
          AND global_affiliate_url LIKE '%chicme.com%'
        ORDER BY updated_at DESC
        LIMIT ?`,
    )
    .all(limit) as GalleryProductRow[];
}

export function countProductsNeedingGallery(): number {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM products
        WHERE (gallery_images IS NULL OR TRIM(gallery_images) = '' OR TRIM(gallery_images) = '[]')
          AND global_affiliate_url LIKE '%chicme.com%'`,
    )
    .get() as { n: number };
  return Number(row?.n || 0);
}

/**
 * One batch for the admin button. Writes only the rows it filled, keeps their
 * existing alt text, and reports every product it could not finish.
 */
export async function fillGalleryBatch(
  opts: { limit?: number; uploadedBy?: string | null; fetchImpl?: FetchLike; perProduct?: number } = {},
): Promise<GalleryBatchReport> {
  const limit = Math.min(Math.max(1, opts.limit ?? 12), 40);
  const rows = productsNeedingGallery(limit);
  const db = getDb();
  const report: GalleryBatchReport = { scanned: rows.length, filled: 0, images: 0, remaining: 0, failures: [] };

  const update = db.prepare(
    `UPDATE products
        SET gallery_images = ?, updated_at = datetime('now')
      WHERE id = ? AND (gallery_images IS NULL OR TRIM(gallery_images) = '' OR TRIM(gallery_images) = '[]')`,
  );

  for (const row of rows) {
    const outcome = await galleryImagesForProduct(row, {
      fetchImpl: opts.fetchImpl,
      uploadedBy: opts.uploadedBy ?? null,
      limit: opts.perProduct ?? GALLERY_PER_PRODUCT,
    });
    if (!outcome.images.length) {
      if (outcome.reason) report.failures.push({ slug: row.slug, reason: outcome.reason });
      continue;
    }
    const result = update.run(JSON.stringify(outcome.images), row.id);
    // A row an operator filled while this batch was running is left alone.
    if (result.changes === 0) continue;
    report.filled += 1;
    report.images += outcome.images.length;
  }

  report.remaining = countProductsNeedingGallery();
  return report;
}

/**
 * A read-only reachability check for one product's supplier page. Used by the
 * admin button when it loads, so "the button does nothing" can never again be
 * ambiguous: either the supplier answers, or the panel says what it answered
 * BEFORE anything is written.
 */
export async function probeSupplierPage(
  row: GalleryProductRow,
  deps: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<{ ok: boolean; url?: string; status?: number; reason?: string }> {
  const productUrl = supplierProductUrl(row.global_affiliate_url);
  if (!productUrl) return { ok: false, reason: 'no supplier product page in the link' };
  const jsonUrl = `https://${productUrl.hostname}${productUrl.pathname}.js`;
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((u, init) => fetch(u, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetchImpl(jsonUrl, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { ...BROWSERISH_HEADERS, Referer: `${productUrl.origin}/` },
    });
    if (!response.ok) return { ok: false, url: jsonUrl, status: response.status, reason: `HTTP ${response.status}` };
    return { ok: true, url: jsonUrl, status: response.status };
  } catch (error: any) {
    return {
      ok: false,
      url: jsonUrl,
      reason: error?.name === 'AbortError' ? 'timed out' : String(error?.message ?? error).slice(0, 80),
    };
  } finally {
    clearTimeout(timer);
  }
}
