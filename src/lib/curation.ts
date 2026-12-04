/**
 * THE CURATION DRAFT (owner, 2026-12-04).
 *
 * "keep products which make me money and remove unnecessary products" — with
 * the honest constraint that there is no ratings data anywhere and no sales
 * history yet (28 affiliate clicks in total). So the draft ranks on the only
 * evidence that exists:
 *
 *   - the supplier's own ranking rails (see supplier-rank.ts) — does ChicMe put
 *     this product in a best-seller/trending list, and how high;
 *   - commission size — a €45 sale earns several times a €6 one at the same
 *     percentage, so price tier is a tie-breaker, never the reason to keep;
 *   - uniqueness — 1,539 rows contain many colourways and re-listings of the
 *     same style; a shop that shows the same dress nine times converts worse
 *     than one that shows it once;
 *   - completeness — photos and copy, which the catalogue now has.
 *
 * The decision is deliberately conservative: a product is kept only if the
 * SUPPLIER ranks it somewhere. Everything else is "no evidence of demand", not
 * "bad" — and the owner sees that wording, because a draft that pretends to
 * know more than it does is worse than no draft.
 */

export type CurationRow = {
  id: string;
  slug: string;
  name: string;
  category: string | null;
  price: number | null;
  currency: string | null;
  primary_image: string | null;
  gallery_images: string | null;
  global_affiliate_url: string | null;
  why_we_recommend: string | null;
};

export type SignalRow = { product_id: string; rail: string; rank: number };

/**
 * Marketplaces whose demand signals we can actually read (supplier-rank.ts).
 *
 * STANDING RULE (owner, 2026-12-04: "for all upcoming products, brands,
 * marketplaces you have to do the same thing"): the same curation runs on
 * everything that arrives. But a marketplace with NO readable ranking is a
 * marketplace we know nothing about — and "we know nothing" is not evidence of
 * a bad product. Those rows are KEPT and labelled, never deleted, until a
 * ranking source exists for them. Deleting on absence of data would quietly
 * wipe every future brand on its first import.
 */
export const RANKED_MARKET_HOSTS = new Set(['www.chicme.com', 'chicme.com']);

/** The supplier behind a row, from the deeplink it stores. */
export function supplierHostOf(affiliateUrl: string | null): string {
  try {
    const url = new URL(String(affiliateUrl || ''));
    const ulp = url.searchParams.get('ulp');
    const target = new URL(ulp || url.toString());
    return target.hostname.toLowerCase();
  } catch {
    return '';
  }
}

export type Decision = {
  id: string;
  slug: string;
  name: string;
  category: string;
  handle: string;
  price: number | null;
  images: number;
  rails: string;
  bestRail: string;
  bestRank: number | null;
  percentile: number;
  score: number;
  decision: 'keep' | 'drop';
  duplicateOf: string;
  reason: string;
};

export type CurationReport = {
  decisions: Decision[];
  summary: {
    total: number;
    keep: number;
    drop: number;
    ranked: number;
    unranked: number;
    duplicates: number;
    byCategory: Array<{ category: string; keep: number; total: number }>;
  };
};

/** Words that describe a variant, not a style: they must not split a cluster. */
const VARIANT_WORDS = new Set([
  'black', 'white', 'red', 'blue', 'pink', 'beige', 'brown', 'grey', 'gray', 'green', 'khaki',
  'purple', 'yellow', 'orange', 'navy', 'wine', 'rose', 'gold', 'silver', 'multicolor', 'multicolour',
  'apricot', 'coffee', 'champagne', 'ivory', 'burgundy', 'army', 'dark', 'light', 'plus', 'size',
  's', 'm', 'l', 'xl', 'xxl', 'xxxl', '2xl', '3xl',
]);

/** A style fingerprint: enough to collapse colourways and re-listings. */
export function styleKey(name: string): string {
  const words = String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !VARIANT_WORDS.has(w));
  return words.slice(0, 6).join(' ');
}

function imagesOn(row: CurationRow): number {
  const primary = row.primary_image ? 1 : 0;
  if (!row.gallery_images) return primary;
  try {
    const gallery = JSON.parse(row.gallery_images);
    return primary + (Array.isArray(gallery) ? gallery.filter(Boolean).length : 0);
  } catch {
    return primary;
  }
}

function handleOf(affiliateUrl: string | null): string {
  const match = /\/products\/([A-Za-z0-9][A-Za-z0-9-]*)/.exec(String(affiliateUrl || ''));
  return match ? match[1] : '';
}

/**
 * Build the draft. Pure: rows in, decisions out — so the ranking rules can be
 * tested without a database, a supplier or a network.
 */
export function buildCuration(rows: CurationRow[], signals: SignalRow[]): CurationReport {
  // How deep a rail runs tells us how much a position in it is worth. Measured
  // on what we can see (the deepest match), never guessed.
  const railDepth = new Map<string, number>();
  for (const signal of signals) {
    railDepth.set(signal.rail, Math.max(railDepth.get(signal.rail) ?? 0, signal.rank));
  }
  const byProduct = new Map<string, SignalRow[]>();
  for (const signal of signals) {
    const list = byProduct.get(signal.product_id) ?? [];
    list.push(signal);
    byProduct.set(signal.product_id, list);
  }

  const scored = rows.map((row) => {
    const own = (byProduct.get(row.id) ?? []).sort((a, b) => a.rank - b.rank);
    const depth = own.length ? Math.max(...own.map((s) => railDepth.get(s.rail) ?? s.rank)) : 0;
    // Percentile of the BEST (deepest-in-the-list means weakest) position:
    // #1 of 181 scores 1.0, #181 of 181 scores 0.
    const best = own[0];
    const percentile = best ? 1 - (best.rank - 1) / Math.max(1, railDepth.get(best.rail) ?? best.rank) : 0;
    const price = row.price && row.price > 0 ? row.price : null;
    const images = imagesOn(row);
    const priceTier = price === null ? 0 : price >= 40 ? 10 : price >= 25 ? 6 : price >= 15 ? 3 : price >= 10 ? 0 : -8;

    const score =
      Math.round(percentile * 100) +
      priceTier +
      (images >= 4 ? 6 : images <= 1 ? -6 : 0) +
      (String(row.why_we_recommend || '').trim() ? 4 : 0) +
      Math.min(6, Math.max(0, own.length - 1) * 2); // more rails = more evidence

    const host = supplierHostOf(row.global_affiliate_url);
    const marketKnown = RANKED_MARKET_HOSTS.has(host);
    const reasons: string[] = [];
    if (best) reasons.push(`ranked #${best.rank} in "${best.rail}" (${Math.round(percentile * 100)}th pct)`);
    else if (marketKnown) reasons.push('no evidence of demand — the supplier ranks it in no best-seller or trending list');
    else {
      reasons.push(
        `kept: no ranking source for ${host || 'this marketplace'} yet — not dropped without evidence (the same curation runs once one exists)`,
      );
    }
    if (price === null) reasons.push('no price');
    else if (price < 10) reasons.push(`€${price.toFixed(2)} — too small a basket to earn from`);
    if (images <= 1) reasons.push('one photo');
    if (own.length > 1) reasons.push(`${own.length} rankings`);

    return {
      row,
      own,
      best,
      percentile,
      score,
      price,
      images,
      marketKnown,
      reason: reasons.join('; '),
      styleKey: styleKey(row.name),
    };
  });

  // One survivor per style: the best-scoring row keeps the slot, the rest are
  // duplicates — an operator should not have to look at nine colourways of one
  // dress to decide which nine to delete.
  const keepByStyle = new Map<string, (typeof scored)[number]>();
  for (const item of scored) {
    const current = keepByStyle.get(item.styleKey);
    if (!current || item.score > current.score) keepByStyle.set(item.styleKey, item);
  }

  const decisions: Decision[] = scored.map((item) => {
    const champion = keepByStyle.get(item.styleKey);
    const duplicate = champion && champion.row.id !== item.row.id;
    // An unrankable marketplace is kept whole: see RANKED_MARKET_HOSTS.
    const eligible = item.marketKnown
      ? Boolean(item.best) && item.price !== null && item.price >= 10 && !duplicate
      : !duplicate && item.price !== null && item.price >= 10;
    return {
      id: item.row.id,
      slug: item.row.slug,
      name: item.row.name,
      category: item.row.category || '',
      handle: handleOf(item.row.global_affiliate_url),
      price: item.price,
      images: item.images,
      rails: item.own.map((s) => `${s.rail}#${s.rank}`).join(' '),
      bestRail: item.best?.rail ?? '',
      bestRank: item.best?.rank ?? null,
      percentile: Math.round(item.percentile * 100),
      score: item.score,
      decision: eligible ? 'keep' : 'drop',
      duplicateOf: duplicate && champion ? champion.row.slug : '',
      reason: duplicate && champion ? `same style as ${champion.row.slug} (better evidence or price)` : item.reason,
    };
  });

  decisions.sort((a, b) => {
    if (a.decision !== b.decision) return a.decision === 'keep' ? -1 : 1;
    return b.score - a.score;
  });

  const categories = new Map<string, { keep: number; total: number }>();
  for (const decision of decisions) {
    const entry = categories.get(decision.category) ?? { keep: 0, total: 0 };
    entry.total += 1;
    if (decision.decision === 'keep') entry.keep += 1;
    categories.set(decision.category, entry);
  }

  return {
    decisions,
    summary: {
      total: decisions.length,
      keep: decisions.filter((d) => d.decision === 'keep').length,
      drop: decisions.filter((d) => d.decision === 'drop').length,
      ranked: decisions.filter((d) => d.bestRank !== null).length,
      unranked: decisions.filter((d) => d.bestRank === null).length,
      duplicates: decisions.filter((d) => Boolean(d.duplicateOf)).length,
      byCategory: [...categories.entries()]
        .map(([category, value]) => ({ category, ...value }))
        .sort((a, b) => b.keep - a.keep),
    },
  };
}

const CSV_COLUMNS: Array<[string, (d: Decision) => string]> = [
  ['decision', (d) => d.decision],
  ['score', (d) => String(d.score)],
  ['name', (d) => d.name],
  ['slug', (d) => d.slug],
  ['supplier_handle', (d) => d.handle],
  ['price', (d) => (d.price === null ? '' : d.price.toFixed(2))],
  ['category', (d) => d.category],
  ['photos', (d) => String(d.images)],
  ['best_rail', (d) => d.bestRail],
  ['best_rank', (d) => (d.bestRank === null ? '' : String(d.bestRank))],
  ['percentile', (d) => String(d.percentile)],
  ['all_rails', (d) => d.rails],
  ['duplicate_of', (d) => d.duplicateOf],
  ['reason', (d) => d.reason],
];

function cell(value: string): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The draft as a CSV the owner can open in a spreadsheet. */
export function curationCsv(report: CurationReport): string {
  const head = CSV_COLUMNS.map(([name]) => name).join(',');
  const body = report.decisions.map((d) => CSV_COLUMNS.map(([, get]) => cell(get(d))).join(','));
  return [head, ...body].join('\n');
}
