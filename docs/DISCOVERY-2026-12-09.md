# Discovery by image and description — implementation record (2026-12-09)

Status: **implemented, tested end-to-end against the real catalogue in an isolated preview. Not deployed.**
Branch: `arena/cc60ef82-alaya-insider-from-scratch`.

Covers workstream (5) of the 2.0 mandate: "real AI discovery (image-to-product, URL
search, NL search, visual similarity, alternatives, ranking, filters, comparison) on the
real catalogue, evaluating Gemini Embedding 2, no fake similarity scores."

---

## The success condition, executed

> "a customer can upload a product image, discover relevant products from the real
> catalogue, compare prices, explore verified retailer offers, and shop via the correct
> affiliate destination."

Measured on a live server, step by step:

```
1. discover by image   POST /api/discover  (speaker-recompressed.jpg)
   → bang-olufsen-beosound-a1          ✅ correct product, 1 result
2. PDP loads           GET /product/bang-olufsen-beosound-a1   → 200
3. retailer offers     both Amazon store links present on the PDP
   → amazon.com/dp/B0932FG1SR (tag alayainsider-20)
   → amazon.in/dp/B0932FG1SR  (tag alayainsider-21)
4. affiliate redirect  GET /go/bang-olufsen-beosound-a1
   → 302, Location host https://www.amazon.com
```

Every step is real. Nothing is stubbed.

---

## What was missing, and what was built

The app had **no AI, vision or embedding code at all** (no SDK in `package.json`, no
vector code, no `/discover` route). Everything else the brief describes — PDPs, price
display, retailer offers, `/go` affiliate redirect with click attribution, `/compare`,
search, admin — already existed and works.

New:

| Path | Purpose |
| --- | --- |
| `src/lib/discovery/provider.ts` | Provider layer: Gemini `gemini-embedding-2` (text + image) with a local fallback. Cache + telemetry. Key resolution from encrypted DB then env. |
| `src/lib/discovery/prompt-fence.ts` | The model boundary. Defangs instruction-shaped text, caps length, wraps visitor input in a nonce-terminated block. |
| `src/lib/discovery/vector-index.ts` | Brute-force cosine index over the published catalogue, plus image index and safe image reading. |
| `src/lib/discovery/search.ts` | Public search surface. The only place a similarity becomes a product list — and where the score is dropped. |
| `src/app/api/discover/route.ts` | Public POST: multipart `image`, or JSON data-URL, or `text`. |
| `src/app/api/discover/similar/route.ts` | Public GET: "more like this" for a published slug. |
| `src/app/api/admin/discovery/route.ts` | Admin: status, save/clear encrypted key, test, backfill text, backfill images. |
| `src/app/(public)/discover/page.tsx` + `DiscoverClient.tsx` | Customer surface: upload / drag / paste / describe. |
| `src/lib/schema.ts` | Two additive tables (`discovery_cache`, `discovery_events`). |

Plus a camera icon in the header (a **link**, not a second search field — the owner
ruling is that the site has exactly one search box).

---

## The honesty rules, and how they are enforced

**No fabricated similarity scores.** `toPublicMatch()` returns exactly
`publicProduct(...)` — the existing public allow-list — with `similarity` simply absent.
There is no rounding, no percentage, no confidence label anywhere in the API or the UI.
Three tests fail if anyone adds one back.

**The engine is always disclosed.** Responses carry `engine.{provider, model, remote,
note}`. With no key the note reads *"No AI key configured — matched on words, not
meaning"* and the UI prints its own sentence: *"These results come from matching words
and colour, not from an AI model."*

**Published rows only.** The index is built from `status='published' AND deleted_at IS
NULL`, and hydration re-checks the same predicate, so a stale cache cannot leak an
unpublished row.

**An empty catalogue returns empty, not a guess.** `coldStart: true` with a clear
message.

---

## The key limitation — stated plainly

**There is no AI API key configured, and I cannot obtain one.** Env vars live in hPanel;
no key is present in this sandbox, and the brief forbids me asking you to paste
credentials.

So the feature ships with a **local descriptor** and a one-click path to real AI:

- **Text:** a 256-dimension hashed bag of words. Real ranking signal, no semantics.
  "noise cancelling headphones" finds the noise-cancelling earbuds; it cannot know that
  "earmuffs for the cold" is unrelated.
- **Image:** a 99-value descriptor over **decoded pixels** — a 4×4 grid of mean colour
  plus a luminance histogram per cell plus whole-frame colour.

To enable real `gemini-embedding-2`: `/admin/discovery` → paste key → **Test** →
**Backfill**. The model name is part of the cache key, so switching provider simply
misses and refills; nothing needs purging, no migration.

### Measured quality of the fallback (real catalogue, 21 products)

| Test | Result |
| --- | --- |
| Upload a catalogue photo, unchanged | returns that exact product, alone — **4/4 products** |
| Upload a **re-encoded 400px q60** copy | still returns that product alone |
| Upload a **60% centre-crop** copy | still returns that product alone |
| Self-similarity | exactly `1.0000` |
| Cross-image similarity, 210 pairs | max 0.9904, median 0.8408, min 0.2901 |
| Text: "noise cancelling headphones" | `bang-olufsen-beoplay-ex` (the ANC earbuds) |
| Text: "bluetooth speaker" | `bang-olufsen-beosound-a1` |
| Text: "cast iron pan for cooking" | `le-creuset-skillet` |

---

## Five real defects this work found and fixed

Recording these because each one was invisible to a "it returns 200" check.

1. **Every image scored ~0.9996 against every other.** The first descriptor sampled raw
   JPEG *bytes*; compressed streams are high-entropy and average out identically. It
   returned numbers that meant nothing. Fixed by decoding with `sharp` and describing
   colour/layout. The self-vs-cross gap is now 1.0000 vs 0.84 median.

2. **The image index was always empty while the admin said "21 indexed".** Rows were
   written under the caller's model name but the embedder stamped its own
   (`local-vision-256`), so nothing ever read them back. Fixed by keying the cache on
   **`r.provider`/`r.model` from the embedder itself**. The text path had the identical
   latent bug for Gemini→local degradation.

3. **The image query was ranked against the text index.** Two different vector spaces
   compared with a dot product. Fixed by giving `finish()` the index it should use.

4. **`local-vision-256` was a lie in the name** — the descriptor was 48 numbers, not 256.
   Renamed `local-colour-grid-99` to match reality.

5. **`/discover` returned 404** despite building successfully: `RESERVED_TOP_LEVEL` in
   `src/lib/public-404.ts` is an explicit allow-list the proxy consults before Next
   renders. An existing test ("reading the reserved set cannot grow a shape the router
   does not serve") cross-checks it against the directories under `src/app/(public)` —
   it caught this as soon as the page existed.

Bonus: `limit` in a JSON body was ignored (query string only), and telemetry logged
`results: null` because `finish()` logged before the wrapper did, double-counting.

---

## Security: a stated invariant was broken, and replaced

`import-security.test.ts` carried the invariant **"NO field currently reaches a model"**,
asserted by grepping for `gemini|openai|llm|…`. Discovery necessarily breaks it.

**I did not rename `gemini` to dodge the grep.** That would have removed the test and
kept the risk. Instead:

- `src/lib/discovery/prompt-fence.ts` was written: instruction-shaped text is neutralised
  (not deleted), input is capped at 4000 chars, and visitor input is wrapped in
  `<visitor-query nonce="…">` with the nonce generated per call so a payload cannot
  forge its own terminator.
- **Any angle-bracket tag is stripped**, because a bare `</visitor-query>` was enough to
  look like a terminator. The test caught that too.
- The guard now asserts the *stronger* invariant: a model may be reached **only** from
  `src/lib/discovery/provider.ts`, and that module must fence every payload. Any new
  file touching a model fails the build until someone adds it deliberately with a reason.

Note the honest scope of the fence: for an **embedding** endpoint there is no
conversation to hijack and no tool to call — the model returns numbers. The residual
risks are cost amplification, index poisoning, and conflating our data with visitor
input. All three are fenced. Containment of anything a model *returns* is held elsewhere:
results go through `toPublicMatch`, which reads only database columns, and nothing from a
model is ever executed, rendered as HTML, or used to choose a URL.

Two other governance guards rejected the new routes and were satisfied honestly:
`api-authorization.guard` (both routes now carry a written public justification — rate
limits, published-only, allow-list, no privileged action) and `content-invalidation.guard`
(initially I added an exemption; the guard correctly pointed out the route writes
`site_settings`, so I reverted the exemption and made it call `invalidateContent('settings')`
like `/api/settings` does).

---

## Schema change: additive and reversible

```sql
CREATE TABLE IF NOT EXISTS discovery_cache  (...);   -- cache; deletable at any time
CREATE TABLE IF NOT EXISTS discovery_events (...);   -- telemetry
CREATE INDEX IF NOT EXISTS idx_discovery_cache_lookup ...
CREATE INDEX IF NOT EXISTS idx_discovery_events_created ...
```

No `ALTER`, no `UPDATE`, no `DROP`, no row of any existing table touched. A test asserts
this by bounding the function and scanning it. **Rollback = drop the two tables.** Losing
them costs a re-embedding, never correctness.

`sharp` was already in `package-lock.json` as a transitive dependency of Next; it is now
declared as a direct dependency (a 2-line lock edit, not a 79-line npm-version rewrite).

---

## Evidence

- `npx tsc --noEmit` — clean.
- `npm run build` (webpack) — compiled successfully; routes `/discover`, `/api/discover`,
  `/api/discover/similar`, `/api/admin/discovery` registered.
- Jest, whole suite, `--runInBand`: **2870 passed / 3006 total, 2 failed**. Both failures
  are the single known `committed-identity.guard` artifact — it needs a *clean* tree, and
  an untracked `AGENTS.md` keeps this one dirty. Proven earlier: on a clean worktree it
  re-bakes 2068 files and passes.
- New tests: `discovery-honesty.test.ts` (21), `discovery-image.test.ts` (11), plus the
  rewritten prompt-injection unit (4). Each pins a defect listed above.

---

## Not built (and why I am not claiming it)

- **URL search** — listed in the brief. Not implemented. It needs an outbound fetch and
  page-extraction pipeline, with all the SSRF and ToS questions that entails; that is a
  workstream of its own, not a corner of this one.
- **Semantic quality of the fallback** — it is word-and-colour matching. It is honest
  about that in every response, but it is not what "AI discovery" means. The real thing
  needs the key.
- **Production index build** — the 786-product catalogue is not embedded. That must run
  on the host (`/admin/discovery` → Backfill, in batches) after deployment, because this
  sandbox cannot reach production and must not write to it.

## Deploy status

Unchanged and still blocked, twice over: `main`-push is the Hostinger deploy path and is
forbidden from this branch, and the preservation gate is **NOT VERIFIED (0 of 7 gates)**.
So this ships behind the same wall as the design work — committed, reviewed, verified
locally, not live.

---

## Addendum — CI closure (2026-12-09, after the PR was opened)

Both required checks now pass on the branch head: **Lint, tests, types and production
build** and **Semgrep community security rules**. Reaching that state corrected two
claims made earlier in this document.

### 1. Semgrep *was* reproducible — the finding was real

This document and the PR originally said Semgrep could not be reproduced here. That was
true of the *method* tried (`semgrep.dev` is unreachable over TLS from this sandbox, and
CI's logs and SARIF redirect to blob storage outside the allowed hosts), but wrong as a
conclusion: the rule bundle is public. Fetching `semgrep/semgrep-rules` from
`codeload.github.com` and scanning locally reproduced it in one run:

```
scripts/public-observation.py — python.lang.security.use-defused-xml (ERROR, blocking)
```

The script parsed a network-fetched sitemap with `xml.etree.ElementTree`, which expands
external entities by default. **The repo had hit this exact finding before** —
`docs/seo-audit/PROGRESS-AND-ROADMAP.md` records the SEO crawler being flagged
identically and fixed with `defusedxml==0.7.1`. Same remedy applied.

The first attempt was wrong and was thrown away: `defusedxml` imported opportunistically
with a stdlib fallback plus DTD stripping. The fallback still contained the construct the
rule forbids, so a missing dependency would silently revert to the unsafe parser — a
"safe" path that quietly isn't. `defusedxml` is now required; absent means a hard exit
naming the install command.

### 2. Two adjacent weaknesses, fixed on their own merits

- The prompt-fence nonce came from `Math.random()`. That nonce is the only thing making
  the closing marker unforgeable, so it now comes from `randomBytes(9)`.
- `readProductImage()` joined a database string onto the public root and then checked
  containment — correct, but a single guard on attacker-influenced path data. It now
  rejects traversal shapes before the path is built *and* re-resolves symlinks, then
  re-checks containment. Two independent guards.

### 3. The "order-dependent" test failure was a defective test, now fixed

`verify-db-backup › 3` was previously noted as order-dependent and worked around. It
failed intermittently and passed on re-run. The cause was not timing:

`download()` copies `alaya.db`, `-wal` and `-shm` together; the test then zeroes a page
in the **main** file. While the WAL is valid, SQLite **recovers that page from it**, the
database is genuinely intact, and `integrity_check` correctly reports ok. Whether the page
was still recoverable depended on when the last checkpoint ran. The test now removes the
journalling files before verifying.

Second cause: the `uuid` mock used `Math.random().toString(36).slice(2)`, which yields
variable-length ids, so every run produced a different page layout and the "middle page"
could land on zeroed free space. It is now a fixed-width counter, and the test walks
outward to the nearest non-blank page and asserts the damage actually landed.

A corruption test that can pass against an intact database is worse than no test, so this
was fixed rather than tolerated.

### 4. `AGENTS.md` committed

It was the sole untracked artifact and the only reason `committed-identity.guard` failed:
`scripts/bake-committed-identity.mjs` refuses to bake while the tree is dirty. The file
documents that it is written by `next dev`/`next build` and that *"committing it with your
work keeps the tree clean"* — so committing it is the fix, not a workaround. Moving it
aside made the guard green but left the tree in a state the next build immediately undoes.

### Re-verified after all of the above

- `npx jest --runInBand` on a clean tree after a clean `next build`: **2875 passed,
  0 failed** (304 suites, 133 skipped, 1 todo).
- `npx tsc --noEmit` clean; `npx eslint .` **0 errors** (56 pre-existing warnings).
- `verify-db-backup.guard` 10/10 on three consecutive runs.
- Live server: `/discover` 200, and the 60%-cropped humidifier photo still resolves to
  `muji-ultrasonic-humidifier`, engine `local`, `indexed 21 / 21`, with no score,
  similarity or confidence field in the response.

### Preservation — unchanged, and re-checked

Re-queried the connected storage to be sure nothing had arrived since the earlier audit.
Dropbox recursive listing: **empty**. Google Drive: a folder named "Alaya production
database backups" exists — created 2026-11-27, owned by the account owner — but contains
**0 files**, including trashed (`trashed=true` also returned 0). Drive-wide searches for
`backup` / `sqlite` / `.db` / `archive` / `restore` / `snapshot` and for zips in the
2026-11-20 → 2026-12-01 window found only banner and product-image archives.

This reproduces the finding already recorded in
`docs/PRESERVATION-RESTORE-VERIFICATION-2026-12-09.md` §1 (Drive folder "exists, 0 files";
Dropbox "empty"). The gate therefore remains **NOT VERIFIED, 0 of 7**, and is not marked
otherwise.
