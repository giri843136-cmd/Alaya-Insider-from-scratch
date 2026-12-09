/**
 * PRODUCT DETAILS — turning one long description string into readable
 * paragraphs, without editing the words.
 *
 * Supplier feeds (and the owner's own sheets) hand over a product description
 * as a single 800–2,300 character run: "FABRIC - Soft Stretch Knit: Crafted
 * with 90% polyester … SILHOUETTE - Curve-Hugging Fit: Designed with …". Shown
 * in one <p> that is a wall of text; shown in NO <p> at all — which is what
 * the site did until now — it is 1,000 characters the shopper never sees.
 *
 * This splits at the seams the writer already put there:
 *   1. an explicit blank line is a paragraph break (the author's own choice);
 *   2. a section label — "FABRIC - ", "STYLING - ", "Delicate Floral Lace
 *      Splicing:" — starts a paragraph;
 *   3. otherwise every two sentences.
 * Nothing is reworded, reordered, truncated or added. A description with no
 * seams at all still comes back as ONE paragraph, verbatim.
 */

import { htmlToText } from '@/lib/html-to-text';
import { sanitizeEditorialHtml } from '@/lib/sanitize-editorial-html';

/** A leading section label: "FABRIC - ", "DESIGN -", "Care & Fit:" … */
const LABEL_AT_START = /^(?:[A-Z][A-Z0-9 &/+'-]{2,28}\s?[-–]\s?|[A-Z][A-Za-z0-9 &/+'-]{2,40}:\s)/;

/** Sentence end followed by a new sentence's capital (or a digit). */
function splitSentences(paragraph: string): string[] {
  return paragraph
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(“"'])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function productDetailParagraphs(text: string | null | undefined, maxParagraphs = 12): string[] {
  const input = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  // Some legacy descriptions contain actual HTML; render its sanitized text,
  // not literal <p> tags. Plain-text supplier descriptions remain untouched.
  const raw = /<\/?(?:p|div|br|ul|ol|li|h[1-6])(?:\s[^>]*)?\s*\/?>/i.test(input)
    ? htmlToText(sanitizeEditorialHtml(input)).replace(/\n/g, '\n\n')
    : input;
  if (!raw) return [];

  const out: string[] = [];
  for (const block of raw.split(/\n{2,}/)) {
    const flat = block.replace(/\s+/g, ' ').trim();
    if (!flat) continue;

    // Sentences, then regrouped: a sentence that opens with a label begins a
    // new paragraph; otherwise two sentences share one.
    const sentences = splitSentences(flat);
    let current = '';
    let sinceBreak = 0;
    for (const sentence of sentences) {
      const startsLabel = LABEL_AT_START.test(sentence);
      if (current && (startsLabel || sinceBreak >= 2)) {
        out.push(current.trim());
        current = '';
        sinceBreak = 0;
      }
      current = current ? `${current} ${sentence}` : sentence;
      sinceBreak += 1;
    }
    if (current.trim()) out.push(current.trim());
  }

  if (out.length <= maxParagraphs) return out;
  // Too many paragraphs would push the page furniture miles down: merge the
  // tail into the last kept paragraph rather than dropping words.
  const kept = out.slice(0, maxParagraphs);
  kept[maxParagraphs - 1] = out.slice(maxParagraphs - 1).join(' ');
  return kept;
}
