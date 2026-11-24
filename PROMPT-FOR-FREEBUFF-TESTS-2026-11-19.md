# Freebuff — one small task, one test file

**Why this prompt exists.** Your last round produced no committable change: writes
landed in a different working directory than the shell, `\n`-escaped blobs were
written straight to disk (four `TS1127: Invalid character` errors), then the files
were deleted and the API route was reverted twice with `git checkout --`.
`git status` at the end said *nothing to commit*. This prompt removes every one of
those failure modes: one directory, one new file, no edits to existing files, one
command per run, and a delivery rule that cannot be satisfied by prose.

---

## 0. Before you touch anything — prove your environment

Run these four commands and paste the output into your report. If any of them
fails, **stop and say so**; do not work around it.

```bash
cd <the cloned repo>          # NOT /tmp, NOT C:\tmp, NOT a Downloads copy
pwd                           # must print the repo path
git remote -v                 # must point at giri843136-cmd/Alaya-Insider-from-scratch
git log -1 --format='%H %s'   # record this sha; it goes in your report
git status --short            # must be empty before you start
```

If `pwd` and the path your tools write to differ, your last round silently edited
a directory that `tsc` was not checking. Fix that first.

## 1. Hard rules

1. **Add exactly one file. Change nothing else.** No edits to `src/lib/price-format.ts`,
   `src/app/**`, `src/components/**`, `package.json`, `jest.config.ts`, or any
   existing test.
2. **No new dependencies.** `jest` + `ts-jest` are already installed; that is all
   you get.
3. **Write the file with your editor tool, not a shell heredoc.** No `cat >`, no
   `printf` with escaped newlines, no single-line blob containing literal `\n`.
   The file must be plain UTF-8 with LF line endings.
4. **Never run `git checkout -- <file>` to silence a compile error.** If your
   change breaks `tsc`, the change is wrong.
5. **Do not invent behaviour.** Every assertion must describe what the code
   already does. If you think the code is wrong, write the failing assertion and
   put the finding in your PR body — do not "fix" the source.
6. **No claim of green without the command output.** "All tests pass" without a
   pasted `Tests: N passed` line and a commit sha is treated as not done.

## 2. The module — and one you must leave alone

**Test this:** `src/lib/price-format.ts`. It has three exports and, verified
today, no test file imports it.

```ts
export function formatLiveAmount(amount: number | null | undefined, currency?: string | null): string
export function asOfLabel(fetchedAtMs: number | null | undefined, store: 'in' | 'us' = 'in'): string
export function liveDisplayFields(
  live: { price: number | null; currency?: string | null; available?: boolean; fetchedAt?: number | null } | null | undefined,
  store?: 'in' | 'us',
): { live_price: number | null; live_currency: string | null; live_fetched_at: number | null; live_available: boolean }
```

These strings appear next to Amazon prices, so "empty string instead of `₹NaN`"
is a customer-facing requirement, not decoration.

**Do not test** `isMarkdownNegotiable` (`src/lib/markdown-negotiation.ts`) — I
checked, `unit-agent-markdown.guard.test.ts` already covers it. Writing a
duplicate file there would be busywork, and duplicates drift apart.

## 3. Verified outputs — do not guess

I ran these on this repo today. Use them as your expectations; **run them yourself
as well**, because `Intl` output depends on the Node build's ICU data.

| Call | Result |
|---|---|
| `formatLiveAmount(1299)` | `₹1,299.00` |
| `formatLiveAmount(129900)` | `₹1,29,900.00` — Indian grouping, two digits before the final group |
| `formatLiveAmount(1e12)` | `₹10,00,00,00,00,000.00` — lakh/crore grouping all the way up |
| `formatLiveAmount(129900, 'USD')` | `$129,900.00` |
| `formatLiveAmount(1299.999)` | `₹1,300.00` — rounds to 2 decimals |
| `formatLiveAmount(0.01)` | `₹0.01` |
| `formatLiveAmount(null)` / `(undefined)` / `(NaN)` | `''` |
| `formatLiveAmount(0)` | `₹0.00` |
| `formatLiveAmount(-5)` | `-₹5.00` |
| `formatLiveAmount(1299, 'XYZ')` | `XYZ 1,299.00` — the catch branch, no throw |
| `asOfLabel(null)` / `(0)` | `''` |
| `asOfLabel(Date.UTC(2026,8,3,8,0), 'us')` | `as of 3 Sept 2026, 8:00 am UTC` |
| `asOfLabel(Date.UTC(2026,8,3,8,0), 'in')` | `as of 3 Sept 2026, 1:30 pm IST` — note **Sept**, not `Sep` |
| `liveDisplayFields(null)` | `{ live_price: null, live_currency: null, live_fetched_at: null, live_available: false }` |
| `liveDisplayFields({ price: null })` | same all-null shape, `live_available: false` |
| `liveDisplayFields({ price: 1299, currency: 'USD', available: true, fetchedAt: 1 })` | passes all four through |

**ICU note.** On a Node build without full ICU, `₹1,299.00` can come out as
`INR 1,299.00`. For the currency assertions, prefer invariants that hold either
way: the string is non-empty, contains `1,299`, and contains no `NaN` or
`undefined`. Pin the exact glyph only if your run produces it — and say which you
chose.

## 4. What the test must contain

At least **20 assertions**, covering:

- **happy path** — the calls in the table;
- **boundaries** — `0`, `0.01`, negative, `1e12`, `1299.999`;
- **failure/garbage input** — `null`, `undefined`, `NaN`, `''`, a currency code
  that does not exist (`'XYZ'`), a store value that is neither `'in'` nor `'us'`
  (read the code first, then assert what it actually does — do not guess);
- **determinism** — call the same function twice with the same input and assert
  equal output (these run in SSR and must not drift);
- **no leakage** — the returned string never contains `NaN`, `undefined`, or
  `[object Object]`;
- **shape** — `liveDisplayFields` always returns exactly those four keys, never a
  partial object, for every input in the table.

Two or three `test.each` tables are better than 30 copy-pasted `it()` blocks.

## 5. The file to create

```
src/lib/__tests__/unit-price-format.test.ts
```

Follow the existing style in `src/lib/__tests__/` — see `unit-search-input.test.ts`
for the header-comment convention: a short block explaining *why the behaviour
matters to a customer*, not a restatement of what the code does. Import via the
`@/` alias.

## 6. Verification — one command at a time

Your last round ran `jest` across the whole suite, hit `spawn UNKNOWN`, then
reported the suite green after one file. Do it this way instead:

```bash
npx jest src/lib/__tests__/unit-price-format.test.ts --silent
npx tsc --noEmit
npx eslint src/lib/__tests__/unit-price-format.test.ts
```

All three must pass. Do **not** run the whole suite — it needs a built app and a
seeded database, and it is not your job here.

## 7. Delivery — the only acceptable definition of done

```bash
git add src/lib/__tests__/unit-price-format.test.ts
git commit -m "Tests: cover price formatting and as-of labels (pure)"
git push -u origin HEAD:freebuff/tests-price-format
```

Then report, in this exact shape:

```
BRANCH:  freebuff/tests-price-format
COMMIT:  <full sha from git log -1 --format=%H>
FILES:   <git show --stat --oneline HEAD output>
JEST:    <verbatim "Tests: N passed, N total" line>
TSC:     <verbatim output — empty means clean>
ESLINT:  <verbatim summary line>
ICU:     <exact glyph, or the fallback variant you chose for the ₹ assertions>
FINDINGS: <anything the tests revealed about the source, or "none">
```

If the push fails, write **PUSH FAILED: <error>** and stop. An unpushed branch is
worthless; saying "done" without a sha is worse.

## 8. Checklist — copy this into your reply and tick each line

```
[ ] pwd is the cloned repo (not /tmp, not Downloads)
[ ] git status was clean before I started
[ ] I created exactly 1 file and edited none
[ ] the file is UTF-8/LF, written by the editor tool
[ ] the test file passes, output pasted
[ ] tsc --noEmit clean
[ ] eslint on that file: 0 errors
[ ] committed, pushed, committed sha pasted
[ ] no source file changed
```

Anything you cannot tick, say why in one line. Nine ticks and a sha is a good
round; nine ticks without a sha is not.
