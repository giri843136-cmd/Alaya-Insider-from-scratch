/**
 * Admin select-option data contract (owner brand-bug step 5, 2026-09-21).
 *
 * THE LESSON THAT SHAPES THIS CONTRACT: the reproduced failure was NOT a
 * missing label and NOT missing JSX. ProductEditor.tsx:357 always read
 * <option key={b.id} value={b.id}>{b.name}</option> — the label was present
 * and the value-binding was present AS JSX — but the rows behind it carried
 * NO `id`, so React rendered <option value={undefined}> and the browser
 * substituted the option's TEXT ("Le Creuset"), which FK validation rejects.
 * A test that selects by visible label alone would PASS on that broken tree,
 * because the label was there. The guard therefore asserts the DATA the JSX
 * renders, not the JSX and not the label:
 *
 *   LAYER 1 (markup-equivalent): every option row carries a non-empty id
 *   and a non-empty label — i.e. NO rendered <option> can end up with an
 *   absent or empty value attribute. This layer fails against the pre-fix
 *   tree by construction (the rows had no id) — it is the assertion the
 *   broken tree cannot pass.
 *
 *   LAYER 2 (disk): the saved row must carry the id matching the selected
 *   option's value — asserted in admin-select-contract.test.ts against the
 *   real schema through the real admin handlers.
 *
 * A test that cannot fail against the pre-fix tree is not a guard; layer 1
 * is exactly the check the broken tree fails.
 */

export interface SelectOptionRow {
  id?: unknown;
  name?: unknown;
  [key: string]: unknown;
}

export type OptionContractProblem =
  | 'missing-id'
  | 'empty-id'
  | 'non-string-id'
  | 'missing-label'
  | 'empty-label';

export interface OptionContractFailure {
  index: number;
  /** Short label-first description of the offending row (no large payloads). */
  row: string;
  problem: OptionContractProblem;
}

/**
 * Validate the rows an admin select renders as <option> elements.
 * Returns every violation; an empty array means every rendered option will
 * have a real value attribute and a visible label.
 */
export function validateSelectOptionContract(rows: unknown): OptionContractFailure[] {
  const failures: OptionContractFailure[] = [];
  if (!Array.isArray(rows)) {
    return [{ index: -1, row: String(rows).slice(0, 80), problem: 'missing-id' }];
  }
  rows.forEach((raw, i) => {
    const r = raw as SelectOptionRow;
    const desc = JSON.stringify({ name: r?.name ?? null, id: r?.id ?? null }).slice(0, 90);
    if (r?.id === undefined || r?.id === null) {
      failures.push({ index: i, row: desc, problem: 'missing-id' });
    } else if (typeof r.id !== 'string' && typeof r.id !== 'number') {
      failures.push({ index: i, row: desc, problem: 'non-string-id' });
    } else if (String(r.id).trim() === '') {
      failures.push({ index: i, row: desc, problem: 'empty-id' });
    }
    if (typeof r?.name !== 'string') {
      failures.push({ index: i, row: desc, problem: 'missing-label' });
    } else if (r.name.trim() === '') {
      failures.push({ index: i, row: desc, problem: 'empty-label' });
    }
  });
  return failures;
}

/**
 * LAYER 2 helper (pure): does the saved row carry exactly the id of the
 * option whose value was submitted? Tests assert on this with expect().
 */
export function savedRowCarriesSelectedId(
  savedIdValue: unknown,
  submittedOptionValue: unknown,
): boolean {
  return String(savedIdValue) === String(submittedOptionValue);
}
