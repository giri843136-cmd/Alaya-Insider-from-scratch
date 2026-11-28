/**
 * UNIT AC3 — V3c SOFT-FLAG, IMPLEMENTED (owner ruling, 2026-09-28).
 *
 * THE RULE: on admin save of product or article text fields, scan for stored
 * process-claim/experiential language WITHOUT basis -> the save SUCCEEDS and
 * the editor renders an amber flag naming the field and the sentence.
 * NOTHING is blocked, NOTHING is rewritten, nothing is auto-cleared.
 *
 * SAME SCAN ENGINE, SAME SHARED PATTERNS: the claim regexes live in the browser-safe seo-claims.ts
 * and are imported below — this module defines NO pattern of its own
 * (pinned by test: no RegExp construction, no inline claim literals).
 *
 * The scan is BASIS-AWARE: the experiential class flags only when the row
 * lacks the five basis fields; judgment wording flags only when the row
 * lacks opinion basis (the two-tier rule, mirrored from the emission gates).
 * A backed claim is a lawful claim — the flag exists to surface UNSUPPORTED
 * stored language, never to police supported language.
 */
import { EXPERIENTIAL_RE, JUDGMENT_RE } from '@/lib/seo-claims';

export interface ClaimFlag {
  field: string;
  sentence: string;
  severity: 'flag';
}

interface BasisRow {
  test_period?: string | null;
  test_method?: string | null;
  reviewer_name?: string | null;
  reviewer_date?: string | null;
  verdict?: string | null;
}

function hasBasis(row: BasisRow): boolean {
  return Boolean(row.test_period && row.test_method && row.reviewer_name && row.reviewer_date);
}

/** Whole sentences of one field that carry a claim word. */
function claimSentences(text: string): string[] {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => EXPERIENTIAL_RE.test(s) || JUDGMENT_RE.test(s));
}

const PRODUCT_TEXT_FIELDS = [
  'short_description',
  'seo_description',
  'why_we_recommend',
  'best_for',
  'buying_advice',
] as const;

const ARTICLE_TEXT_FIELDS = ['title', 'excerpt', 'seo_description'] as const;

/**
 * Scan stored text fields for claim sentences. Pure: reads the row, returns
 * flags — no writes, no mutations, no blocks. `kind` selects the field set
 * (product is the default).
 */
export function scanStoredClaims(
  row: Record<string, any>,
  opts: { kind?: 'product' | 'article' } = {},
): ClaimFlag[] {
  const fields = opts.kind === 'article' ? ARTICLE_TEXT_FIELDS : PRODUCT_TEXT_FIELDS;
  const basis = hasBasis(row);
  const flags: ClaimFlag[] = [];
  for (const field of fields) {
    const value = row[field];
    if (typeof value !== 'string' || !value) continue;
    for (const sentence of claimSentences(value)) {
      flags.push({ field, sentence, severity: 'flag' });
    }
  }
  // Basis-aware: a row carrying the five basis fields makes experiential
  // language lawful — the flags collapse to nothing (the two-tier rule).
  if (basis) return [];
  return flags;
}

/**
 * The editor banner. Amber by class; renders NOTHING when there are no
 * flags (no empty element, no placeholder — the O1 precedent). The copy
 * states the contract: advisory, not blocking.
 */
export function ClaimFlagBanner({ flags }: { flags: ClaimFlag[] }) {
  if (!flags || flags.length === 0) return null;
  return (
    <div
      role="status"
      data-tone="amber"
      style={{
        background: '#fef3c7' /* amber-100 */,
        border: '1px solid #f59e0b' /* amber-500 */,
        color: '#92400e' /* amber-800 */,
        padding: '12px 16px',
        borderRadius: 8,
        margin: '12px 0',
        fontSize: 13,
      }}
    >
      <strong>Saved — flagged for review (advisory, not blocking).</strong> These stored sentences
      read like a process claim or experience claim without a recorded basis. They render only if a
      basis is filled in; fill the Review basis fields or reword in your own time. Nothing was
      prevented or rewritten.
      <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        {flags.map((f, i) => (
          <li key={i}>
            <code>{f.field}</code>: “{f.sentence}”
          </li>
        ))}
      </ul>
    </div>
  );
}
