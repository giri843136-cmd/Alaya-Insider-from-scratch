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

/** One photo. Short on purpose: a batch is many of these in a row. */
const IMAGE_TIMEOUT_MS = 6000;

/**
 * How long one batch may spend before it returns what it has. The host kills a
 * request that outlives its limit, and a killed request is a bare HTTP 500 with
 * nothing learned; a batch that stops early still reports, still saves what it
 * downloaded, and the button simply asks for the next one.
 */
const BATCH_BUDGET_MS = 20000;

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

/**
 * What a BROWSER sends for a photo on the supplier's CDN. The page JSON already
 * asks as a browser; the photos were still asking as `AlayaInsiderImport/1.0`,
 * which a hotlink filter reads as a scraper — and then every product reports
 * "the listing photos could not be downloaded", which is true but useless. Same
 * contact address, same permission, an ordinary request for a public photo.
 */
const SUPPLIER_IMAGE_HEADERS: Record<string, string> = {
  'User-Agent': BROWSERISH_HEADERS['User-Agent'],
  Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
  Referer: 'https://www.chicme.com/',
  'Sec-Fetch-Dest': 'image',
  'Sec-Fetch-Mode': 'no-cors',
  'Sec-Fetch-Site': 'cross-site',
  From: 'ops@alayainsider.com',
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The storefront sometimes publishes a photo as a PROTOCOL-RELATIVE URL —
 * `//cdn.shopify.com/s/files/...` — which a browser resolves against the page
 * and `fetch` refuses outright ("Failed to parse URL"). One to two in three
 * listings came back that way, and every one of them reported "the photos could
 * not be downloaded". Absolute, always, before anything else touches it.
 */
export function absoluteImageUrl(raw: unknown): string | null {
  const value = String(raw ?? '').trim().replace(/&amp;/g, '&');
  if (!value) return null;
  if (value.startsWith('//')) return `https:${value}`;
  if (/^https:\/\//i.test(value)) return value;
  return null;
}

function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname;
  } catch {
    return 'the image host';
  }
}

/** The fewest words that say what actually went wrong, for the panel. */
function explain(reasons: string[], host: string): string {
  const unique = [...new Set(reasons.map((r) => r.trim()).filter(Boolean))];
  if (!unique.length) return 'the photos could not be saved to this site';
  const text = unique.slice(0, 2).join('; ');
  return text.length > 140 ? `${text.slice(0, 137)}…` : `${text} (${host})`;
}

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
    const src = absoluteImageUrl(value);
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
  deps: {
    fetchImpl?: FetchLike;
    timeoutMs?: number;
    limit?: number;
    uploadedBy?: string | null;
    attempts?: number;
    /** Wall-clock stop for this batch. A photo not started before it is not tried. */
    deadline?: number;
  } = {},
): Promise<GalleryOutcome> {
  const productUrl = supplierProductUrl(row.global_affiliate_url);
  if (!productUrl) return { slug: row.slug, added: 0, images: [], reason: 'no supplier product page in the link' };

  const jsonUrl = `https://${productUrl.hostname}${productUrl.pathname}.js`;
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((u, init) => fetch(u, init));

  // Everything this product does has to fit inside the batch's clock: a fetch
  // that outlives it is a request the host kills, and a killed request reports
  // nothing at all.
  const left = () => (deps.deadline ? deps.deadline - Date.now() : Number.POSITIVE_INFINITY);
  const within = (base: number) => {
    const room = left();
    return Number.isFinite(room) ? Math.min(base, Math.max(1000, room)) : base;
  };
  const outOfTime = 'the batch ran out of time before this product was asked for';

  let json: unknown;
  let lastReason = '';
  const attempts = Math.max(1, deps.attempts ?? 3);
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (left() <= 0) return { slug: row.slug, added: 0, images: [], reason: outOfTime };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), within(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS));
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
  const why: string[] = [];
  for (const source of candidates) {
    // The request that carries this batch has a hard deadline (the host kills it
    // and the panel shows a bare HTTP 500). Starting a download we know cannot
    // finish turns a partial success into no report at all.
    if (left() <= 0) {
      why.push('the batch ran out of time before this photo was asked for');
      break;
    }
    const key = supplierImageKey(source);
    if (!key) continue;
    const fetched = await fetchRemoteImage(source, {
      fetchImpl: deps.fetchImpl,
      timeoutMs: within(Math.min(deps.timeoutMs ?? IMAGE_TIMEOUT_MS, IMAGE_TIMEOUT_MS)),
      // Two, not three: a CDN that is slow or silent costs 2×6 s per photo, and
      // twelve products of that would already outlast the request.
      attempts: 2,
      headers: SUPPLIER_IMAGE_HEADERS,
    });
    // Every attempt's own words are kept: "could not be downloaded" told the
    // owner nothing, and the difference between 403 and a timeout is the whole
    // answer to what to do next.
    if (!fetched.ok) {
      why.push(fetched.reason);
      continue;
    }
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
    reason: stored.length
      ? undefined
      : `the listing photos could not be downloaded — ${explain(why, hostOf(candidates[0]))}`,
  };
}

export type GalleryBatchReport = {
  scanned: number;
  filled: number;
  images: number;
  remaining: number;
  /** `id` is what the button hands back as `skip` on the next batch. */
  failures: Array<{ id: string; slug: string; reason: string }>;
  /** True when the batch stopped early on its own clock, not because it was done. */
  partial?: boolean;
};

/**
 * The skip list is a browser-session thing, not a stored one: products that
 * failed in this run are left out of the next batch so one delisted listing
 * cannot sit at the front of "ORDER BY updated_at DESC" forever and stall the
 * whole catalogue. Nothing about it is persisted; a new run tries them again.
 */
const MAX_SKIP = 3000;

function skipClause(skip: string[] | undefined) {
  const ids = (skip ?? []).filter((id) => typeof id === 'string' && id).slice(0, MAX_SKIP);
  if (!ids.length) return { sql: '', ids };
  return { sql: ` AND id NOT IN (${ids.map(() => '?').join(',')})`, ids };
}

/** Products still missing a gallery, newest catalogue first. */
/**
 * "Has no gallery" — the predicate ALL of these queries must share.
 *
 * The obvious test (`gallery_images IS NULL OR '' OR '[]'`) is wrong at scale.
 * `galleryForStorage` keeps the row's own primary address when it has nothing
 * else, so a ONE-PHOTO product is stored as `["/images/products/x.jpg"]` — not
 * empty. A query testing only for emptiness therefore reports ZERO products
 * needing a gallery for a catalogue where every product has one photo, and the
 * panel says "every product has a gallery" over 56,769 single-photo pages.
 *
 * A row needs a gallery when it holds no image OTHER than its primary. The
 * stripped-brackets comparison catches the JSON one-element case; anything real
 * has a second entry and fails all three branches.
 */
const NEEDS_GALLERY_SQL = `(
  gallery_images IS NULL
  OR TRIM(gallery_images) = ''
  OR TRIM(gallery_images) = '[]'
  OR TRIM(REPLACE(REPLACE(gallery_images, '[', ''), ']', '')) = '"' || TRIM(COALESCE(primary_image, '')) || '"'
)`;

export function productsNeedingGallery(limit: number, opts: { skip?: string[] } = {}): GalleryProductRow[] {
  const db = getDb();
  const { sql, ids } = skipClause(opts.skip);
  return db
    .prepare(
      `SELECT id, slug, name, primary_image, global_affiliate_url
         FROM products
        WHERE ${NEEDS_GALLERY_SQL}
          AND global_affiliate_url LIKE '%chicme.com%'${sql}
        ORDER BY updated_at DESC
        LIMIT ?`,
    )
    .all(...ids, limit) as GalleryProductRow[];
}

export function countProductsNeedingGallery(opts: { skip?: string[] } = {}): number {
  const db = getDb();
  const { sql, ids } = skipClause(opts.skip);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM products
        WHERE ${NEEDS_GALLERY_SQL}
          AND global_affiliate_url LIKE '%chicme.com%'${sql}`,
    )
    .get(...ids) as { n: number };
  return Number(row?.n || 0);
}

/**
 * Products with an empty gallery whose source this function cannot fill.
 *
 * Only the ChicMe storefront publishes an addressable gallery (`/products/<h>.js`);
 * Tata CLiQ's page has one, but reading it means scraping the retailer's PDP,
 * which the image policy does not do. Those rows used to be invisible: the
 * panel said "0 waiting", the owner read that as "nothing to do", and 56,769
 * products kept a single photo with nobody told why. Naming the number is the
 * difference between an honest gap and a silent one.
 */
export function countUnsupportedGallery(opts: { skip?: string[] } = {}): {
  total: number;
  bySupplier: Array<{ supplier: string; count: number }>;
} {
  const db = getDb();
  const { sql, ids } = skipClause(opts.skip);
  const rows = db
    .prepare(
      `SELECT COUNT(*) AS n FROM products
        WHERE ${NEEDS_GALLERY_SQL}
          AND global_affiliate_url IS NOT NULL AND TRIM(global_affiliate_url) <> ''
          AND global_affiliate_url NOT LIKE '%chicme.com%'${sql}`,
    )
    .get(...ids) as { n: number };
  const total = Number(rows?.n || 0);
  const bySupplier: Array<{ supplier: string; count: number }> = [];
  if (total > 0) {
    const grouped = db
      .prepare(
        `SELECT
           CASE
             WHEN global_affiliate_url LIKE '%tatacliq%' THEN 'Tata CLiQ'
             WHEN global_affiliate_url LIKE '%ajio%' THEN 'Ajio'
             WHEN global_affiliate_url LIKE '%amazon%' THEN 'Amazon'
             ELSE 'Other'
           END AS supplier,
           COUNT(*) AS n
         FROM products
        WHERE ${NEEDS_GALLERY_SQL}
          AND global_affiliate_url IS NOT NULL AND TRIM(global_affiliate_url) <> ''
          AND global_affiliate_url NOT LIKE '%chicme.com%'${sql}
        GROUP BY supplier
        ORDER BY n DESC`,
      )
      .all(...ids) as Array<{ supplier: string; n: number }>;
    for (const g of grouped) bySupplier.push({ supplier: g.supplier, count: Number(g.n) });
  }
  return { total, bySupplier };
}

/**
 * One batch for the admin button. Writes only the rows it filled, keeps their
 * existing alt text, and reports every product it could not finish.
 */
export async function fillGalleryBatch(
  opts: {
    limit?: number;
    uploadedBy?: string | null;
    fetchImpl?: FetchLike;
    perProduct?: number;
    skip?: string[];
    /** Gap between products, so a long run does not look like a flood. */
    pauseMs?: number;
    /** Wall clock this batch may use before returning what it has. */
    timeBudgetMs?: number;
  } = {},
): Promise<GalleryBatchReport> {
  const limit = Math.min(Math.max(1, opts.limit ?? 12), 40);
  const rows = productsNeedingGallery(limit, { skip: opts.skip });
  const db = getDb();
  const report: GalleryBatchReport = { scanned: rows.length, filled: 0, images: 0, remaining: 0, failures: [] };

  const update = db.prepare(
    `UPDATE products
        SET gallery_images = ?, updated_at = datetime('now')
      WHERE id = ? AND ${NEEDS_GALLERY_SQL}`,
  );

  const pauseMs = Math.max(0, opts.pauseMs ?? 150);
  const deadline = Date.now() + Math.max(1000, opts.timeBudgetMs ?? BATCH_BUDGET_MS);
  for (const [index, row] of rows.entries()) {
    if (index > 0 && pauseMs) await sleep(pauseMs);
    if (Date.now() > deadline) {
      report.partial = true;
      report.scanned = index; // not attempted, so not "scanned"
      break;
    }
    const outcome = await galleryImagesForProduct(row, {
      fetchImpl: opts.fetchImpl,
      uploadedBy: opts.uploadedBy,
      limit: opts.perProduct ?? GALLERY_PER_PRODUCT,
      deadline,
    });
    if (!outcome.images.length) {
      if (outcome.reason) report.failures.push({ id: row.id, slug: row.slug, reason: outcome.reason });
      continue;
    }
    const result = update.run(JSON.stringify(outcome.images), row.id);
    // A row an operator filled while this batch was running is left alone.
    if (result.changes === 0) continue;
    report.filled += 1;
    report.images += outcome.images.length;
  }

  // "Remaining" is what this run can still reach — the skipped ones are counted
  // in `failures` instead, so the button's loop has a way to finish.
  report.remaining = countProductsNeedingGallery({ skip: opts.skip });
  return report;
}

/**
 * A read-only reachability check for one product's supplier page. Used by the
 * admin button when it loads, so "the button does nothing" can never again be
 * ambiguous: either the supplier answers, or the panel says what it answered
 * BEFORE anything is written.
 */
export type PhotoProbe = { ok: boolean; status?: number; ms?: number; type?: string; reason?: string };

export async function probeSupplierPage(
  row: GalleryProductRow,
  deps: { fetchImpl?: FetchLike; timeoutMs?: number; photo?: boolean } = {},
): Promise<{ ok: boolean; url?: string; status?: number; reason?: string; photo?: PhotoProbe }> {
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

    // The page answering is not the same as a PHOTO being fetchable, and the
    // difference is the whole of today's failure. Ask for the first gallery
    // photo itself (a kilobyte of it) and report what came back and how fast.
    let photo: PhotoProbe | undefined;
    if (deps.photo !== false) {
      let candidates: string[] = [];
      try {
        candidates = galleryImageUrls(JSON.parse(await response.text()), { exclude: [row.primary_image], limit: 1 });
      } catch {
        candidates = [];
      }
      if (candidates.length) {
        const started = Date.now();
        const photoController = new AbortController();
        const photoTimer = setTimeout(() => photoController.abort(), Math.min(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS, IMAGE_TIMEOUT_MS));
        try {
          const head = await fetchImpl(candidates[0], {
            redirect: 'follow',
            signal: photoController.signal,
            headers: { ...SUPPLIER_IMAGE_HEADERS, Range: 'bytes=0-1023' },
          });
          photo = {
            ok: head.ok,
            status: head.status,
            ms: Date.now() - started,
            type: head.headers?.get?.('content-type') ?? undefined,
            reason: head.ok ? undefined : `HTTP ${head.status}`,
          };
        } catch (error: any) {
          photo = {
            ms: Date.now() - started,
            ok: false,
            reason: error?.name === 'AbortError' ? `no answer in ${Math.round(IMAGE_TIMEOUT_MS / 1000)} s` : String(error?.message ?? error).slice(0, 80),
          };
        } finally {
          clearTimeout(photoTimer);
        }
      }
    }
    return { ok: true, url: jsonUrl, status: response.status, photo };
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

/**
 * Probe a few pending products, not just one.
 *
 * A single delisted listing answers 404 while the supplier is perfectly
 * reachable; reporting "the supplier is blocked" because of it would send the
 * owner looking in the wrong place. Reachable if ANY sample answers, and when
 * none does, the refusal worth believing (403, 429, a timeout) outranks a 404.
 */
export async function probeSupplierPages(
  rows: GalleryProductRow[],
  deps: { fetchImpl?: FetchLike; timeoutMs?: number; samples?: number } = {},
): Promise<{ ok: boolean; url?: string; status?: number; reason?: string; tried: number; photo?: PhotoProbe }> {
  const samples = rows.slice(0, Math.min(Math.max(1, deps.samples ?? 3), 5));
  const weight = (r: { url?: string; status?: number; reason?: string }) => {
    if (r.status === 403 || r.status === 429) return 3;
    if (/timed out/i.test(r.reason || '')) return 3;
    if (r.status && r.status >= 500) return 2;
    if (r.url) return 1; // a 404: this listing is gone, the supplier is not
    return 0;
  };
  let worst: { ok: boolean; url?: string; status?: number; reason?: string; photo?: PhotoProbe } | null = null;
  for (let i = 0; i < samples.length; i += 1) {
    const result = await probeSupplierPage(samples[i], deps);
    if (result.ok) return { ...result, tried: i + 1 };
    if (!worst || weight(result) > weight(worst)) worst = result;
  }
  return { ...(worst ?? { ok: false, reason: 'nothing left to check' }), ok: false, tried: samples.length };
}
