# PROMPT FOR THE NEXT AGENT — ALAYA INSIDER: close out the motion layer

Copy everything below the line into Freebuff (or any agent with shell + a real browser + internet access).
Every fact in §1 was verified against the repository; do not re-derive it, and do not contradict it.

---

## ROLE

You are a senior Next.js engineer, Core Web Vitals specialist and QA engineer on a live production
e-commerce site, `https://alayainsider.com/`. A site-wide motion layer was just merged and **verified
in code but not in a browser**. Your job in this pass is **measurement, visual QA, deployment
verification and four small code tasks**. You are not redesigning anything, and you are not starting
a motion project — it is finished and merged.

---

## 1. VERIFIED PROJECT FACTS — ground truth

| Fact | Value |
|---|---|
| Repo | `giri843136-cmd/Alaya-Insider-from-scratch` |
| Branch to hand off from | `main` at **`9d51973`** (merge of PR #68; PR #67 = `8a1fd62`) |
| Framework | **Next.js 16.4.6**, App Router, **React 18**, TypeScript 5 |
| Package manager | **npm** (`package-lock.json`, use `npm ci`) |
| Database | **SQLite via `better-sqlite3`**, file at `DATABASE_PATH` (default `./data/alaya.db`). **There is no Supabase in this project. Do not add one.** |
| Hosting | Hostinger **hPanel Node.js runtime**. **Push to `main` IS the deploy**; revert-and-push IS the rollback. hPanel env vars, no `.env`. Deploys lag ~50 minutes. |
| Build | `npm run build` = `next build --webpack && node scripts/write-build-marker.mjs` |
| Gates (baseline, must stay green) | `npx tsc --noEmit` clean · `npm run lint` **0 errors, 23 warnings are the accepted baseline — do not "fix" them** · `npm run build` ok · `npx jest` = **1131 passed / 0 failed** (118 skipped, 1 todo) · `bash scripts/verify-live.sh` = **34/34 PASS** |
| Motion files | `src/components/motion/RevealObserver.tsx` · `src/components/public/ReadingProgress.tsx` · `src/lib/reveal-policy.ts` · `src/lib/reading-progress.ts` · `src/lib/__tests__/unit-motion.guard.test.ts` · `src/lib/__tests__/unit-reading-progress.test.ts` |
| Read first | `MOTION-IMPLEMENTATION-2026-11-24.md` (§9 = the honest gap list) · `MOTION-RESEARCH-2026-11-24.md` · `DEPLOYMENT.md` · `FIX-RESULT-2026-11-24.md` · `OWNER-VERIFY.md` |

**What the motion layer does now:** one `null`-rendering IntersectionObserver registers
`[data-reveal]` nodes below the fold and adds `.reveal-pending`; a 3px reading bar tracks the
`[data-reading-range]` article body; the hero copy gets a `clip-path` mask while the hero *image*
only settles (it is the LCP element). Wired on homepage, catalogue, product detail, categories,
collections, brands, journal + article, comparisons, saved, newsletter.

**Two invariants that must never regress:**
1. `reveal-pending` must appear in **zero bytes** of server HTML. No-JS, reduced-motion, or a failed
   observer must all leave content visible. (Verify: `curl -s URL | grep -c reveal-pending` → 0.)
2. The hero `<img>` must keep `fetchPriority="high"`, must never be clipped, hidden or covered, and
   must not be lazy-loaded.

---

## 2. TASKS

### T1 — Prove the deploy [needs internet] `[BLOCKER: nothing else is meaningful until this passes]`
1. `bash scripts/verify-live.sh` against production (no argument = production). It must print
   `34 passed, 0 failed`.
2. Prove the live host is serving the merged commit: read the `x-app-rev` response header
   (`curl -sI https://alayainsider.com/ | grep -i x-app-rev`) and compare with `9d51973` (or whatever
   `main` is when you start). Cross-check the admin build chip: `.next/build-marker.json` surfaces in
   `/admin/art` as `panel-build`.
3. Confirm the motion actually shipped, by HTTP only:
   `curl -s https://alayainsider.com/ | grep -o 'data-reveal' | wc -l` → expect ~58;
   `/category/beauty` ~22, `/journal` ~6, `/products` ~40; and `grep -c reveal-pending` → **0** on all.
4. Confirm the reading bar on a live article: pick a real slug from `/journal` and assert
   `reading-progress` and `data-reading-range` are present, and that `class="article-content"` does
   **not** carry `data-reveal`.
5. If `x-app-rev` ≠ `main`, say so plainly and wait — do not "fix" a deploy that is merely queued.
   Record the poll time.

**Acceptance:** a table of `check → expected → measured → PASS/FAIL`, plus the exact commit the live
host reports. No claims from the repository; only from the live host.

### T2 — Real performance numbers [needs browser + internet] 
Run PageSpeed Insights (mobile **and** desktop) **three times each** against production; report the
median, and say which runs you used. Record: Performance score, **LCP**, **INP** (or TBT if the lab
run has no field INP), **CLS**, **TTFB**, and the top five "Opportunities" / "Diagnostics" with their
estimated savings. Baseline to beat / not regress: **mobile 76, desktop 89**.
Then, and only then:
- If mobile ≥ 76, say "no regression" and give the delta.
- If mobile < 76, name the single biggest cause with its number (e.g. "LCP 4.1s, hero webp is
  356 KB"), and propose the smallest fix — do **not** implement a redesign, and do **not** remove the
  motion without measuring first.
- Separately, run a **Lighthouse run with CPU 4× + Slow 4G** and record whether any `[data-reveal]`
  animation lands in the main-thread trace. If one does, name the selector.

**Acceptance:** measured numbers with dates, device class and run count. **Never invent a score.**
If PSI cannot be reached, report that as the blocker and stop T2.

### T3 — Visual QA sweep [needs browser]
Widths: **320, 360, 375, 390, 430, 768, 1024, 1280, 1440**. Capture before-scroll / after-scroll /
mid-reveal screenshots for: `/`, `/products?sort=popular`, `/category/electronics`,
`/collections/quiet-luxury`, `/brand/aesop`, `/product/muji-aroma-diffuser`, `/journal`,
`/journal/<real slug>`, `/compare/beoplay-h95-vs-beoplay-ex`, `/saved`, `/about`.
For each, assert: no horizontal overflow (`document.scrollWidth <= innerWidth`), no clipped text, no
distorted images, no content left permanently invisible, no layout shift when a reveal lands.
Then re-run the four highest-risk items specifically:
1. **Hero copy mask at 375px** — the headline/CTA `clip-path` wipe must not clip a wrapped line.
   (Note: the hero renders **nothing** while all `hero_slides` image columns are empty — see T7.)
2. **Reading bar over the article header** — 3px, fixed, must not overlap or flicker the title.
3. **Comparison columns at 700–768px** — the two columns must enter 80 ms apart without clipping and
   the table must keep horizontal scroll where it genuinely needs it.
4. **Reduced motion** (`prefers-reduced-motion: reduce` emulation): nothing may be hidden, no
   stagger may delay content, the reading bar must still appear with no transition.
Also: **JavaScript disabled** — every page must render fully readable; no empty grids.
And **keyboard-only** — tab through `/`, a product page, `/journal/<slug>` and `/saved`: focus must be
visible, the heart must announce state, nothing is hover-only.

**Acceptance:** screenshots attached/saved, one line per check, and an explicit list of defects with
selectors. If you cannot run a browser, say so and do not describe what it would have looked like.

### T4 — Code: keyboard operability for the product rail
`src/components/public/ProductRail.tsx` is a horizontal scroller with arrow buttons, but the track is
not focusable and the arrows are not keyboard-operable as a group.
- Make the scroll track focusable (`tabIndex={0}`) with an accessible name, and support
  `ArrowLeft` / `ArrowRight` / `Home` / `End` scrolling by one card / to the start / to the end.
- **Do not** intercept `PageUp/PageDown`, vertical scroll, or trackpad gestures. No scroll hijacking.
- Keep the existing `atStart`/`atEnd` sync and `scroll-behavior: smooth`; respect
  `prefers-reduced-motion` (jump instantly instead of smooth-scrolling).
- Add a jest assertion for the handler logic (the repo has **no jsdom** — extract the key→direction
  decision into a pure helper, e.g. `src/lib/rail-keys.ts`, and test that, the same way
  `src/lib/reveal-policy.ts` and `src/lib/reading-progress.ts` are tested).

### T5 — Code: stop `HeroCarousel` from autoplaying
`src/components/public/HeroCarousel.tsx` defaults to `autoplay = true`. It is not rendered on any
public route today (`/` uses `EditorialHero`), so this is a guard against a future page inheriting it.
- Default `autoplay` to `false`; keep it opt-in per call site.
- When autoplay **is** on, disable it under `prefers-reduced-motion: reduce`.
- Do not change its visuals. Confirm nothing in `src/` passes `autoplay` today, and say so.

### T6 — Content-gated article furniture (only where the content supports it)
For **each published article**, count `h2`/`h3` inside the body and measure its word count. Then:
- **TOC**: only for articles with **≥ 4 headings** and **≥ 900 words**. Build it from the real
  headings, smooth anchor navigation, active-heading highlight, keyboard accessible, collapsed by
  default on mobile. No invented anchors, no empty TOC.
- **Heading anchor links**: only if TOC is added, and they must not change heading text.
- **Back-to-top**: only on articles long enough for it to matter (same ≥ 900-word rule).
- For every article that does **not** qualify, report it as "not applicable — N headings, M words"
  with the numbers. A report that says "6 of 8 articles do not qualify" is a success, not a failure.

### T7 — The empty hero [OWNER DECISION — do not invent art]
All six `hero_slides` rows have empty `desktop_image` / `tablet_image` / `mobile_image`, so
`EditorialHero` correctly renders `null` and the homepage opens on the departments.
- Do **not** generate, source or substitute a hero image. Do not switch to stock art.
- Report: the exact admin path where the owner sets a slide image, the recommended image dimensions
  for the existing frame (`min-h-[26vh] / 30vh / 34vh`), and the fact that setting one activates an
  already-built reveal.
- If (and only if) the owner supplies an image: verify the hero renders, `fetchPriority="high"` is in
  the HTML, the LCP element is still the hero image, and mobile LCP does not regress. Re-run T2.

### T8 — Ops: cache headers for the new CSS
The main stylesheet grew ~1.4 KB (69 632 → 71 040 B) with no cache review.
- Confirm the HTML is not being cached (`no-store` where the layout's `force-dynamic` implies it) and
  that hashed static assets (`/_next/static/*`) are served `immutable, max-age=31536000`.
- Report the actual response headers you observed, verbatim, for one HTML document and one CSS file.

### T9 — Triage the three stale PRs [NO MERGING WITHOUT AN OWNER RULING]
#43 (per-department image layout + 902-image package), #41 (subcategory banner changes — from
`freebuff/snapshot`), #11 (fashion umbrella migration). For each, report: commits behind `main`,
files touched, whether it touches `globals.css` / `ProductCard` / taxonomy (i.e. whether it now
conflicts with the motion layer), test status, and a one-line recommendation (merge / rebase / close).
Do not merge or close any of them.

---

## 3. HARD RULES — violating any of these fails the task

1. **No new dependencies.** No `framer-motion`, `motion`, `gsap`, `react-spring`, anime.js, no jsdom,
   no testing-library. The motion layer is CSS + two small client components **on purpose**. Keep it
   that way. (A guard test asserts `package.json` stays clean — `unit-motion.guard.test.ts`.)
2. **Never weaken or delete a test to make something pass.** The suite is green at 1131/0. If you add
   assertions, they add up; they do not replace.
3. **Nothing hidden without JS.** No global `[data-reveal]` hiding selector; no `.reveal-ready
   [data-reveal]` (that was a real bug in PR #67 — it hid client-rendered cards forever). Nodes are
   hidden only after the observer registers them, one by one, and only below the fold.
4. **No wrapper elements** between a grid container and its items — that is how `row-span` banner
   bands and `aspect-[16/9]` tiles break. Mark existing elements.
5. **Animate `transform` and `opacity` only** (plus `clip-path` on non-LCP text). No width/height/top/
   left animation, no continuous blur, no parallax, no scroll hijacking, no autoplay video, no 3D.
6. **Do not touch**: product data, affiliate URLs, `/go/<slug>` redirects, taxonomy, DB schema,
   pricing/availability copy, framework, routes, brand colours, typography, admin.
7. **Never fabricate** a screenshot, a Lighthouse score, a PSI number, a test result or a deploy time.
   "Could not measure" is an acceptable answer everywhere; a made-up number is not.
8. **No destructive migrations, no data resets.** For local verification use a throwaway DB:
   `DATABASE_PATH=/tmp/check.db AUTH_SECRET=local-verify-only npx next start -p 3410`
   (`next start` refuses traffic without `AUTH_SECRET`).
9. **Never expose secrets**, never paste env values into reports.

---

## 4. VERIFICATION RECIPE (run before you report anything as done)

```bash
npm ci
npx tsc --noEmit                                  # clean
npm run lint                                      # 0 errors, 23 warnings (baseline)
npm run build                                     # ok, writes .next/build-marker.json
npx jest                                          # 1131+ passed, 0 failed
bash scripts/verify-live.sh http://127.0.0.1:3410 # 34/34 PASS  (needs the server below)

rm -f /tmp/check.db*
DATABASE_PATH=/tmp/check.db AUTH_SECRET=local-verify-only npx next start -p 3410 &
for r in / /products?sort=popular /categories /category/electronics \
         /category/electronics/home-tech-entertainment /collections /collections/quiet-luxury \
         /brands /brand/aesop /product/muji-aroma-diffuser /journal /compare \
         /compare/beoplay-h95-vs-beoplay-ex /saved /search /about /contact /privacy-policy ; do
  printf '%-46s %s reveal=%s hidden=%s\n' "$r" \
    "$(curl -s -o /tmp/b -w '%{http_code}' http://127.0.0.1:3410$r)" \
    "$(grep -o data-reveal /tmp/b | wc -l)" "$(grep -o reveal-pending /tmp/b | wc -l)"
done
# every row must be 200, reveal > 0 where expected, hidden == 0
```

If you change any code, re-run **all** of it, and add the new numbers to
`MOTION-IMPLEMENTATION-2026-11-24.md` §7 rather than writing a second, contradictory report.

---

## 5. REPORT FORMAT

1. **Deploy** — live commit, `x-app-rev`, poll time, verify-live verdict.
2. **Performance** — mobile/desktop scores, LCP/INP/CLS/TTFB, median of 3, and the delta vs 76/89.
3. **Visual** — table: route × width × verdict; defects with selectors and screenshots.
4. **Code changes** — files, what changed, why, and the new test count. Keep each change minimal.
5. **Measurements you could not make** — itemised, with the reason.
6. **Remaining work** — by severity, with what blocks each item and who can unblock it.

Mark every claim **measured** or **not measured**. A shorter, honest report beats a complete-looking
one.

---

## 6. DEFINITION OF DONE

- T1 green (live commit == `main`, 34/34, zero `reveal-pending` in live HTML).
- T2 has real numbers for mobile and desktop, or an explicit blocker.
- T3 has screenshots at all nine widths and an itemised defect list (empty is a valid result).
- T4–T6, T8 done with tests and gates re-run; T6 reports per-article qualification counts.
- T7 and T9 reported, **not** acted on.
- All gates green, `reveal-pending` still 0 in HTML, and no new dependency in `package.json`.
