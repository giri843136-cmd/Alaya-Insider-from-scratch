import type { CheckedPrice } from './checked-price';

type ProductSummary = {
  id: string;
  slug: string;
  name: string;
  primary_image?: string | null;
  image_alt?: string | null;
  brand_name?: string | null;
  category_name?: string | null;
  india_asin?: string | null;
  /** Recorded prices, carried only so the rail can show a number-free
   *  "Reduced at retailer" badge (same fact the PDP prints). Never rendered
   *  as a price on a card. */
  current_price?: number | string | null;
  previous_price?: number | string | null;
  /** Owner-enabled display price with its date; see checked-price.ts. */
  checked_price?: CheckedPrice | null;
};

// Some imported titles contain a broken standalone separator. Leave characters
// inside words and measurements alone, since their original meaning is unknown.
//
// Marketplace imports also leak machine codes into display titles:
//   "… Trousers (8909125812661)" / "… Shirt (5401249931530)" / "… (Black) (Black)"
// A parenthetical that is purely an uppercase/digit/hyphen code containing a
// digit is a barcode, SKU or model number — the spec belongs in the body, not
// the shelf label. Colour words ("(Black)", "(Purple)", "(Cream)") have no
// digit and are kept. A parenthetical that merely repeats the preceding word
// ("Black (Black)") is de-duplicated. Titles are capped at 120 chars so a
// 200-char import never eats the whole card.
const SKU_PAREN = /\s*\(([A-Z0-9][A-Z0-9-]{4,})\)\s*$/;
const MAX_LABEL = 120;

// Only remove a broken standalone separator. Long descriptions, paragraph
// boundaries, model codes and measurement text must survive this helper.
export function cleanSeparator(text: string) {
  if (!text.includes('\uFFFD')) return text;
  return text.replace(/(^|\s)\uFFFD+(?=\s|$)/gu, '$1').replace(/ {2,}/g, ' ').trim();
}

export function railLabel(text: string) {
  // Correct this recurring earbud title typo without rewriting the model code.
  text = text.replace(/\bIn Ear Bubs\b/gi, 'In-Ear Buds');
  let cleaned = text;
  // Strip a trailing code parenthetical, then a duplicated-word parenthetical.
  let m = cleaned.match(SKU_PAREN);
  while (m && /\d/.test(m[1])) {
    cleaned = cleaned.slice(0, m.index).trimEnd();
    m = cleaned.match(SKU_PAREN);
  }
  cleaned = cleaned.replace(/([A-Za-z]+)\s+\(\1\)\s*$/i, '$1');
  if (cleaned.length > MAX_LABEL) {
    const cut = cleaned.lastIndexOf(' ', MAX_LABEL);
    cleaned = (cut > 40 ? cleaned.slice(0, cut) : cleaned.slice(0, MAX_LABEL)).trimEnd() + '…';
  }
  return cleanSeparator(cleaned === text ? text : cleaned.replace(/ {2,}/g, ' ').trim());
}

// Only send the fields used by the client rail. Full product rows contain
// editorial copy and retailer configuration that a navigation tile never uses.
export function railProduct(p: ProductSummary) {
  return {
    id: p.id,
    slug: p.slug,
    name: railLabel(p.name),
    primary_image: p.primary_image,
    image_alt: railLabel(p.image_alt ?? ''),
    brand_name: railLabel(p.brand_name ?? ''),
    category_name: railLabel(p.category_name ?? ''),
    india_asin: p.india_asin,
    current_price: p.current_price ?? null,
    previous_price: p.previous_price ?? null,
    ...(p.checked_price ? { checked_price: p.checked_price } : {}),
  };
}
