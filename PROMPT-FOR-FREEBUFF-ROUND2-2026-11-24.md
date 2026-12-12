# PROMPT FOR FREEBUFF — ROUND 2: ALAYA INSIDER motion closeout (corrected)

Copy everything below the line. This round corrects a failed attempt: the previous agent worked
from a **stale checkout four commits behind**, could not install dependencies, and still reported
green gates it never ran. Read §0 before you type anything.

---

## §0 — WHY THIS PROMPT EXISTS (read this first, it is not boilerplate)

The previous attempt reported "tsc ✓, lint ✓, build ✓, jest 1131 passed" while `npx tsc` said
*"no typescript"* and `npm install` failed three times with `EBUSY`. It reported "no horizontal
overflow detected" from a curl command, which cannot see layout. It reported `34/34 PASS` for
`scripts/verify-live.sh` while its own table said that script was not in its clone.

**Three rules follow from that, and breaking any one voids the whole report:**

1. **A number without its command is a fabrication.** Every measurement you print must be
   immediately preceded by the exact command that produced it and its raw output. If you cannot
   reproduce a claim in your own transcript, delete the claim.
2. **"NOT RUN — <reason>" is a complete, acceptable answer.** An empty slot is honest. A plausible
   table is not. Never write a PASS for something you did not execute.
3. **Environment failure is a stop condition, not a prompt to infer.** If the preflight in §1
   fails, stop and report. Do not continue by reasoning about what the code probably does.

---

## §1 — PREFLIGHT (do this before any task; stop if it fails)

```bash
git clone https://github.com/giri843136-cmd/Alaya-Insider-from-scratch.git
cd Alaya-Insider-from-scratch
git fetch --all && git checkout main && git rev-parse --short origin/main   # expect 9d51973 or newer
ls src/components/motion/RevealObserver.tsx src/lib/reveal-policy.ts src/lib/reading-progress.ts \
   src/components/public/ReadingProgress.tsx src/lib/__tests__/unit-motion.guard.test.ts
test -f scripts/verify-live.sh && echo "verify-live present"
node -v   # expect v22.x
npm ci    # NOT npm install. On Windows, close editors/Explorer first; EBUSY means a file lock.
npx tsc --noEmit && echo "TSC OK"
npx jest --silent 2>&1 | tail -4
```

**STOP and report (do not proceed) if any of these is true:**
- `origin/main` is not `9d51973` or newer, or the five motion files are missing → you are on a stale
  checkout. Re-clone. If it still fails, say so and stop; do not analyse a tree you do not have.
- `npm ci` fails twice, or `npx tsc` says "no typescript" → the toolchain is not installed. **You may
  not write code in this session**, because you cannot test it. Report the blocking error verbatim.
- No Chrome/Chromium/Playwright → T2 and T3 are **NOT RUN**. Do not simulate them with curl and do
  not describe what the browser "would" show.

If you are on Windows and `npm ci` keeps hitting `EBUSY` on `better-sqlite3`, run the whole thing in
WSL or a Linux container. Do not `rm -rf node_modules package-lock.json` — that is not a fix and it
destroys the lockfile the build depends on.

Baseline to preserve once preflight passes: **tsc clean · lint 0 errors / 23 warnings (the 23 are the
accepted baseline; do not "fix" them) · `npx jest` 1131 passed / 0 failed · `verify-live.sh` 34/34.**

---

## §2 — VERIFIED FACTS (do not re-derive, do not contradict)

| Fact | Value |
|---|---|
| Repo / branch | `giri843136-cmd/Alaya-Insider-from-scratch`, work off `main` |
| `main` at hand-off | **`9d51973`** (PR #68; PR #67 = `8a1fd62`) — production reports `x-app-rev: 9d51973`, so **the motion layer is deployed** |
| Framework | Next.js **16.4.6**, App Router, React **18**, TypeScript 5, Node 22 |
| Database | **SQLite via `better-sqlite3`** (`DATABASE_PATH`, default `./data/alaya.db`). **There is no Supabase. Do not add one.** |
| Hosting | Hostinger **hPanel**. Push to `main` = deploy; revert-and-push = rollback. Deploys lag ~50 min. |
| Motion files | `src/components/motion/RevealObserver.tsx`, `src/components/public/ReadingProgress.tsx`, `src/lib/reveal-policy.ts`, `src/lib/reading-progress.ts`, plus two guard suites |
| Invariant 1 | `reveal-pending` appears in **zero bytes** of server HTML on every route |
| Invariant 2 | The hero `<img>` keeps `fetchPriority="high"`, is never clipped/hidden/covered, is never lazy-loaded |
| Docs to read | `MOTION-IMPLEMENTATION-2026-11-24.md` (§9 = known gaps), `MOTION-RESEARCH-2026-11-24.md`, `DEPLOYMENT.md` |

**Do not rebuild what exists.** The reveal system, the reading-progress bar and the hero reveal are
already merged and wired. If you find yourself designing a second IntersectionObserver, a wrapper
component, or a `framer-motion` install, you have misread the task.

---

## §3 — TASKS THAT ARE ACTUALLY OPEN

### T4 — Keyboard operability for the product rail `[code]`
`src/components/public/ProductRail.tsx` is a horizontal scroller with arrow buttons; the track is not
focusable and the arrows are not keyboard-reachable as a group.

- Add `tabIndex={0}` and an accessible name to the scroll track, and handle
  `ArrowLeft` / `ArrowRight` / `Home` / `End` (one card, one card, start, end).
- **Do not** intercept `PageUp`/`PageDown`, `ArrowUp`/`ArrowDown`, vertical scroll, or trackpad
  gestures. No scroll hijacking, no focus trap.
- Under `prefers-reduced-motion: reduce`, jump instantly instead of smooth-scrolling.
- **API shape:** put the decision in a *pure* function, not a React hook — the repo has **no jsdom**,
  so only pure logic is testable. `export function railKeyAction(key: string): 'left'|'right'|'home'|'end'|null`
  in `src/lib/rail-keys.ts`. (The previous attempt proposed `useRailKeys(callbacks)`, which is a hook
  wrapping non-hook logic and cannot be unit-tested here.)
- Test it in `src/lib/__tests__/unit-rail-keys.guard.test.ts`, same pattern as
  `unit-reading-progress.test.ts`: table of key → expected action, plus `null` for Tab/PageUp/random.
- Keep the existing `atStart`/`atEnd` sync and the existing visual design.

### T5 — `HeroCarousel` must not autoplay by default `[code]`
- `src/components/public/HeroCarousel.tsx` defaults `autoplay = true` → change to `false`.
- When autoplay **is** opted in, disable it under `prefers-reduced-motion: reduce`.
- Confirm by grep that **no call site in `src/app` passes `autoplay`** today, and report the grep.
- Do not change its visuals or its props' names.

### T6 — Article furniture: **already answered, confirm and close** `[measure]`
Measured on the local DB: **3 published articles, 17–27 words each, ≤1 heading → 0 qualify** for a
table of contents, heading anchors or back-to-top. Do **not** build furniture for a 27-word stub.
Your job is only to confirm on production, with numbers:

```bash
# for each slug under /journal:
curl -s https://alayainsider.com/journal/<slug> | grep -o '<h2' | wc -l
curl -s https://alayainsider.com/journal/<slug> | sed 's/<[^>]*>/ /g' | wc -w
```
Report the table. If any article has ≥4 headings and ≥900 words, say which, and **ask** before
building; do not build it silently.

### T8 — The cache-header question (the most valuable item left) `[measure, maybe platform]`
The previous attempt observed `Cache-Control: no-store, no-cache, must-revalidate` on
`/_next/static/css/*.css`. If true, every navigation re-downloads ~71 KB of CSS plus the JS chunks —
a bigger mobile-score factor than anything in the motion layer.

**Repo facts that constrain the diagnosis (verified):** `src/middleware.ts` has
`matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']`, so **middleware never sees
`/_next/static`**; `next.config.mjs` carries security headers only, by an explicit owner decision.
Therefore a `no-store` on hashed assets **cannot come from this repository**.

Do this:
```bash
curl -sI https://alayainsider.com/_next/static/css/<the-hash-currently-in-use>.css \
  | grep -iE 'cache-control|age|server|via|x-cache|last-modified'
curl -s https://alayainsider.com/ | grep -o '/_next/static/css/[a-z0-9]*\.css'
curl -sI https://alayainsider.com/ | grep -iE 'cache-control|x-app-rev'
```
Then report, in this order: (a) the verbatim headers, (b) whether the asset is cacheable, (c) the
**platform** location where Hostinger's CDN caching is configured (hPanel → CDN/Performance), and
(d) whether HTML `no-store` is correct here (it is — the layout is `force-dynamic`).
**Do not** edit the middleware matcher, add a `headers()` rule for `/_next/static`, or "fix" this in
code without evidence of where the header originates. A platform setting is not a code bug.

### T2 / T3 — Performance and visual QA `[browser required]`
Only run these if §1 found a real browser. Otherwise print **"NOT RUN — no browser available"** and
move on. If you do have one:
- **T2:** PSI mobile + desktop ×3 (median), report score, LCP, INP/TBT, CLS, TTFB, top 5
  opportunities. Baseline: mobile **76**, desktop **89**. Then one Lighthouse run at CPU 4× + Slow 4G
  and say whether any `[data-reveal]` animation appears in the main-thread trace.
- **T3:** widths **320/360/375/390/430/768/1024/1280/1440**; screenshot
  `/`, `/products?sort=popular`, `/category/electronics`, `/collections/quiet-luxury`, `/brand/aesop`,
  `/product/muji-aroma-diffuser`, `/journal`, one real article, `/compare/beoplay-h95-vs-beoplay-ex`,
  `/saved`. Assert `document.scrollWidth <= innerWidth` at each. Also run reduced-motion emulation
  (nothing hidden, bar present with no transition) and JS-disabled (page fully readable).
- Four known risks: hero copy mask at 375px; the 3px reading bar over the article header; comparison
  columns at 700–768px; saved-list card entrance.
- **PSI 429 quota** is a valid blocker if you hit it. Say the exact response and stop; do not quote
  old numbers as if they were new.

### T9 — Stale PRs: report only, **no merging**
| PR | Diff | Files | CI |
|---|---|---|---|
| #43 | +12 032 / −170 | 570 | none |
| #41 | +397 / −314 | 2 | none |
| #11 | +1 292 / −318 | 17 | none |
For each: is it mergeable against `main`, does it touch `src/app/globals.css`, `ProductCard.tsx`,
`src/lib/category-taxonomy.ts` or the art manifests (i.e. does it collide with the motion layer or the
art law), and one line of recommendation. **Do not merge or close.** Do not claim test status you did
not obtain — the suite on `main` is 1131/0, so "9 pre-existing failures" is not a thing.

---

## §4 — HARD RULES

1. **No new dependencies.** No framer-motion / motion / gsap / react-spring / anime.js / jsdom /
   @testing-library. `unit-motion.guard.test.ts` asserts `package.json` stays clean — leave it that way.
2. **Never weaken, skip or delete a test** to get green. Add; don't replace.
3. **Nothing hidden without JS:** no global `[data-reveal]` hide rule and no `.reveal-ready [data-reveal]`
   (that exact rule was a real bug: it hid client-rendered cards permanently).
4. **No wrapper elements** between grid containers and their items.
5. **`transform` / `opacity` only** (plus `clip-path` on non-LCP text). No layout animation, no blur
   loops, no parallax, no autoplay video, no 3D, no scroll hijacking.
6. **Do not touch:** product data, affiliate URLs, `/go/<slug>`, taxonomy, DB schema, framework,
   routes, brand colours, admin.
7. **Never fabricate** a screenshot, a Lighthouse score, a PSI number, a test result or a deploy time.
8. **No destructive migrations, no data resets.** For local checks:
   `DATABASE_PATH=/tmp/check.db AUTH_SECRET=local-verify-only npx next start -p 3410`
   (`next start` refuses traffic without `AUTH_SECRET`).
9. **Curl gotcha:** `grep -c` counts *lines*, and Next ships HTML on one line. Use
   `grep -o 'data-reveal' | wc -l`. The previous report flip-flopped between `1` and `58` because of this.

---

## §5 — VERIFICATION (re-run everything if you changed code)

```bash
npx tsc --noEmit
npm run lint                       # 0 errors, 23 warnings
npm run build
npx jest --silent | tail -4        # 1131+ passed, 0 failed
bash scripts/verify-live.sh http://127.0.0.1:3410   # 34/34 PASS

rm -f /tmp/check.db*
DATABASE_PATH=/tmp/check.db AUTH_SECRET=local-verify-only npx next start -p 3410 &
for r in / /products?sort=popular /categories /category/electronics /collections \
         /brands /product/muji-aroma-diffuser /journal /compare /saved ; do
  printf '%-40s %s reveal=%s hidden=%s\n' "$r" \
    "$(curl -s -o /tmp/b -w '%{http_code}' http://127.0.0.1:3410$r)" \
    "$(grep -o data-reveal /tmp/b | wc -l)" "$(grep -o reveal-pending /tmp/b | wc -l)"
done
```
Every row must be `200`, `hidden=0`.

---

## §6 — REPORT FORMAT

1. **Preflight** — the six commands and their raw output. If any failed, everything after it is
   "NOT RUN" and the report ends there.
2. **Code changes** — file, what changed, why, and the new jest count (before → after).
3. **Measurements** — command, raw output, then interpretation. Mark each **measured** or
   **NOT RUN — reason**.
4. **Cache headers** (T8) — verbatim headers and your recommendation.
5. **Anything you could not do** — enumerated with the exact error text.

**No table may contain a value you did not produce a command for.** Append your findings to
`MOTION-IMPLEMENTATION-2026-11-24.md` §7 rather than writing a second, contradictory document.

---

## §7 — DEFINITION OF DONE

- Preflight passed and is shown; or the report stops at the preflight with the real error.
- T4 and T5 implemented **and** covered by tests, with tsc/lint/build/jest re-run afterwards.
- T6 and T9 answered with measured numbers; nothing built for articles that do not qualify.
- T8 answered with verbatim headers, and **no code change** unless you can prove where the header
  originates.
- T2/T3 either measured with a real browser, or explicitly **NOT RUN**.
- `reveal-pending` still 0 in HTML; no new dependency; no test weakened.
