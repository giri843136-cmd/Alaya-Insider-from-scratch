/**
 * EDITORIAL COPY DERIVED FROM WHAT THE SUPPLIER ALREADY SAYS.
 *
 * Owner report (2026-12-03): "most of the details are missing. i dont want
 * that" — Why We Recommend, Best For, Key Benefits, Specifications, Buying
 * Advice, SEO title, Meta description, Canonical, Focus keyword, all empty on
 * 1,539 imported products.
 *
 * Those fields are not optional: the publish gate refuses a product without a
 * primary image, a description, Why We Recommend, an SEO title and a meta
 * description (src/lib/product-write-validation.ts). Leaving them blank means
 * nothing can ever go live.
 *
 * But they are also opinion fields, and this codebase does not invent opinions:
 * it strips unsupported claims from copy and refuses to publish them. So this
 * module does the only honest thing available — it reads the supplier's own
 * product text and lifts the facts out of it:
 *
 *   FABRIC - Soft Stretch Knit: Crafted with 90% polyester and 10% elastane …
 *   SILHOUETTE - Curve-Hugging Fit: …
 *   DESIGN - Thumb Hole Cuffs: …
 *   STYLING - Versatile Wardrobe Staple: …
 *   OCCASIONS - Vacay & Festival Vibe: …
 *   CARE INSTRUCTIONS: Machine wash, do not dry clean
 *
 * becomes Material "90% polyester and 10% elastane", Fabric "Soft Stretch
 * Knit", Fit "Curve-Hugging", Care "Machine wash, do not dry clean", Best For
 * "Vacay & Festival Vibe", and a Why We Recommend sentence assembled out of
 * those same facts. Not one value is invented: every string below traces back
 * to a clause of the row's own description, and a section the supplier did not
 * write stays empty.
 *
 * Pro/Con lists are deliberately NOT generated. A "con" is something a person
 * found by using the product; a supplier's marketing copy cannot supply one,
 * and a made-up downside is exactly the kind of invention the claim gate exists
 * to stop.
 */

export type SupplierCopyInput = {
  name: string;
  slug: string;
  /** The whole description (feed `description`, row `full_description`). */
  description?: string | null;
  /** Colour as the feed/row states it (never guessed from the photo). */
  colour?: string | null;
  /** Sizes as the feed/row states them, e.g. "S, XL, L, XXL, M". */
  sizes?: string | null;
  /**
   * The audience the row states (`gender` on a Google-shopping feed:
   * female / male / unisex, sometimes blank), and the care the row states.
   *
   * Both are FACTS the supplier wrote, in their own columns — so they can be
   * quoted, unlike anything inferred from a photograph or a category. A row
   * that states neither leaves both out.
   */
  audience?: string | null;
  care?: string | null;
  /** The supplier's own usage instruction, when the row states one. */
  usage?: string | null;
  /** Canonical base, defaulting to the live site. */
  siteUrl?: string;
};

export type SupplierCopy = {
  why_we_recommend: string;
  best_for: string;
  buying_advice: string;
  benefits: string[];
  specifications: Record<string, string>;
  seo_title: string;
  seo_description: string;
  canonical_url: string;
  focus_keyword: string;
};

type Section = { label: string; subtitle: string; body: string };

const SECTION_RE =
  /\b([A-Z][A-Z0-9 &/+'’()-]{2,30}?)\s?(?:[-–—]\s?([^:]{2,70}?))?\s?:\s?/g;

/** Cut at a word boundary, never mid-word, and say so with an ellipsis. */
function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf(','));
  const word = (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, '');
  return `${word}…`;
}

/** First sentence of a body — the supplier's own words, nothing added. */
function firstSentence(body: string): string {
  const t = body.replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.+?[.!?])(?:\s|$)/);
  return (m ? m[1] : t).trim();
}

/** "Soft Stretch Knit", "Curve-Hugging Fit", "Vacay & Festival Vibe" … */
function sentenceCase(value: string): string {
  const v = value.trim();
  if (!v) return '';
  // Leave an already-mixed label alone unless it is ALL CAPS or all lower.
  if (v !== v.toUpperCase() && v !== v.toLowerCase()) return v;
  const lower = v.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function parseSections(description: string | null | undefined): Section[] {
  const text = String(description ?? '').replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const marks: Array<{ start: number; end: number; label: string; subtitle: string }> = [];

  // (1) ALL-CAPS labels, with or without a " - subtitle":
  //     "FABRIC - Soft Stretch Knit: …", "CARE INSTRUCTIONS: …"
  const capsRe = new RegExp(SECTION_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = capsRe.exec(text))) {
    const label = m[1].trim();
    if (!/^[A-Z0-9 &/+'’()-]+$/.test(label)) continue;
    marks.push({ start: m.index, end: m.index + m[0].length, label, subtitle: (m[2] || '').trim() });
  }

  // (2) Title-case headings, the feed's other house style:
  //     "Premium PU Leather & Stretch Fabric: Crafted with …"
  //     Every word but a connector is capitalised — that is what separates a
  //     heading from a sentence ("This fabric selection provides …").
  const titleRe = /(?:^|[.!?]\s+)([A-Z][A-Za-z0-9&'’/+.-]*(?:\s+(?:[A-Z0-9][A-Za-z0-9&'’/+.-]*|&|and|of|with|for|to|a|an|in|the)){1,9})\s*:\s/g;
  while ((m = titleRe.exec(text))) {
    const phrase = m[1].trim();
    const words = phrase.split(/\s+/);
    const connectors = new Set(['&', 'and', 'of', 'with', 'for', 'to', 'a', 'an', 'in', 'the']);
    if (words.length < 2 || words.length > 9) continue;
    if (!words.every((w) => connectors.has(w) || /^[A-Z0-9]/.test(w))) continue;
    const start = m.index + m[0].indexOf(m[1]);
    // Do not re-mark a stretch already covered by an ALL-CAPS label.
    if (marks.some((k) => start >= k.start && start < k.end)) continue;
    marks.push({ start, end: m.index + m[0].length, label: 'SECTION', subtitle: phrase });
  }

  marks.sort((a, b) => a.start - b.start);
  const sections: Section[] = [];
  for (let i = 0; i < marks.length; i += 1) {
    const from = marks[i].end;
    const to = i + 1 < marks.length ? marks[i + 1].start : text.length;
    const body = text.slice(from, to).trim();
    if (!body) continue;
    sections.push({ label: marks[i].label, subtitle: marks[i].subtitle, body });
  }
  return sections;
}

/** The heading that talks about X, when the supplier used its own headings. */
function headingBy(sections: Section[], re: RegExp): Section | undefined {
  return sections.find((s) => s.label === 'SECTION' && s.subtitle && re.test(s.subtitle));
}

/** Materials the description actually names, in the order it names them. */
export function parseMaterial(description: string | null | undefined): string {
  const text = String(description ?? '');
  const re = /(\d+(?:\.\d+)?)\s*%\s*(?:[a-z][a-z-]*\s+){0,2}?(polyester|elastane|spandex|cotton|viscose|rayon|nylon|polyamide|wool|silk|linen|acetate|modal|acrylic)/gi;
  const seen = new Set<string>();
  const parts: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const fibre = m[2].toLowerCase();
    if (seen.has(fibre)) continue;
    seen.add(fibre);
    parts.push(`${m[1]}% ${fibre}`);
  }
  return parts.join(', ');
}

/** Trim a "S, XL, L, XXL, M" cell without re-ordering or deduplicating it. */
export function parseSizes(value: string | null | undefined): string[] {
  return String(value ?? '')
    .split(/[,/|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function sectionByLabel(sections: Section[], label: string): Section | undefined {
  return sections.find((s) => s.label.replace(/\s+/g, ' ').toUpperCase() === label);
}

/**
 * The occasions the supplier states, as a short "Best for" line: the OCCASIONS
 * subtitle when there is one ("Vacay & Festival Vibe"), otherwise the first
 * few occasions named in its body. Never a category we picked ourselves.
 */
function bestFor(sections: Section[]): string {
  const occ = sectionByLabel(sections, 'OCCASIONS') || sectionByLabel(sections, 'OCCASION') || headingBy(sections, /\boccasion/i);
  if (!occ) {
    // No explicit occasion block: the supplier's own STYLING heading is still
    // their stated use ("Chic Evening & Casual Pairing") — not our guess.
    const styling = sectionByLabel(sections, 'STYLING');
    return styling?.subtitle ? clip(sentenceCase(styling.subtitle), 60) : '';
  }
  if (occ.subtitle) return clip(sentenceCase(occ.subtitle), 60);
  const named = occ.body
    .replace(/^(?:perfect|suitable|ideal)\s+for\s+/i, '')
    .split(/,\s*/)
    .slice(0, 3)
    .join(', ');
  return clip(named, 80);
}


/* ---------------------------------------------------------------- *
 * THE SAME FACTS, WRITTEN AS A SENTENCE
 * ---------------------------------------------------------------- *
 *
 * Two house styles reached this module and only one parsed. ChicMe wrote
 * labelled sections ("FABRIC - Soft Stretch Knit: …"); the Ajio/vCommission
 * feed writes ONE sentence with the facts in the middle and the merchant's own
 * category thrown in:
 *
 *   "Yellow, Women Floral Print Straight Kurta & Palazzos Set Kurta Suit Sets
 *    perfect for Occasion occasion.  Suggested care is to Machine wash."
 *
 * Measured on the real 92-row feed: 0 of 89 rows got Best For, Benefits or
 * Specifications, and 27 of them got no Why We Recommend at all — the three
 * fields the publish gate refuses a product for. The facts were all there, in a
 * sentence nothing was reading.
 *
 * These readers take the facts out of THAT sentence and nothing else. There is
 * no keyword dictionary of garment types here: the product noun phrase is
 * skipped because it cannot be isolated reliably, not because a list missed it.
 */

/** The colour the sentence opens with: "Yellow, Women Floral …". */
export function labelledColour(description: string | null | undefined): string {
  const m = String(description ?? '').match(/^\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*,\s+\S/);
  return m ? m[1].trim() : '';
}

/** The audience the supplier's own copy names ("Women", "Men", "Unisex"). */
export function labelledAudience(description: string | null | undefined): string {
  const m = String(description ?? '').match(/^\s*[^,]*,?\s*(Women'?s?|Men'?s?|Girls?|Boys?|Unisex|Kids)\b/i);
  if (!m) return '';
  const word = m[1].toLowerCase();
  if (word.startsWith('women')) return 'women';
  if (word.startsWith('men')) return 'men';
  if (word.startsWith('girl')) return 'girls';
  if (word.startsWith('boy')) return 'boys';
  if (word.startsWith('kid')) return 'kids';
  return 'unisex';
}

/** "Suggested care is to Machine wash." → "Machine wash". */
export function labelledCare(description: string | null | undefined): string {
  const m = String(description ?? '').match(/suggested care is to\s+([^.]+)\./i);
  return m ? m[1].trim().replace(/\s+/g, ' ') : '';
}

/**
 * The occasion the sentence names — and the supplier's own inconsistency is
 * kept out of the copy. The feed writes "perfect for Universal occasion" for a
 * wall painting and "perfect for Occasion occasion" for a kurta set: "Universal"
 * is a Google-shopping age bucket, and "Occasion occasion" is a template
 * collision. Neither is an occasion a shopper recognises, so neither is quoted;
 * only a real occasion word is.
 */
const REAL_OCCASIONS = new Set([
  'casual', 'formal', 'party', 'festive', 'wedding', 'work', 'office', 'daily',
  'everyday', 'travel', 'beach', 'sports', 'gym', 'evening', 'weekend', 'summer',
  'winter', 'brunch', 'date', 'holiday', 'school', 'college', 'ethnic', 'lounge',
]);

export function labelledOccasion(description: string | null | undefined): string {
  const m = String(description ?? '').match(/perfect for\s+([A-Za-z]+)\s+occasion/i);
  if (!m) return '';
  const word = m[1].trim().toLowerCase();
  return REAL_OCCASIONS.has(word) ? word : '';
}

/** The supplier's own usage instruction, when it wrote one. */
export function labelledUsage(description: string | null | undefined): string {
  const m = String(description ?? '').match(/use instruction:\s*([^.]+)\./i);
  return m ? m[1].trim().replace(/\s+/g, ' ') : '';
}


/**
 * WHY THIS ONE — for a row whose description is a sentence, not sections.
 *
 * The old fallback was the description's first sentence, which on this feed is
 * the product's own name plus its category ("Yellow, Women Floral Print
 * Straight Kurta & Palazzos Set Kurta Suit Sets perfect for Occasion
 * occasion."). That satisfies the publish gate and says nothing. Owner: "just
 * make it ready to publish" — a page whose only reason to buy is a repeated
 * title is publishable in the worst sense.
 *
 * Every clause below is a fact the row states, assembled into a reason: the
 * care the product takes, what it is for, and the colours it comes in. Nothing
 * is added. A row that states none of those still gets its own first sentence —
 * poorly served, but never invented.
 */
export function whyFromStatement(f: {
  colour?: string;
  audience?: string;
  occasion?: string;
  careText?: string;
  usage?: string;
  sizes?: string[];
  description: string;
}): string {
  const occasion = String(f.occasion || '').trim();
  const audience = String(f.audience || '').trim();
  const careText = String(f.careText || '').trim();
  const usage = String(f.usage || '').trim();

  const parts: string[] = [];
  if (occasion) parts.push(`Made for ${occasion} wear`);
  else if (audience) parts.push(`Made for ${audience}`);
  if (careText) parts.push(`easy to look after — ${careText.toLowerCase().replace(/\.$/, '')}`);
  else if (usage) parts.push(`simple to apply — ${usage.toLowerCase().replace(/\.$/, '')}`);
  let sentence = parts.join(', ');
  if (sentence) return clip(`${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`, 200);
  return clip(firstSentence(f.description), 180);
}

export function deriveSupplierCopy(input: SupplierCopyInput): SupplierCopy {
  const description = String(input.description ?? '');
  const sections = parseSections(description);
  const fabric = sectionByLabel(sections, 'FABRIC') || headingBy(sections, /\b(?:fabric|material|knit|leather|blend|weave|satin|cotton|jersey)\b/i);
  const silhouette = sectionByLabel(sections, 'SILHOUETTE') || headingBy(sections, /\b(?:fit|silhouette|cut|shape|rise|length)\b/i);
  const design = sectionByLabel(sections, 'DESIGN') || headingBy(sections, /\b(?:detail|design|feature|neck|collar|sleeve|pocket|lace|print|trim|button|hood)\b/i);
  const styling = sectionByLabel(sections, 'STYLING') || headingBy(sections, /\b(?:styl|pair|wear|occasion)\b/i);
  const care = sectionByLabel(sections, 'CARE INSTRUCTIONS');
  const pack = sectionByLabel(sections, 'PACKAGE INCLUDE');

  const material = parseMaterial(description);
  const sizes = parseSizes(input.sizes);
  // The row's own column wins; the sentence is read only when the column is
  // empty, so a feed that states it twice never contradicts itself.
  let colour = String(input.colour ?? '').trim().replace(/\s*,\s*/g, ', ');
  if (!colour) colour = labelledColour(description);
  const audienceWord = String(input.audience ?? '').trim().toLowerCase();
  const audience = /^(male|men|man)$/.test(audienceWord)
    ? 'men'
    : /^(female|women|woman)$/.test(audienceWord)
      ? 'women'
      : labelledAudience(description) || audienceWord;
  // Care the row states in its own column, else the sentence's "Suggested care
  // is to …". Never a care instruction the supplier did not give.
  const careText = String(input.care ?? '').trim() || (care ? care.body.replace(/\.$/, '') : '') || labelledCare(description);
  const occasion = labelledOccasion(description) || bestFor(sections);
  const usage = String(input.usage ?? '').trim() || labelledUsage(description);

  const fabricName = fabric?.subtitle ? sentenceCase(fabric.subtitle) : '';
  const fitName = silhouette?.subtitle ? sentenceCase(silhouette.subtitle) : '';
  const fitWord = fitName.replace(/\s+(?:fit|cut)$/i, '');
  const designName = design?.subtitle ? sentenceCase(design.subtitle) : '';

  // ── Specifications: only what the supplier wrote ─────────────────────────
  const specifications: Record<string, string> = {};
  if (colour) specifications.Colour = colour;
  if (material) specifications.Material = material;
  if (fabricName) specifications.Fabric = fabricName;
  if (fitWord) specifications.Fit = fitWord;
  if (designName) specifications.Design = designName;
  const namedSizes = sizes.filter((s) => !/^os$/i.test(s));
  if (namedSizes.length) specifications.Sizes = namedSizes.join(', ');
  // "For: women" is a stated fact in this shop; do not add a row the supplier
  // never wrote a sentence about.
  if (audience) specifications.For = audience;
  if (careText) specifications.Care = clip(careText, 90);
  if (occasion) specifications.Occasion = sentenceCase(occasion);
  if (pack) specifications.Included = clip(pack.body.replace(/\.$/, ''), 60);

  // ── Why we recommend: one sentence built out of the same facts ───────────
  const whyParts: string[] = [];
  if (fabricName && material) whyParts.push(`${fabricName} ${/\b(?:material|fabric)\b/i.test(fabricName) ? 'made of' : 'in'} ${material}`);
  else if (fabricName) whyParts.push(fabricName);
  else if (material) whyParts.push(`Made of ${material}`);
  if (fitWord) whyParts.push(`cut for a ${fitWord.toLowerCase()} silhouette`);
  if (designName) whyParts.push(`with ${designName.toLowerCase()}`);
  const why = whyParts.length
    ? `${whyParts.join(', ').replace(/^(\w)/, (c) => c.toUpperCase())}.`
    : '';
  const whyFallback = why || whyFromStatement({ colour, audience, occasion, careText, usage, sizes, description });

  // ── Benefits: the supplier's own feature headings and their first sentence
  const benefits: string[] = [];
  for (const section of [fabric, silhouette, design, styling]) {
    if (!section) continue;
    const heading = section.subtitle ? sentenceCase(section.subtitle) : sentenceCase(section.label);
    const line = clip(firstSentence(section.body), 130);
    const full = line ? `${heading}: ${line}` : heading;
    if (full && !benefits.includes(full)) benefits.push(full);
  }

  if (benefits.length === 0) {
    // No labelled sections (the sentence style): the row's stated facts are the
    // benefits. Each line is a fact, never a promise.
    if (occasion) benefits.push(`Made for ${occasion} wear`);
    if (careText) benefits.push(`Care: ${clip(careText.toLowerCase(), 60)}`);
    if (!benefits.length && colour && labelledColour(description)) {
      benefits.push(`Finished in ${sentenceCase(colour)}`);
    }
  }

  // ── Buying advice: sizing, colour, care — the things a buyer checks ──────
  const advice: string[] = [];
  // A one-size garment is stated as such, not as "Available in sizes FreeSize".
  if (sizes.length === 1 && /^(?:free\s?size|fs|one\s?size)$/i.test(sizes[0])) {
    advice.push('One size.');
  } else if (sizes.length === 1 && /^os$/i.test(sizes[0])) {
    // "OS" is the feed's code for "no size to state" — it is not a shopper's
    // word, so it is left out rather than printed as "Sizes OS".
  } else if (sizes.length) {
    advice.push(`Available in sizes ${sizes.join(', ')}.`);
  }
  if (colour) advice.push(`Colour shown: ${colour}.`);
  if (careText) advice.push(`Care: ${clip(careText, 90)}.`);
  const buying = advice.join(' ');
  const adviceWithUsage = usage ? `${buying} How to use: ${clip(usage, 140)}.`.trim() : buying;

  // ── SEO ─────────────────────────────────────────────────────────────────
  const name = String(input.name ?? '').trim();
  const withSite = name ? `${name} | Alaya Insider` : '';
  const trimmedName = clip(name, 60)
    .replace(/…$/, '')
    .replace(/\s+(?:with|and|for|in|on|of|the|a|an|&)$/i, '')
    .trim();
  const seoTitle = withSite.length <= 60 ? withSite : trimmedName;

  /**
   * META DESCRIPTION — the facts a searcher cares about, in order. The old
   * composition (fabric + material + sizes) produced "Sizes XL." for 89
   * products on a feed that states neither fabric nor percentage. The name and
   * the occasion are the words a search uses, so they lead.
   */
  const metaParts: string[] = [];
  if (name) metaParts.push(name);
  // The name usually already says "Women" — repeating it in a 160-character
  // budget costs a fact.
  const nameNamesAudience = /\b(women'?s?|men'?s?|girls?'?|boys?'?|kids?'?|unisex)\b/i.test(name);
  if (audience && occasion) metaParts.push(`for ${audience}'s ${occasion} wear`);
  else if (audience && !nameNamesAudience) metaParts.push(`for ${audience}`);
  else if (occasion) metaParts.push(`for ${occasion} wear`);
  if (fabricName) metaParts.push(fabricName);
  if (material) metaParts.push(`${fabricName ? 'in' : 'made of'} ${material}`);
  if (fitWord) metaParts.push(`with a ${fitWord.toLowerCase()} cut`);
  if (designName) metaParts.push(`and ${designName.toLowerCase()}`);
  let meta = metaParts.filter(Boolean).join(' ');
  if (meta) meta = `${meta.charAt(0).toUpperCase()}${meta.slice(1)}.`;
  if (sizes.length && !(sizes.length === 1 && /^(?:free\s?size|fs|one\s?size|os)$/i.test(sizes[0]))) {
    const sizeLine = sizes.length <= 6 ? sizes.join(', ') : `${sizes.slice(0, 3).join(', ')} and more`;
    meta = `${meta} Sizes ${sizeLine}.`.trim();
  }
  if (careText) meta = `${meta} ${clip(sentenceCase(careText), 40)}.`.trim();
  if (!meta) meta = clip(firstSentence(description), 155);
  const seoDescription = clip(meta, 160);

  const siteUrl = (input.siteUrl || 'https://alayainsider.com').replace(/\/$/, '');
  const canonicalUrl = input.slug ? `${siteUrl}/product/${input.slug}` : '';

  // The head noun phrase the product is actually called, minus the audience
  // prefix a search for it does not use.
  const focusKeyword = clip(
    name
      .replace(/^(?:women'?s|men'?s|girls?'?|boys?'?|kids?'?)\s+/i, '')
      .replace(/[.,;:]+$/, '')
      .toLowerCase(),
    60,
  ).replace(/…$/, '');

  return {
    why_we_recommend: whyFallback,
    best_for: bestFor(sections),
    buying_advice: adviceWithUsage,
    benefits,
    specifications,
    seo_title: seoTitle,
    seo_description: seoDescription,
    canonical_url: canonicalUrl,
    focus_keyword: focusKeyword,
  };
}

/**
 * The short description the publisher will accept: the supplier's own teaser
 * with any sentence that carries a superlative ("the best of both worlds")
 * dropped. The display gate already strips those sentences before a shopper
 * sees them; the publish gate refuses the whole product over one, so a row
 * whose teaser happens to contain one could never go live. Dropping the
 * sentence — not the product — is the honest repair.
 */

/**
 * THE SUPPLIER'S TEMPLATE, NOT THE SUPPLIER'S WORDS.
 *
 * Ajio's description generator writes two clauses that say nothing a shopper
 * can use, on every row:
 *
 *   "… perfect for Casual occasion."    <- template collided with its own field
 *   "Suggested care is to Machine wash." <- the FACT is kept, the scaffold is not
 *
 * Both are removed when the teaser is built. No fact is lost: the care
 * instruction survives in the specifications, the buying advice and the meta
 * description.
 */
export function stripSupplierTemplate(text: string | null | undefined): string {
  const input = String(text ?? '');
  if (!input) return '';

  // The care fact is pulled out FIRST so it can be re-attached as its own
  // sentence — splicing it in place left "… Kurta Suit Sets Care: Machine
  // wash.", two facts running together with no full stop between them.
  const care = /\bsuggested care is to\s+([^.]+)\./i.exec(input);
  let body = input.replace(/\bsuggested care is to\s+[^.]+\./gi, ' ');
  // "… perfect for <word> occasion." — the template collided with its own
  // field on this feed, so the clause carries no occasion at all.
  body = body.replace(/\s*perfect for [A-Za-z]+ occasion\./gi, ' ');
  // "Use instruction:" is a new sentence, not a clause glued to the name.
  body = body.replace(/\s*Use instruction:\s*/i, '. How to use: ');
  body = body.replace(/\s{2,}/g, ' ').trim();
  if (body && !/[.!?]$/.test(body)) body = `${body}.`;
  if (care) {
    const fact = sentenceCase(care[1].trim());
    body = body.replace(/[.\s]*$/, '');
    body = body ? `${body}. Care: ${fact}.` : `Care: ${fact}.`;
  }
  return body;
}

/**
 * The supplier's category label, typed again at the end of its own description
 * ("… Kurta & Palazzos Set **Kurta Suit Sets** perfect for …"). The page
 * already shows the category, so the echo is noise. Only the exact label is
 * removed; nothing else moves.
 */
export function stripCategoryEcho(text: string | null | undefined, label: string | null | undefined): string {
  const body = String(text ?? '');
  const want = String(label ?? '').trim();
  if (!body || want.length < 3) return body;
  const escaped = want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\s+${escaped}\\b`, 'i');
  return body.replace(re, '').replace(/\s{2,}/g, ' ').trim();
}

export function describeProduct(f: {
  name: string;
  colour?: string;
  sizes?: string | string[];
  audience?: string;
  occasion?: string;
  careText?: string;
  usage?: string;
  supplierText?: string;
}): { short: string; full: string } {
  const name = String(f.name || '').trim();
  const colour = String(f.colour || '').trim();
  const audience = String(f.audience || '').trim();
  const occasion = String(f.occasion || '').trim();
  const careText = String(f.careText || '').trim();
  const usage = String(f.usage || '').trim();
  const sizes = (Array.isArray(f.sizes) ? f.sizes : parseSizes(f.sizes)).filter(Boolean);
  const namedSizes = sizes.filter((s) => !/^os$/i.test(s));
  const oneSize = namedSizes.length === 1 && /^(?:free\s?size|fs|one\s?size)$/i.test(namedSizes[0]);

  // ── The teaser: what it is, in the words the row uses ───────────────────
  const shortParts: string[] = [];
  // A feed writes "multi", "multicoloured", "off white"; a sentence starts
  // with a capital.
  if (colour) shortParts.push(`${name} in ${sentenceCase(colour)}`);
  else shortParts.push(name);
  if (oneSize) shortParts.push('in one size');
  else if (namedSizes.length) shortParts.push(`available in ${namedSizes.join(', ')}`);
  let short = `${shortParts.join(', ')}.`;
  if (careText) short = `${short} Care: ${sentenceCase(careText)}.`;
  short = clip(short.replace(/\s+/g, ' '), 300);

  // ── The long description: the same facts, as prose ──────────────────────
  const sentences: string[] = [];
  const what = occasion ? `It is styled for ${occasion} wear.` : '';
  sentences.push(`${name}.${what ? ` ${what}` : ''}`.replace(/\s+/g, ' '));

  if (colour || namedSizes.length || oneSize) {
    const lines: string[] = [];
    if (colour) lines.push(`Colour: ${sentenceCase(colour)}`);
    if (oneSize) lines.push('Size: one size');
    else if (namedSizes.length) lines.push(`Sizes: ${namedSizes.join(', ')}`);
    sentences.push(`${lines.join('. ')}.`);
  }
  if (careText) sentences.push(`Care: ${sentenceCase(careText)}.`);
  if (usage) sentences.push(`How to use: ${sentenceCase(usage.replace(/\.\s*$/, ''))}.`);

  // Anything the supplier actually wrote beyond its own title is kept, after
  // the facts — it is their copy, and it is the only place their own words
  // appear on the page.
  const supplier = String(f.supplierText || '').trim();
  if (supplier && supplier.length > name.length + 20) sentences.push(supplier);

  const full = sentences.join(' ').replace(/\s+/g, ' ').trim();
  return { short, full };
}

export function cleanShortDescription(text: string | null | undefined, max = 300): string {
  // Suppliers that list each size as its own SKU write "Available in S size
  // available" on every row — true of the listing, misleading on a product page
  // the shopper is on. Left alone when the text names a real range.
  const repaired = String(text ?? '')
    .replace(/\bavailable in ([A-Za-z0-9]{1,4}) size available\b/gi, (_m, size: string) => `One size (${size})`);
  const raw = repaired.replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const banned = /\b(?:best|ultimate|top pick|editor'?s choice|worth it|buy-it-for-life)\b|\b(?:test|tests|tested|testing|review|reviews|verdict)\b/i;
  const sentences = raw.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const kept = sentences.filter((s) => !banned.test(s));
  const out = (kept.length ? kept.join(' ') : '').trim();
  if (!out) return '';
  return out.length <= max ? out : `${out.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
