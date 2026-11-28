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
export const JUDGMENT_RE = /(worth\\s+it\\??|buy-it-for-life|\\bbest\\b|\\bultimate\\b|top\\s+pick|editor'?s\\s+choice)/i;
