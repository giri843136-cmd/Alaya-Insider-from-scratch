# PROMPT — Fix the `/llms.txt` middleware workaround, reconcile the branch, and finish the two items that need your access

Copy everything below the line. It assumes the agent has shell access to the repo, the VPS, and a
browser/network. Every command is meant to be run and its output pasted into the report.

---

## ROLE

You are fixing a **workaround that should not exist**, reconciling a stale branch with `main`, and
finishing two tasks that require access this environment did not have (the hosting dashboard, and a
PageSpeed API key). You are not adding features. Smaller, verifiable diffs beat clever ones.

---

## STATE OF `main` — verified, do not re-derive

| Fact | Value |
|---|---|
| Repo / branch | `giri843136-cmd/Alaya-Insider-from-scratch`, `main` |
| **Current `main` tip** | **`50c8646`** (merge of PR #61) |
| Stack | Next.js **16.4.6**, App Router, React 18, npm (`npm ci`), **SQLite via `better-sqlite3`** — no Supabase anywhere |
| Host | VPS running `next start`; persistent `data/` and `uploads/` |
| Test baseline | `npx jest --silent` → **1048 passing, 9 failing suites**, all 9 failing before any change you make |
| Lint baseline | `npm run lint` → **0 errors, 23 warnings** — do not "fix" the warnings |

### What `main` already does correctly

- `src/app/llms.txt/route.ts` — database-driven `/llms.txt` in the llmstxt.org shape. **Works in `next dev` (Turbopack) and in `next start`: measured 200 `text/plain; charset=utf-8` in both this week.**
- `src/app/robots.txt/route.ts` — same allow/disallow + sitemap as before, plus `Content-Signal: search=yes, ai-input=yes, ai-train=no`.
- `src/lib/structured-data.ts` + per-page graphs (Organization, WebSite, WebPage, CollectionPage+ItemList, AboutPage, ContactPage, BreadcrumbList). `Product` has **no** `offers` — by policy.
- `src/lib/markdown-negotiation.ts`, `src/lib/agent-markdown.ts`, `src/app/md/[[...path]]/route.ts`, and one branch in `src/middleware.ts`: `Accept: text/markdown` → markdown twin, `noindex`, `Vary: Accept`.
- Guards: `unit-ai-visibility`, `unit-agent-markdown`, `unit-homepage-band`.

---

## TASK 1 — Delete the `/llms.txt` middleware workaround (highest priority)

The branch under review contains a fallback in `src/middleware.ts` that answers `/llms.txt` with a
hardcoded list of department links, added because `/llms.txt` was reported as a 404 in dev. **That
report does not reproduce**: the route handler answers 200 in both dev and production. The fallback
now shadows a working route and duplicates content that lives in the database.

**1a. Find it.**
```bash
git switch main && git pull --ff-only
grep -n "llms" src/middleware.ts
```
Expect nothing on `main`. Then look at the review branch:
```bash
git fetch origin && git log --oneline origin/main..origin/<review-branch> | head -20
git diff origin/main...origin/<review-branch> -- src/middleware.ts
```

**1b. Remove it.** Delete the whole `/llms.txt` block from `src/middleware.ts` — the `if (pathname === '/llms.txt')` (or equivalent) branch and any department-name string array it introduced. Nothing else in the middleware may change: the admin gate, the 410 tombstone, the trailing-slash 308, the cache headers and the `x-app-rev` header must survive byte-for-byte.

Do **not** replace it with a rewrite to the route handler. There is nothing to rewrite.

**1c. Prove the route handler is the only source.**
```bash
npm ci && rm -rf .next && npm run build && npm start &
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:3000/llms.txt
curl -s http://127.0.0.1:3000/llms.txt | head -5
```
Expected body, line 1 onward:
```
# Alaya Insider

> Alaya Insider is an independent editorial shopping guide. …

Prices: this site does not store or republish retailer prices …
```
Discriminator against the workaround — this line exists **only** in the database-driven version:
```bash
curl -s https://alayainsider.com/llms.txt | grep -c "Prices: this site does not store"
# 1 = route handler is serving · 0 = the middleware copy is still winning
```

**1d. Dev-mode check, on the fixed tree.**
```bash
npm run dev &   # Turbopack
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:3000/llms.txt
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/robots.txt
```
Both must be 200. If you genuinely see a 404 here, capture the **exact** URL, the Accept header and
the dev-server console output — that is a real finding and it changes the plan. Do not re-add a
middleware copy on the strength of a single observation.

---

## TASK 2 — Reconcile the review branch with `main`, then re-run the gates

The review branch was cut from an older `main` and carries its own commit (`3dc7316`). Bring it up to
date without rewriting published history:

```bash
git switch <review-branch>
git fetch origin
git rebase origin/main            # or: git merge origin/main — rebase preferred if the branch is unshared
git status                        # resolve only real conflicts; middleware.ts should take main's version minus your Task 1 deletion
npx tsc --noEmit
npm run lint                      # 0 errors, 23 warnings
rm -rf .next && npm run build
npx jest --silent                 # expect 1048 passing, the same 9 failing suites
```

**Numbers must come from these commands.** Two figures in the previous status report were wrong and
must be corrected in the new one: "101 passing" (the suite passes ~1048 tests) and "sha=3dc7316"
(that is a local commit, not `main`; verify with `git rev-parse --short HEAD` and
`cat .next/build-marker.json`).

---

## TASK 3 — Deploy, and prove which commit the host is serving

```bash
git switch main && git pull --ff-only
npm ci && rm -rf .next && npm run build
cat .next/build-marker.json                      # sha must be 50c8646…
pm2 restart <app> || systemctl restart <app>     # however this host runs it
```

Then verify **from outside**:
```bash
curl -sI https://alayainsider.com/ | grep -i x-app-rev        # must be the short sha of this build
curl -s  https://alayainsider.com/robots.txt | grep Content-Signal
curl -s  https://alayainsider.com/llms.txt | head -3
curl -s -D - -o /dev/null -H 'Accept: text/markdown' https://alayainsider.com/about \
  | grep -iE 'content-type|vary|x-robots-tag'
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://alayainsider.com/about   # text/html
```
Open `/admin/art` and read the `panel-build` chip — it must show the same sha. If the chip and
`x-app-rev` disagree with the build you just made, the deploy did not happen; say so and stop
diagnosing the app.

---

## TASK 4 — Triage the hosting dashboard error (needs your dashboard access)

Classify before changing anything. Collect, in this order, and paste the evidence line:

1. **Build log** for the last failed/successful deploy — is the error produced at build time?
2. **Process manager**: `pm2 logs <app> --lines 200` or `journalctl -u <svc> -n 200 --no-pager`.
3. **App**: any stack trace in the log; note the route and the timestamp.
4. **Reverse proxy**: nginx `error.log` / Caddy log for 502/504/499 around the same timestamp.
5. **Health checks**: `curl -s https://alayainsider.com/api/system-health`, plus whatever URL the dashboard polls.

Ranked candidates on this stack:

- **Missing `AUTH_SECRET`** — the app refuses to serve traffic without it and the middleware throws; from outside this presents as "site is down" and is the single most likely cause.
- **Native module mismatch** — `better-sqlite3` built for a different Node ABI after an upgrade. `Error: Module did not self-load` or `NODE_MODULE_VERSION` in the log. Fix: `npm rebuild better-sqlite3` on the host.
- **Unwritable `data/` or `uploads/`** — SQLite cannot open/write; check `ls -ld data uploads` and the app user.
- **A monitoring probe hitting a slow dynamic route** — if that is it, say so; a probe timeout is not an application error and must not be "fixed" by silencing the probe.

Report the classification — **build / runtime / API / DB / deploy / monitoring** — with the one log
line that proves it, and either the fix or a statement that the error is cosmetic.

---

## TASK 5 — Performance measurement (needs a PageSpeed API key)

The previous attempt hit `429 — quota exceeded`. Get a key (Google Cloud → enable PageSpeed Insights
API), export it **in the shell only** — never in a file, never in the report:
```bash
export PSI_API_KEY='…'    # not echoed, not committed, not pasted into any doc
```

```bash
for u in "https://alayainsider.com/" \
         "https://alayainsider.com/category/electronics" \
         "https://alayainsider.com/product/muji-aroma-diffuser"; do
  for s in mobile desktop; do
    f="/tmp/psi-$(echo "$u$s" | md5sum | cut -c1-8).json"
    curl -s "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=$u&strategy=$s&category=performance&category=seo&category=accessibility&category=best-practices&key=$PSI_API_KEY" -o "$f"
    jq -r --arg u "$u" --arg s "$s" '[
      $u, $s,
      (.lighthouseResult.categories.performance.score*100|round),
      (.lighthouseResult.audits["largest-contentful-paint"].displayValue),
      (.lighthouseResult.audits["cumulative-layout-shift"].displayValue),
      (.lighthouseResult.audits["total-blocking-time"].displayValue),
      (.lighthouseResult.audits["server-response-time"].displayValue),
      (.lighthouseResult.audits["total-byte-weight"].displayValue)
    ] | @tsv' "$f"
  done
done
```
Also capture the **LCP element**:
```bash
jq -r '.lighthouseResult.audits["largest-contentful-paint-element"].details.items[0].items[0].node.snippet' /tmp/psi-<hash>.json
```
And field data (separate from lab — never merge them):
```bash
curl -s -X POST "https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=$PSI_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"origin":"https://alayainsider.com","metrics":["largest_contentful_paint","interaction_to_next_paint","cumulative_layout_shift","first_contentful_paint","time_to_first_byte"]}'
```
If CrUX answers "no data", write **"no field data"** — do not substitute lab numbers.

Baseline to beat: **mobile 76 / desktop 89**. Targets: mobile 90+, desktop 95+.

**Do not resize the banner images.** The owner's instruction is explicit: *"dont tuch banners all images are fited perfectly"*. If LCP turns out to be a banner, the optimisation is `fetchPriority="high"` on the first band panel and nothing else. Report the finding; leave the pixels alone.

---

## TASK 6 — Report (this is what gets read)

One file, `FIX-RESULT-<date>.md`:

1. **`/llms.txt` resolution** — the middleware block removed (paste the diff), the dev check, the
   production check, and the discriminator output (`grep -c "Prices: this site does not store"` → 1).
2. **Branch reconciliation** — rebase result, final `git rev-parse --short HEAD`, and whether the branch
   now sits on top of `50c8646`.
3. **Gates** — tsc, lint (0 errors / 23 warnings), build, jest (1048 passing / same 9 failing). Paste
   the tail line of each command, not a summary of it.
4. **Deploy** — `x-app-rev`, build-marker sha, `panel-build` chip value, and the timestamp of the restart.
5. **Dashboard error** — classification, the evidence line, the fix or the reason none is warranted.
6. **Performance** — the TSV table from Task 5, LCP element, lab vs field clearly separated, compared
   against 76/89. Every number traceable to a command in §5.
7. **Claims audit** — a two-column table: *claim* → *command that proves it*. Any claim without a
   command gets deleted before you send the report.

**Rules for the report:** no invented numbers; "not measured" is a valid entry; no secrets, keys,
tokens or cookies anywhere in it; screenshots only where a number cannot be pasted.

---

## ACCEPTANCE CHECKLIST

- [ ] `grep -c llms src/middleware.ts` → 0.
- [ ] `/llms.txt` is 200 `text/plain` in **dev and production**, and its body contains
      "Prices: this site does not store or republish retailer prices".
- [ ] `src/middleware.ts` differs from `main` only by the deleted block — nothing else touched.
- [ ] Branch rebased on `50c8646`; `npx jest --silent` → 1048 passing, the same 9 failing suites.
- [ ] `x-app-rev` on the live host equals the build-marker sha.
- [ ] Dashboard error classified with an evidence line, or explicitly declared cosmetic.
- [ ] Performance numbers measured, dated, lab/field separated, LCP element named.
- [ ] No banner file was resized.
- [ ] Report contains a claims→command table and no secrets.
