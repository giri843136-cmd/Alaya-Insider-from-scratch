/**
 * ADMITAD / ALIEXPRESS FEED → THE SITE'S IMPORT TEMPLATE (owner, 2026-12-02).
 *
 * The owner is approved for AliExpress WW in Admitad. Admitad hands out a feed
 * of tens of thousands of rows with its own column names, its own category ids
 * and CDN image URLs; this site's importer takes one strict schema, refuses
 * unknown categories, and refuses images that are not already on the site.
 * This module is the bridge, and it is deliberately blunt about the four
 * things a feed cannot give us:
 *
 *   1. PLACEMENT — Admitad's category ids mean nothing here. Every product is
 *      placed by the operator (`--department/--category/--subcategory`) or by a
 *      mapping file, and the categories must already exist on the site.
 *   2. IMAGES — a listing image is Program Content and must not be stored
 *      WITHOUT PERMISSION. By default no image URL from the feed is written
 *      anywhere near `primary_image`; the URLs go into a review sheet instead.
 *      When the brand has said yes in writing (owner, 2026-12-03: "you can use
 *      real images we have permission from this brand"), `supplierImages` emits
 *      the URL as a SOURCE plus `image_source=supplier-permissioned`, and the
 *      site's import copies the file into its own media library and stores the
 *      local path — so the recorded product still points at a file on this
 *      site, never at a CDN that can change or vanish.
 *   3. EDITORIAL — nothing here invents `why_we_recommend`, `pros`, `cons` or
 *      a verdict. Rows import as drafts and stay drafts until a human writes
 *      them.
 *   4. LINKS — only a deeplink pays. A row whose `url` is a raw
 *      aliexpress.com page is kept but named in the report, because importing
 *      it would create a product that earns nothing.
 *
 * Pure and dependency-free on purpose: the CLI (scripts/admitad-to-alaya-csv.mjs)
 * reads it through Node's type stripping, jest tests it directly, and nothing
 * in it reaches for the database.
 */

/** One row of the feed, keyed by the header cell as written (lower-cased). */
export type FeedRow = Record<string, string>;

export type Feed = {
  delimiter: string;
  header: string[];
  rows: FeedRow[];
  /**
   * YML/Yandex-market feeds put category NAMES in a shop-level dictionary and
   * only a hash ID on each offer (`<categoryId>152406fa2d</categoryId>`). The
   * converter resolves the id to the name, and keeps the dictionary here so
   * the operator can map names instead of hashes.
   */
  categories?: { id: string; name: string }[];
};

/** One title rule inside a bucket mapping (see `ConvertOptions.categoryMap`). */
export type PlacementRule = {
  /** Regex source, matched case-insensitively against the product name. */
  match?: string;
  /** "Department>Category>Subcategory", exactly as the site spells it. */
  to: string;
  /** One line an operator reads in the run report. */
  why?: string;
};

/** What the bridge needs to know that the feed cannot tell it. */
export type ConvertOptions = {
  /** Placement for every row without a mapping entry. Must already exist. */
  department?: string;
  category: string;
  subcategory?: string;
  /**
   * Their category text/ID → "Department>Category>Subcategory".
   *
   * A single key may also be an ARRAY of rules (see `placeByRule`), which is
   * how a bucket that holds different things gets different homes:
   *
   *   "Women > Personal Care > Face Care": [
   *     { match: "sunscreen|spf", to: "…>Sun Care & SPF", why: "an SPF is not a cleanser" },
   *     { to: "…>Cleansers & Makeup Removal" },
   *   ]
   *
   * Every entry carrying `match` is a title rule; at most one entry per bucket
   * may omit it, and it is the fallback. Written as data rather than code so
   * the mapping is reviewable in one file next to the campaign it belongs to.
   */
  categoryMap?: Record<string, string | PlacementRule[]>;
  network?: string;
  /** Force one brand for every row (single-brand campaigns like ChicMe). */
  brand?: string;
  storeLabel?: string;
  ctaLabel?: string;
  trackingId?: string;
  /** Stop after N written rows (a feed is 10k+ rows; curation is the point). */
  limit?: number;
  /** Keep rows whose `url` is missing. Off by default: no link, no product. */
  allowNoLink?: boolean;
  /**
   * The supplier has granted permission to use its listing images (owner,
   * 2026-12-03: "you can use real images we have permission from this brand").
   * With this set, each row carries `primary_image` = the supplier URL and
   * `image_source` = 'supplier-permissioned'; the site's import then downloads
   * the file ONCE into its own media library and rewrites the cell to a local
   * path (src/lib/image-intake.ts). Without it no image column is emitted at
   * all — the default stays "no supplier image is ever stored".
   */
  supplierImages?: boolean;
  /**
   * The publisher's deeplink base, e.g.
   *   https://rzekl.com/g/1e8d11449455b15ccae616525dc3e8/
   * Many feeds carry the store page in `url` and expect the publisher to wrap
   * it. With a template, every raw store URL becomes a link that pays:
   *   {url}  substituted if the template has a placeholder, otherwise
   *   ?ulp=<encoded url> (or &ulp= when the base already has a query).
   */
  deeplinkTemplate?: string;
  /**
   * MARKETPLACE SYNC (owner, 2026-12-10): the marketplace slug the hourly sync
   * tracks every converted row against ('ajio'). Emitted as `sync_source`, so a
   * row converted from a campaign feed keeps receiving that campaign's price and
   * stock. Omitted = '' = never touched by a sync, which is the safe default for
   * a feed whose marketplace has no adapter yet.
   */
  syncSource?: string;
};

export type SiteImportRow = Record<string, string>;

export type SkippedRow = { line: number; name: string; reason: string };

export type ConvertResult = {
  rows: SiteImportRow[];
  skipped: SkippedRow[];
  /** Image URLs that must be downloaded, permission-checked and uploaded. */
  imagesToReview: { slug: string; name: string; urls: string[] }[];
  /** Rows that imported fine but carry a link that will not earn anything. */
  linkWarnings: { line: number; name: string; url: string }[];
  /**
   * Feed titles that collided and had to be distinguished (the importer
   * refuses a second product whose normalised title already exists). Never
   * silent: every rename is here, and the CLI prints them.
   */
  renamedTitles: { line: number; from: string; to: string; why: string }[];
  /**
   * Brands the feed named. The importer REFUSES an unknown brand rather than
   * creating one, so the operator has to see this list before importing.
   */
  brands: string[];
  /**
   * How each row was placed. A bucket map alone cannot tell a sunscreen from a
   * face wash, so the report says WHICH rule put a row where it is — the
   * difference between a reviewed mapping and a plausible-looking one.
   */
  placements: { line: number; name: string; category: string; why: string }[];
  /**
   * Feed categories that had no mapping entry. They still converted — under the
   * operator's default category — which is exactly the shape of a silent
   * misfile, so the caller gets the list and decides. The CLI refuses to write
   * a file while this is non-empty and a map was supplied.
   */
  unmappedBuckets: { bucket: string; rows: number }[];
  stats: { read: number; written: number; skipped: number };
};

/* ------------------------------------------------------------------ *
 * Column names
 * ------------------------------------------------------------------ */

/**
 * Admitad does not publish one fixed schema — the AliExpress WW campaign's
 * export has changed shape more than once, and CSV vs XML feeds name the same
 * field differently. Each site field therefore accepts a set of aliases, in
 * priority order; the first alias present in the header wins.
 */
export const FEED_ALIASES: Record<string, string[]> = {
  name: ['name', 'title', 'product_name', 'productname', 'product'],
  // Order matters: a feed that ships a real tracking link must never be
  // overridden by its own raw merchant URL. (Seen on the Ajio/vCommission feed,
  // 2026-12-10: 92 rows converted, zero of them payable, because `url` came
  // first and `tracking_url` was not read at all.)
  url: [
    'tracking_url', 'affiliate_url', 'deeplink', 'goto', 'tlink',
    'product_url', 'link', 'url',
  ],
  brand: ['vendor', 'brand', 'manufacturer'],
  picture: ['picture', 'image', 'image_url', 'picture_url', 'image_link', 'images'],
  description: ['description', 'desc', 'product_description', 'short_description'],
  price: ['price', 'search_price', 'sale_price'],
  oldPrice: ['oldprice', 'old_price', 'price_old', 'list_price'],
  currency: ['currencyid', 'currency_id', 'currency'],
  // `product_type` is the Google-shopping convention for the MERCHANT'S OWN
  // full tree ("Women > Makeup > Lips"). Without it the Ajio/vCommission feed
  // (2026-12-10) converted 89 rows with no category text at all, so every one
  // silently landed on the operator's single fallback category — the file
  // imported and every product was misfiled. It sits after the explicit
  // `category*` columns so a feed that names its own category still wins.
  category: [
    'category', 'categorypath', 'category_path', 'categoryid', 'category_id',
    'product_type', 'producttype', 'product_type_path',
  ],
  /**
   * The feed's own size and colour columns.
   *
   * The converter only ever read `params` (Admitad's "Color=white|Size=S,M"
   * cell). The Ajio/vCommission feed states them as real columns, so size and
   * colour were absent from all 89 converted rows — and then absent from every
   * specification, buying-advice line and meta description built out of them.
   * A fact the feed states in its own column is not something to lose.
   */
  sizes: ['size', 'sizes', 'size_list', 'available_sizes'],
  colour: ['color', 'colour', 'color_name', 'colour_name'],
  params: ['param', 'params', 'attributes', 'properties', 'property'],
  rating: ['rating', 'rating_rate', 'stars'],
  reviews: ['reviews', 'review_count', 'rating_count', 'reviewcount'],
};

function firstPresent(header: string[], aliases: string[]): string | null {
  for (const alias of aliases) {
    if (header.includes(alias)) return alias;
  }
  return null;
}

/** Which feed column feeds each site field, for the run report. */
export function describeMapping(header: string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [field, aliases] of Object.entries(FEED_ALIASES)) {
    out[field] = firstPresent(header, aliases);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Parsing
 * ------------------------------------------------------------------ */

/** Admitad exports are comma, semicolon or tab separated depending on the feed. */
export function sniffDelimiter(text: string): string {
  const headerLine = text.slice(0, text.indexOf('\n') === -1 ? text.length : text.indexOf('\n'));
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of headerLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch] += 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

/** RFC-4180-ish reader: quoted cells, doubled quotes, embedded newlines. */
export function splitRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let cell = '';
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      records.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    records.push(row);
  }
  return records.filter((r) => r.some((c) => c.trim() !== ''));
}

/* ------------------------------------------------------------------ *
 * XML feeds
 *
 * Admitad's feed builder can export the same catalogue as CSV or as XML
 * (`…&format=xml&feed_id=…`). The XML shape is the usual marketplace one:
 *
 *   <products><product>
 *     <id/><name/><vendor/><description/>
 *     <price/><oldprice/><currencyId/>
 *     <url/><picture/>
 *     <categories><category><name>Women > Dresses</name></category></categories>
 *     <param name="Color">Red</param>
 *   </product></products>
 *
 * A publisher copying the export link gets whichever format the feed was
 * built with, so the converter reads both. This parser is deliberately
 * dependency-free and tolerant: unknown tags are ignored, CDATA and entities
 * are decoded, and nesting is flattened into the same Record<string,string>
 * that the CSV path produces, so every rule below (links, images, brands,
 * placement) is written once.
 * ------------------------------------------------------------------ */

/** True when the text is an XML product feed rather than a delimited table. */
export function looksLikeXml(text: string): boolean {
  const head = String(text || '').replace(/^\uFEFF/, '').trimStart().slice(0, 4096);
  if (!head.startsWith('<')) return false;
  return /<(products?|items?|offers?|catalog|yml_catalog)[\s>/]/i.test(head);
}

const XML_ENTITIES: Record<string, string> = {
  lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ',
};

/** CDATA, numeric character references and the five named entities. */
export function decodeEntities(value: string): string {
  return String(value ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&#(\d+);/g, (m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&([a-zA-Z]+);/g, (m, name) => XML_ENTITIES[name.toLowerCase()] ?? m);
}

type XmlNode = { tag: string; attrs: Record<string, string>; inner: string };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_:][\w:.\-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) attrs[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? '');
  return attrs;
}

/**
 * CDATA is text, not markup: `<description><![CDATA[<p>…</p>]]></description>`
 * must be one value, not a `<p>` element. Escaping the block first means the
 * lexer cannot wander into the HTML a description legitimately contains, and
 * `xmlText` turns the escapes back into the original characters.
 */
function protectCdata(xml: string): string {
  return xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (m, value) => (
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  ));
}

/** Direct children of an XML fragment, with their inner text. Never throws. */
export function readXmlNodes(xml: string): XmlNode[] {
  const nodes: XmlNode[] = [];
  const source = protectCdata(String(xml || '').replace(/<!--[\s\S]*?-->/g, ''));
  const open = /<([A-Za-z][\w:.\-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m: RegExpExecArray | null;
  while ((m = open.exec(source))) {
    const tag = m[1];
    const rawAttrs = m[2] || '';
    const innerStart = open.lastIndex;
    if (/\/\s*$/.test(rawAttrs)) {
      nodes.push({ tag, attrs: parseAttrs(rawAttrs.replace(/\/\s*$/, '')), inner: '' });
      continue;
    }
    const closeRe = new RegExp(`<(/?)${escapeRegExp(tag)}((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'g');
    closeRe.lastIndex = innerStart;
    let depth = 0;
    let end = -1;
    let cm: RegExpExecArray | null;
    while ((cm = closeRe.exec(source))) {
      const attrs = cm[2] || '';
      if (/\/\s*$/.test(attrs)) continue; // <tag/> nested inside
      if (cm[1] === '/') {
        if (depth === 0) {
          end = cm.index;
          open.lastIndex = closeRe.lastIndex;
          break;
        }
        depth -= 1;
      } else {
        depth += 1;
      }
    }
    if (end === -1) break; // unclosed: stop rather than loop forever
    nodes.push({ tag, attrs: parseAttrs(rawAttrs), inner: source.slice(innerStart, end) });
  }
  return nodes;
}

/** Text content of a fragment: tags dropped, entities decoded, space collapsed. */
export function xmlText(fragment: string): string {
  return decodeEntities(protectCdata(String(fragment || '')).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

const PARAM_CONTAINERS = new Set(['params', 'parameters', 'attributes', 'options', 'properties']);
const PARAM_TAGS = new Set(['param', 'attribute', 'option', 'property']);

function appendValue(row: FeedRow, key: string, value: string): void {
  const v = value.trim();
  if (!v) return;
  const existing = row[key];
  if (!existing) {
    row[key] = v;
    return;
  }
  // Repeated tags: pictures and categories both arrive this way. Never
  // duplicate the same value, and keep the order the feed wrote them in.
  const parts = existing.split(/\s*[|>]\s*/);
  if (parts.includes(v)) return;
  row[key] = `${existing}${key === 'picture' || key === 'image' ? '|' : ' > '}${v}`;
}

function flattenNodes(nodes: XmlNode[], row: FeedRow, params: string[]): void {
  for (const node of nodes) {
    const tag = node.tag.toLowerCase();
    const kids = readXmlNodes(node.inner);

    if (PARAM_TAGS.has(tag)) {
      const label = node.attrs.name || node.attrs.field || node.attrs.key || '';
      const childName = kids.find((k) => k.tag.toLowerCase() === 'name');
      const childValue = kids.find((k) => k.tag.toLowerCase() === 'value');
      const value = childValue
        ? xmlText(childValue.inner)
        : xmlText(node.inner);
      const name = label || (childName ? xmlText(childName.inner) : '');
      if (value) params.push(name ? `${name}: ${value}` : value);
      continue;
    }

    if (PARAM_CONTAINERS.has(tag)) {
      const bare = kids.filter((k) => !PARAM_TAGS.has(k.tag.toLowerCase())).length === 0;
      if (bare) {
        flattenNodes(kids, row, params);
        continue;
      }
    }

    if (kids.length === 0) {
      appendValue(row, tag, xmlText(node.inner));
      continue;
    }

    // A container: <categories><category>Women</category></categories>,
    // <pictures><picture>…</picture></pictures>, <images><image>…</image></images>.
    const named = kids.find((k) => ['name', 'value', 'title'].includes(k.tag.toLowerCase()));
    appendValue(row, tag, named ? xmlText(named.inner) : xmlText(node.inner));
    // Nested items are also addressable by their own tag name, so
    // <categories><category>…</category></categories> feeds `category`.
    for (const kid of kids) {
      const key = kid.tag.toLowerCase();
      if (['name', 'value', 'title'].includes(key)) continue;
      const grandKids = readXmlNodes(kid.inner);
      const grandNamed = grandKids.find((g) => ['name', 'value', 'title'].includes(g.tag.toLowerCase()));
      appendValue(row, key, grandNamed && grandKids.length ? xmlText(grandNamed.inner) : xmlText(kid.inner));
    }
  }
}

/**
 * `…/export_adv_products/?…&format=xml&feed_id=…` → the same Feed shape the CSV
 * reader returns, so conversion is format-agnostic.
 */
export function parseXmlFeed(text: string): Feed {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const roots = readXmlNodes(clean);
  const blocks: { inner: string; attrs: Record<string, string> }[] = [];
  const walk = (nodes: XmlNode[]): void => {
    for (const node of nodes) {
      const tag = node.tag.toLowerCase();
      if (['product', 'item', 'offer', 'entry'].includes(tag)) {
        blocks.push({ inner: node.inner, attrs: node.attrs });
        continue;
      }
      walk(readXmlNodes(node.inner));
    }
  };
  walk(roots);

  // The shop-level dictionary: <categories><category id="hash">Jeans</category>
  const categories: { id: string; name: string }[] = [];
  const collectCategories = (nodes: XmlNode[]): void => {
    for (const node of nodes) {
      const tag = node.tag.toLowerCase();
      if (tag === 'categories' || tag === 'offers') {
        const kids = readXmlNodes(node.inner);
        if (tag === 'categories') {
          for (const kid of kids) {
            const id = kid.attrs.id || kid.attrs.categoryid || '';
            const name = xmlText(kid.inner);
            if (name) categories.push({ id, name });
          }
        } else {
          continue; // offers are read below, one block at a time
        }
        continue;
      }
      collectCategories(readXmlNodes(node.inner));
    }
  };
  collectCategories(roots);
  const nameById = new Map(categories.filter((c) => c.id).map((c) => [c.id, c.name]));

  const rows: FeedRow[] = [];
  const header: string[] = [];
  for (const block of blocks) {
    const nodes = readXmlNodes(block.inner);
    const available = (block.attrs.available || '').toLowerCase();
    const row: FeedRow = {};
    const params: string[] = [];
    flattenNodes(nodes, row, params);
    if (params.length > 0) appendValue(row, 'param', params.join(' | '));
    // YML states availability on the <offer available="true"> attribute.
    if (row.available === undefined && available) row.available = available;
    // A hash id means nothing to a human or to --map: resolve it to the name.
    const catId = row.categoryid || row.category_id || '';
    if (catId && nameById.has(catId)) row.category = nameById.get(catId) as string;
    for (const key of Object.keys(row)) if (!header.includes(key)) header.push(key);
    rows.push(row);
  }
  return { delimiter: 'xml', header, rows, categories };
}

export function parseFeed(text: string, delimiter?: string): Feed {
  const clean = text.replace(/^\uFEFF/, '');
  if (!delimiter && looksLikeXml(clean)) return parseXmlFeed(clean);
  const actual = delimiter || sniffDelimiter(clean);
  const records = splitRecords(clean, actual);
  if (records.length === 0) return { delimiter: actual, header: [], rows: [] };
  const header = records[0].map((h) => h.trim().toLowerCase());
  const rows = records.slice(1).map((cells) => {
    const row: FeedRow = {};
    header.forEach((key, idx) => {
      row[key] = (cells[idx] ?? '').trim();
    });
    return row;
  });
  return { delimiter: actual, header, rows };
}

/* ------------------------------------------------------------------ *
 * Cell shaping
 * ------------------------------------------------------------------ */

export function pick(row: FeedRow, field: keyof typeof FEED_ALIASES): string {
  for (const alias of FEED_ALIASES[field] || []) {
    const v = row[alias];
    if (v && v.trim() !== '') return v.trim();
  }
  return '';
}

export function stripHtml(value: string): string {
  return String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** One or two sentences, cut at a word boundary — never mid-word. */
export function shorten(value: string, max: number): string {
  const text = String(value || '').trim();
  if (text.length <= max) return text;
  const sentence = text.slice(0, max);
  const stop = Math.max(sentence.lastIndexOf('. '), sentence.lastIndexOf('! '), sentence.lastIndexOf('? '));
  if (stop > 0) return sentence.slice(0, stop + 1).trim();
  const space = sentence.lastIndexOf(' ');
  return (space > 0 ? sentence.slice(0, space) : sentence).trim();
}

/** `Material: Silk|Colour: Red` — the importer's own specification format. */

/**
 * Fold the feed's own colour/size COLUMNS into the specification cell.
 *
 * `params` stays the source when it has them (Admitad's shape); a feed that
 * states them in columns keeps them too. Values already present under either
 * spelling are not repeated, so a feed with both never produces
 * "Colour: Red|Color: Red".
 */
export function withFeedFacts(
  specs: string,
  facts: { colour?: string; sizes?: string },
): string {
  const pairs = specs ? specs.split('|') : [];
  const keys = new Set(pairs.map((p) => p.split(':')[0].trim().toLowerCase()));
  const push = (key: string, value: string | undefined) => {
    const v = String(value || '').trim();
    if (!v) return;
    const lowered = key.toLowerCase();
    const known = keys.has(lowered) || (lowered === 'color' && keys.has('colour')) || (lowered === 'colour' && keys.has('color'));
    if (known) return;
    keys.add(lowered);
    pairs.push(`${key}: ${v}`);
  };
  push('Colour', facts.colour);
  push('Sizes', facts.sizes);
  return pairs.join('|');
}

export function parseSpecPairs(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  // Admitad usually sends `key=value;key2=value2` or `key:value|key2:value2`.
  const parts = text.split(/[|;]|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  const pairs: string[] = [];
  for (const part of parts) {
    const m = part.match(/^([^:=]{1,60})\s*[:=]\s*(.{1,200})$/);
    if (m) {
      const key = m[1].trim();
      const value = m[2].trim();
      if (key && value) pairs.push(`${key}: ${value}`);
    }
  }
  return pairs.slice(0, 20).join('|');
}

export function slugifyName(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

/** Truncate a title at a word boundary so a 240-char feed name still imports. */
export function clampName(value: string, max = 200): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

/** A link that actually pays: the network's deeplink, never the raw store page. */
/**
 * A link only pays when it is an affiliate redirect. The first version of this
 * function said "anything that is not aliexpress.com is a deeplink", which was
 * wrong the moment a second campaign arrived: a ChicMe WW feed carries
 * `https://www.chicme.com/product/…` pages, and that rule left them unwrapped
 * and unpoliced. So the test is now positive: a link pays if its host is a
 * redirector we recognise, and a known merchant page never does.
 *
 * An unknown host is treated as "not proven to pay": it gets wrapped when a
 * template is supplied, and named in the report when it is not.
 */
const AFFILIATE_REDIRECT_HOSTS = [
  'admitad.com', 'rzekl.com', 'ali.pub', 'ali.ski', 'alipub.com', 'epn.bz',
  'gdefl.com', 'pboost.me', 'adtraction.com', 'linksynergy.com', 'viglink.com',
  'redirectingat.com', 'skimresources.com', 'awin1.com', 'prf.hn', 'tidd.ly',
  'shareasale.com', 'impact.com', 'pjtra.com', 'pxf.io', 's.click.aliexpress.com',
  // vCommission (India/APAC network, runs on TUNE/HasOffers). Its click host is
  // `track.vcommission.com`; the bare domain covers dashboard short links.
  'vcommission.com', 'vcommission.in',
  // TUNE's shared tracking domains, used by networks that resell the platform.
  'hasoffers.com', 'tune.com',
];

/** Merchant storefronts: a page here is the product itself, never a deeplink. */
const MERCHANT_HOSTS = [
  'aliexpress.com', 'aliexpress.us', 'chicme.com', 'amazon.com', 'amazon.in',
];

export function hostOf(url: string): string {
  const m = String(url || '').trim().toLowerCase().match(/^https?:\/\/([^/?#]+)/);
  if (!m) return '';
  return m[1].replace(/^[^@]*@/, '').replace(/:\d+$/, '');
}

function hostMatches(host: string, list: string[]): boolean {
  return list.some((known) => host === known || host.endsWith(`.${known}`));
}

export function isDeeplink(url: string): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (hostMatches(host, MERCHANT_HOSTS)) return false;
  return hostMatches(host, AFFILIATE_REDIRECT_HOSTS);
}

/** True for any http(s) link that is not a recognised affiliate redirect. */
export function needsWrapping(url: string): boolean {
  return /^https?:\/\//i.test(String(url || '').trim()) && !isDeeplink(url);
}

/** Make a feed URL payable. Already-deeplink URLs are returned untouched. */
export function buildDeeplink(rawUrl: string, template?: string): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (!needsWrapping(url)) return url;
  const base = String(template || '').trim();
  if (!/^https?:\/\//i.test(base)) return url;
  const encoded = encodeURIComponent(url);
  if (/\{(url|URL|target)\}/.test(base)) return base.replace(/\{(url|URL|target)\}/g, encoded);
  const joiner = base.includes('?') ? '&' : '?';
  return `${base}${joiner}ulp=${encoded}`;
}

/**
 * The importer's own rule (src/lib/product-import.ts normalizeTitleKey):
 * lower-case, punctuation and symbols to spaces, collapse. Mirrored here rather
 * than imported so this module stays dependency-free — if that rule ever
 * changes, admitad-feed's duplicate guard test fails first.
 */
export function titleKey(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The `Color:` value out of the specification pairs, for disambiguation. */
export function colourOf(params: string): string {
  const m = String(params || '').match(/(?:^|\|)\s*colou?r\s*:\s*([^|]+)/i);
  return m ? m[1].trim() : '';
}

/* ------------------------------------------------------------------ *
 * Conversion
 * ------------------------------------------------------------------ */

/**
 * The same template plus the two image columns. Only used when the supplier has
 * permitted use of its images: the URL is a SOURCE the importer copies from,
 * never something the stored product points at.
 */
export const SITE_COLUMNS_WITH_IMAGES = [
  'name', 'slug', 'brand', 'department', 'category', 'subcategory',
  'current_price', 'currency', 'rating', 'review_count', 'status',
  'short_description', 'full_description', 'specifications', 'image_alt',
  'primary_image', 'image_source',
  'global_active', 'global_affiliate_url', 'global_affiliate_network',
  'global_tracking_id', 'global_cta_label', 'global_store_label',
  'supplier_category',
  // The marketplace the hourly sync tracks this row against ('ajio'). Without
  // it a converted row is written once and then drifts, which is exactly the
  // state the owner ruled out on 2026-12-10.
  'sync_source',
] as const;

export const SITE_COLUMNS = [
  'name', 'slug', 'brand', 'department', 'category', 'subcategory',
  'current_price', 'currency', 'rating', 'review_count', 'status',
  'short_description', 'full_description', 'specifications', 'image_alt',
  'global_active', 'global_affiliate_url', 'global_affiliate_network',
  'global_tracking_id', 'global_cta_label', 'global_store_label',
  // Kept for the editorial pass (see supplier_category). The importer ignores
  // a column it does not know and says so; it is never stored or rendered.
  'supplier_category',
  // Marketplace sync membership (see SITE_COLUMNS_WITH_IMAGES). Carried so a
  // row converted from a marketplace feed keeps receiving that marketplace's
  // price and stock updates.
  'sync_source',
] as const;

/**
 * Read one bucket's mapping: either a plain path, or an ordered rule list.
 *
 * Rules are tried in file order, so the narrow reads are written above the
 * broad one; the entry without a `match` is the bucket's fallback. A rule whose
 * regex is invalid is ignored rather than thrown — a typo in a mapping file
 * must not take the whole conversion down.
 */
export function placeByRule(
  mapped: string | PlacementRule[] | undefined,
  name: string,
): { path: string; why: string; rule?: string } | null {
  if (!mapped) return null;
  if (typeof mapped === 'string') return { path: mapped, why: 'bucket' };
  let fallback: PlacementRule | undefined;
  for (const rule of mapped) {
    if (!rule || typeof rule !== 'object' || !rule.to) continue;
    if (!rule.match) {
      fallback = fallback || rule;
      continue;
    }
    let re: RegExp;
    try {
      re = new RegExp(rule.match, 'i');
    } catch {
      continue;
    }
    if (re.test(name)) return { path: rule.to, why: rule.why || `title matches /${rule.match}/i`, rule: rule.match };
  }
  return fallback ? { path: fallback.to, why: fallback.why || 'bucket fallback' } : null;
}

function splitPlacement(value: string | undefined): { department: string; category: string; subcategory: string } {
  const parts = String(value || '').split('>').map((p) => p.trim()).filter(Boolean);
  return {
    department: parts[0] || '',
    category: parts[1] || '',
    subcategory: parts[2] || '',
  };
}

export function convertFeed(feed: Feed, options: ConvertOptions): ConvertResult {
  const rows: SiteImportRow[] = [];
  const skipped: SkippedRow[] = [];
  const imagesToReview: ConvertResult['imagesToReview'] = [];
  const linkWarnings: ConvertResult['linkWarnings'] = [];
  const renamedTitles: ConvertResult['renamedTitles'] = [];
  const usedSlugs = new Set<string>();
  /** normalised title → { colour } of the row that owns it */
  const titleOwners = new Map<string, { colour: string }>();
  const brands = new Set<string>();
  const placements: ConvertResult['placements'] = [];
  const unmapped = new Map<string, number>();
  const limit = options.limit && options.limit > 0 ? options.limit : Number.POSITIVE_INFINITY;

  feed.rows.forEach((row, index) => {
    if (rows.length >= limit) return;
    const line = index + 2; // header is line 1
    if (String(row.available || '').toLowerCase() === 'false') {
      skipped.push({ line, name: clampName(pick(row, 'name')), reason: 'unavailable at the source' });
      return;
    }
    const name = clampName(pick(row, 'name'));
    if (!name) {
      skipped.push({ line, name: '', reason: 'no product name' });
      return;
    }

    const brand = String(options.brand || '').trim() || pick(row, 'brand');
    if (brand) brands.add(brand);

    const url = buildDeeplink(pick(row, 'url'), options.deeplinkTemplate);
    if (!url) {
      if (!options.allowNoLink) {
        skipped.push({ line, name, reason: 'no affiliate link' });
        return;
      }
    } else if (!isDeeplink(url)) {
      // Kept, but named: a raw store page earns nothing.
      linkWarnings.push({ line, name, url });
    }

    const theirCategory = pick(row, 'category');
    const hit = placeByRule(options.categoryMap ? options.categoryMap[theirCategory] : undefined, name);
    const placement = hit
      ? splitPlacement(hit.path)
      : {
        department: options.department || '',
        category: options.category,
        subcategory: options.subcategory || '',
      };
    if (!hit && theirCategory) unmapped.set(theirCategory, (unmapped.get(theirCategory) || 0) + 1);
    if (!placement.category && !theirCategory) {
      skipped.push({ line, name, reason: 'no placement — no category mapping for this row' });
      return;
    }
    // Unmapped but carrying the supplier's category: keep the row with a
    // blank category and let apply auto-classify it (learned map first),
    // instead of silently filing it under one operator default.
    placements.push({
      line,
      name,
      category: [placement.department, placement.category, placement.subcategory].filter(Boolean).join(' > '),
      why: hit ? hit.why : placement.category ? 'operator default' : 'auto-classify at import',
    });

    const baseSpecs = parseSpecPairs(pick(row, 'params'));
    const specs = withFeedFacts(baseSpecs, {
      colour: pick(row, 'colour') || colourOf(baseSpecs),
      sizes: pick(row, 'sizes'),
    });
    const colour = colourOf(specs);

    // Two feed rows can legitimately carry the same title (colourways of one
    // garment, or two Shopify listings the merchant named identically). The
    // importer refuses the second one, so the collision is resolved here —
    // out loud, and only with a fact the feed itself supplied.
    let finalName = name;
    let key = titleKey(finalName);
    const owner = titleOwners.get(key);
    if (owner) {
      if (colour && owner.colour && titleKey(colour) !== titleKey(owner.colour)) {
        const suffix = colour.charAt(0).toUpperCase() + colour.slice(1);
        finalName = clampName(`${name} — ${suffix}`);
        renamedTitles.push({ line, from: name, to: finalName, why: `colour ${suffix}` });
        key = titleKey(finalName);
      } else {
        skipped.push({
          line,
          name,
          reason: 'duplicate listing — same title, colour and sizes as an earlier row',
        });
        return;
      }
    }
    titleOwners.set(key, { colour });

    const baseSlug = slugifyName(finalName) || `product-${line}`;
    let slug = baseSlug;
    let n = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${n}`;
      n += 1;
    }
    usedSlugs.add(slug);

    const description = stripHtml(pick(row, 'description'));
    const price = Number(pick(row, 'price'));
    const rating = Number(pick(row, 'rating'));
    const reviews = Number(pick(row, 'reviews'));

    const out: SiteImportRow = {
      name: finalName,
      slug,
      brand,
      department: placement.department,
      category: placement.category,
      subcategory: placement.subcategory,
      // Internal only — the site never renders a price publicly.
      current_price: Number.isFinite(price) && price > 0 ? String(Math.round(price * 100) / 100) : '',
      currency: pick(row, 'currency').toUpperCase().slice(0, 3),
      // Evidence only when the feed actually carries it. Never invented.
      rating: Number.isFinite(rating) && rating > 0 ? String(rating) : '',
      review_count: Number.isFinite(reviews) && reviews > 0 ? String(Math.round(reviews)) : '',
      status: 'draft',
      short_description: shorten(description, 300),
      // The whole description, not the 300-character teaser above. It is the
      // supplier's own product copy (or the operator's), verbatim apart from
      // HTML, and it is what the page's "Product details" section renders.
      full_description: description,
      specifications: specs,
      // The supplier's own category text, kept so a later editorial pass can
      // recognise the label the supplier types again at the end of its
      // description. Ignored by the importer (an unknown column is a warning,
      // never an error) and never rendered.
      supplier_category: theirCategory,
      // MARKETPLACE SYNC: the slug the hourly job tracks this row against.
      // `options.source` when the caller named one (the Ajio/vCommission
      // converter does), otherwise empty — an untracked row, never a guessed
      // marketplace.
      sync_source: options.syncSource || '',
      // Alt text is the product name — a fact the row already carries, never a
      // description of a photo nobody has looked at.
      image_alt: finalName,
      global_active: 'yes',
      global_affiliate_url: url,
      global_affiliate_network: options.network || 'Admitad',
      global_tracking_id: options.trackingId || '',
      global_cta_label: options.ctaLabel || 'Shop on AliExpress',
      global_store_label: options.storeLabel || 'AliExpress',
      // No image keys at all: rule 2 at the top of this file. The columns are
      // absent from the file, so an import can neither hot-link a listing image
      // nor clear one that was already set.
    };

    const pictureUrls = pick(row, 'picture')
      .split(/[|,]/)
      .map((p) => p.trim())
      .filter((p) => /^https?:\/\//i.test(p));
    if (pictureUrls.length > 0) {
      imagesToReview.push({ slug, name, urls: pictureUrls });
      if (options.supplierImages) {
        // A SOURCE URL, not the stored value: the importer downloads it into
        // the media library and replaces the cell with a local path. Provenance
        // is recorded on the same row.
        out.primary_image = pictureUrls[0];
        out.image_source = 'supplier-permissioned';
      }
    }

    rows.push(out);
  });

  return {
    rows,
    skipped,
    imagesToReview,
    linkWarnings,
    renamedTitles,
    brands: [...brands].sort(),
    placements,
    unmappedBuckets: [...unmapped.entries()].map(([bucket, n]) => ({ bucket, rows: n })),
    stats: { read: feed.rows.length, written: rows.length, skipped: skipped.length },
  };
}

/* ------------------------------------------------------------------ *
 * Output
 * ------------------------------------------------------------------ */

export function csvCell(value: string): string {
  const v = String(value ?? '');
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toSiteCsv(rows: SiteImportRow[], columns: readonly string[] = SITE_COLUMNS): string {
  const header = columns.join(',');
  const body = rows.map((row) => columns.map((c) => csvCell(row[c] ?? '')).join(',')).join('\n');
  return `${header}\n${body}${body ? '\n' : ''}`;
}

export function toImageReviewCsv(items: ConvertResult['imagesToReview']): string {
  const lines = ['slug,name,image_urls'];
  for (const item of items) {
    lines.push([item.slug, item.name, item.urls.join('|')].map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}
