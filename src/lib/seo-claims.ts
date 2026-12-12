/**
 * Browser-safe shared claim patterns used by SEO title generation and the
 * admin's advisory claim flag. Keep this module free of Node built-ins so a
 * client component can import it without pulling server-only helpers into its
 * bundle.
 */

// Experiential claims: stripped from generated titles unless a review basis
// is present. The admin advisory flag uses these exact same patterns.
export const EXPERIENTIAL_RE = new RegExp(
  [
    'honest\\s+review',
    'honest\\s+verdict',
    'our\\s+verdict',
    'we\\s+recommend',
    'our\\s+recommendation',
    'we\\s+tested',
    'after\\s+\\d+\\s*(days?|weeks?|months?|years?)\\s+(of\\s+)?testing',
    '\\btest(?:s|ed|ing)?\\b',
    '(?:two|three|four|five|six|seven|eight|nine|ten|\\d+)[\\s-]*(?:weeks?|months?|years?)[\\s-]*(?:long[\\s-]*)?(?:of[\\s-]+)?(?:test|trial|review|use)',
    '\\breview\\b',
    'honest\\s+take',
    'our\\s+honest\\s+recommendation',
    'our\\s+(?:\\w+\\s+)?recommendation',
  ].join('|'),
  'i',
);

// Judgment claims: stripped only when the row lacks the required opinion basis.
export const JUDGMENT_RE = /(worth\s+it\??|buy-it-for-life|\bbest\b|\bultimate\b|top\s+pick|editor'?s\s+choice)/i;

/**
 * REMOVING A CLAIM WITHOUT MANGLING THE COPY (owner publish attempt,
 * 2026-11-30). His meta description read:
 *
 *   "Ekouaer short-sleeve button-down pyjama set review: 95% rayon, XS to 3XL,
 *    9,586 ratings at 4.6, sizing and washing notes."
 *
 * That does claim a review, so the publish gate was right to stop it — but the
 * remedy on offer was "fill test_period, test_method, reviewer_name,
 * reviewer_date", i.e. invent a review or hand-edit the cell. Both are worse
 * than what the sentence actually needs: the word "review" is a SECTION LABEL,
 * and a label can simply be honest.
 *
 * So: a claim word followed by a colon becomes "details" (the useful sentence
 * survives, minus the claim). Anything else that carries a claim is a sentence
 * about our experience, and prose excision mangles ("We tested it for two
 * weeks in Mumbai" minus the claim is gibberish), so that sentence goes whole —
 * the same rule the display stripper already applies. If nothing survives, the
 * caller is told, and the operator writes what the product IS.
 *
 * Browser-safe: the admin editor runs this on the form before it re-publishes.
 */
const CLAIM_LABEL_RE = /\b(?:honest\s+)?(?:reviews?|tests?|tested|testing|verdict|take)\b\s*:/gi;

export function removeClaimsFromText(text: string): { text: string; removed: string[] } {
  if (!text || !text.trim()) return { text, removed: [] };
  const removed: string[] = [];

  let out = text.replace(CLAIM_LABEL_RE, (match) => {
    removed.push(match.trim());
    return 'details:';
  });

  const sentences = out.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((sentence) => {
    if (!EXPERIENTIAL_RE.test(sentence) && !JUDGMENT_RE.test(sentence)) return true;
    removed.push(sentence.trim());
    return false;
  });

  return { text: kept.join(' ').trim(), removed };
}
