import { cleanSeparator, railLabel } from './rail-product';

// Display-only filtering. Keep the import intact for a human editor to correct.
// Discard a complete volatile sentence rather than detaching a figure from its context.
const snapshot = /(?:₹|\$|\b(?:INR|USD|Rs)\.?\s*)\s*\d|\b\d+(?:\.\d+)?\s*(?:%\s*off\b|stars?\b|out of 5\b|\/\s*5\b)|\b[\d,]+\s+(?:ratings?|reviews?|mentions?)\b|\bM\.?R\.?P\.?\s*\d/i;
const internal = /through the campaign link|we have not handled it|the feed gives no|has a supplier photograph|brand is named and traceable|priced in rupees with|written from the supplier.s own listing|no hands-on use and no buyer reviews|shoppers looking for .*in this price range|the price shown comes from/i;

export function shopperText(input: unknown): string {
  if (typeof input !== 'string') return '';
  const text = cleanSeparator(input)
    .replace(/\b(it|that|there|what|he|she|women|men)¿s\b/gi, '$1’s')
    .replace(/([a-z])¿(?=[a-z])/g, '$1, ')
    .replace(/([.!?])(?=it’s\b)/gi,'$1 ')
    .replace(/\s+\./g,'.');
  if (!snapshot.test(text) && !internal.test(text)) return text.trim();
  return text.replace(/\bRs\.\s*(?=\d)/gi, "Rs ").split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
    .filter(part => !snapshot.test(part) && !internal.test(part)).join(' ').trim();
}

// Feed-generated SEO titles frequently repeat the uncleaned shelf label,
// including a trailing barcode, immediately before the site name. Preserve
// authored editorial titles; only clean the exact generated title.
function listingSeoTitle(row: Record<string, unknown>): string {
  const title = shopperText(row.seo_title);
  const rawName = String(row.name || '').trim();
  const suffix = title.match(/\s+[|–—-]\s+Alaya Insider$/i)?.[0] || '';
  if (rawName && title.slice(0, title.length - suffix.length).trim() === rawName) {
    return railLabel(rawName) + suffix;
  }
  return title;
}

export function listingNotes(row: Record<string, unknown>) {
  const supplier = /through the campaign link/i.test(String(row.why_we_recommend || ''));
  const description = shopperText(row.short_description);
  const full = shopperText(row.full_description);
  const advice = String(row.buying_advice || '');
  const type = String(row.subcategory_name || row.category_name || '');
  let checklist = '';
  if (/headphones|earbuds/i.test(type)) checklist = 'Check the fit, connection type and compatibility with your device. For wireless models, compare listening time per charge and the return policy for opened packaging.';
  else if (/dress|shirts|trousers|clothing|wardrobe|shorts|footwear/i.test(type)) checklist = 'Compare your measurements with the size chart for this style. Confirm the selected colour, size and return window before ordering.';
  else if (/luggage|suitcase|carry.on/i.test(type)) checklist = 'Compare the exterior measurements, including wheels and handles, with the baggage limits for your trip.';
  else if (/appliances|washer|washing machine/i.test(type)) checklist = 'Measure the installation space and check the required connections, delivery terms and installation costs.';
  else if (/skincare|skin care|fragrance|beauty/i.test(type)) checklist = 'Check the exact variant, ingredients, pack size and returns policy for opened products.';
  return {
    name: railLabel(String(row.name || '')),
    image_alt: railLabel(String(row.image_alt || '')),
    seo_title: listingSeoTitle(row),
    seo_description: shopperText(row.seo_description),
    short_description: description,
    full_description: full.replace(/\s+/g,' ')===description.replace(/\s+/g,' ')?'':full,
    why_we_recommend: supplier ? '' : shopperText(row.why_we_recommend),
    best_for: shopperText(row.best_for),
    buying_advice: supplier && /check the size chart|the price shown comes from/i.test(advice) ? checklist : shopperText(advice),
    supplier,
  };
}

// Compare the shopper-visible text after the claims gate, entity decoding and
// paragraph formatting. Never throw away a paragraph containing extra details.
export function distinctDetails(summary: string, paragraphs: string[]): string[] {
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
  return normalize(summary) === normalize(paragraphs.join(' ')) ? [] : paragraphs;
}

// This only controls homepage promotion. Conflicting supplier classifications
// stay available for review in the catalogue without guessing a replacement.
export function fitsDepartment(dept: string, name: string, type: string) {
  if (dept === 'toys-games') {
    return /\b(toys?|games?|puzzles?|dolls?|blocks?|stacking|plush|playsets?|chess|carrom|lego|teddy|playmat|playhouse)\b/i.test(name);
  }
  if (/racket|racquet/i.test(type) && /\b(football|soccer|cricket)\b/i.test(name)) return false;
  return true;
}

// Product identity is more important than a plausible-sounding description.
// The Select/Platinum listing currently mixes two different motor ratings.
export function specificationConflict(row: Record<string,unknown>) {
  return row.slug==='wonderchef-select-mixer-grinder-750w-with-4-jar-black-1-5-l-mp000000024024600' &&
    /750\s*w/i.test(String(row.name)) && /550\s*w/i.test(String(row.short_description)+' '+String(row.full_description));
}

export function publicFacts(input: Record<string,unknown>, row:Record<string,unknown>) {
  const fields=Object.entries(input||{}).filter(([key,value])=>{
    if(/price|rating|^mrp$|discount|review count/i.test(key))return false;
    if(row.subcategory_name && /^(type|collection|category|subcategory|department)$/i.test(key))return false;
    return ['string','number'].includes(typeof value);
  });
  return Object.fromEntries(fields.map(([key,value])=>[key,shopperText(String(value))]));
}
