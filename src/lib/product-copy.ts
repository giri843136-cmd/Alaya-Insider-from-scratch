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
  const colour = String(input.colour ?? '').trim().replace(/\s*,\s*/g, ', ');

  const fabricName = fabric?.subtitle ? sentenceCase(fabric.subtitle) : '';
  const fitName = silhouette?.subtitle ? sentenceCase(silhouette.subtitle) : '';
  const fitWord = fitName.replace(/\s+(?:fit|cut)$/i, '');
  const designName = design?.subtitle ? sentenceCase(design.subtitle) : '';

  // ── Specifications: only what the supplier wrote ─────────────────────────
  const specifications: Record<string, string> = {};
  if (colour) specifications.Colour = colour;
  if (sizes.length) specifications.Sizes = sizes.join(', ');
  if (material) specifications.Material = material;
  if (fabricName) specifications.Fabric = fabricName;
  if (fitWord) specifications.Fit = fitWord;
  if (designName) specifications.Design = designName;
  if (care) specifications.Care = clip(care.body.replace(/\.$/, ''), 90);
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
  // A description with no labelled sections still has a first sentence; use it
  // rather than leaving the field — the publish gate requires it — empty.
  const whyFallback = why || clip(firstSentence(description), 180);

  // ── Benefits: the supplier's own feature headings and their first sentence
  const benefits: string[] = [];
  for (const section of [fabric, silhouette, design, styling]) {
    if (!section) continue;
    const heading = section.subtitle ? sentenceCase(section.subtitle) : sentenceCase(section.label);
    const line = clip(firstSentence(section.body), 130);
    const full = line ? `${heading}: ${line}` : heading;
    if (full && !benefits.includes(full)) benefits.push(full);
  }

  // ── Buying advice: sizing, colour, care — the things a buyer checks ──────
  const advice: string[] = [];
  if (sizes.length) advice.push(`Available in sizes ${sizes.join(', ')}.`);
  if (colour) advice.push(`Colour shown: ${colour}.`);
  if (care) advice.push(`Care: ${clip(care.body.replace(/\.$/, ''), 90)}.`);
  const buying = advice.join(' ');

  // ── SEO ─────────────────────────────────────────────────────────────────
  const name = String(input.name ?? '').trim();
  const withSite = name ? `${name} | Alaya Insider` : '';
  const trimmedName = clip(name, 60)
    .replace(/…$/, '')
    .replace(/\s+(?:with|and|for|in|on|of|the|a|an|&)$/i, '')
    .trim();
  const seoTitle = withSite.length <= 60 ? withSite : trimmedName;

  const metaParts: string[] = [];
  if (fabricName) metaParts.push(fabricName);
  if (material) metaParts.push(`${fabricName ? 'in' : 'Made of'} ${material}`);
  metaParts.push(fitWord ? `with a ${fitWord.toLowerCase()} cut` : '');
  if (designName) metaParts.push(`and ${designName.toLowerCase()}`);
  let meta = metaParts.filter(Boolean).join(' ');
  if (meta) meta = `${meta.charAt(0).toUpperCase()}${meta.slice(1)}.`;
  if (sizes.length) {
    const sizeLine = sizes.length <= 6 ? sizes.join(', ') : `${sizes.slice(0, 3).join(', ')} and more`;
    meta = `${meta} Sizes ${sizeLine}.`.trim();
  }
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
    buying_advice: buying,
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
export function cleanShortDescription(text: string | null | undefined, max = 300): string {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const banned = /\b(?:best|ultimate|top pick|editor'?s choice|worth it|buy-it-for-life)\b|\b(?:test|tests|tested|testing|review|reviews|verdict)\b/i;
  const sentences = raw.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const kept = sentences.filter((s) => !banned.test(s));
  const out = (kept.length ? kept.join(' ') : '').trim();
  if (!out) return '';
  return out.length <= max ? out : `${out.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
