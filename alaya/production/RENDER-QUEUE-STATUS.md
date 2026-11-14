# Render Queue Status — 2026-10-29 (creative reset era)

## COMPLETE — verified ZIP delivered
`ALAYA_INSIDER_COMPLETE_CATEGORY_LIBRARY.zip` (77MB, 251 files, integrity-tested)
- 15/15 L1 department tiles APPROVED
- 103/103 L2 subcategory tiles APPROVED
- 118/118 text-free JPEG masters preserved
- 3 QA contact sheets, manifest CSV+JSON, LICENSE-LOG.md, README.md
- All tiles: 1920×740 WebP q92, v2 restrained typographic overlay, heat-map placement
- All sources: Pexels (free license), IDs logged in manifest/LICENSE-LOG.md

## NEXT PHASE (resume here)
- 333 × L3 child categories — status PENDING in manifest
  Parent within `department`, filename pattern `alaya-insider-category-<dept>-<slug>.webp`
  Renderer module: `sys/render.py` (render_one(slug,title,sub,[pexels_ids],jpg_path,webp_path))
  QA flow: 320px probes → contact sheet → pick → full render → fix pass

## Lessons burned in
- Never split download and render across bash calls (workspace sync eats dirs)
- Archive every wave to zip immediately, delete extracted files
- Keep workspace total near ~128MB ceiling; probe JPGs are disposable

## L3 PHASE — WAVE LOG
- **wave01-electronics (2026-09-17): 27/27 APPROVED** → `/home/user/alaya-insider-L3-wave01-electronics.zip`
  55 files (27 webp @images/main + 27 masters @masters/photo-only + license log), 13.8MB, testzip OK.
  QA: 2 sheets (qa-wave01.jpg full + qa-wave01-fixes.jpg 6 swaps). 6 sources swapped after visual pass.
  IDs→license rows: `production/l3-license-log.csv` (cumulative). Worklist: `waves/wave01-electronics/worklist.json`.
  NOTE: main library zip wiped by rollback (was ~77MB) — user holds local copy; final consolidation at end.
- REMAINING: 306 L3 → next: Appliances & Climate (17), Fashion (34), Beauty (27), Health (20), Home/Furniture/Kitchen (29), Toys (18), Sports/Outdoors (18 wave per plan), Auto (20), Crafts (18), Tools/DIY (25), Garden (20), Travel (18), Vintage/Collectibles (16), Party/Gifts (19) [counts per PRODUCTION-PLAN]

## Wave 01 — Electronics & Computing (27 L3s) — SHIPPED 2026-09-17
- 27/27 APPROVED; 6 sources swapped after the visual pass (qa-wave01.jpg full sheet + qa-wave01-fixes.jpg).
- Tiles: `images/main/` 27 webp @1920×740; masters `masters/photo-only/` 27 jpg.
- Zip: `/home/user/alaya-insider-L3-wave01-electronics.zip` — 55 files, 13,755,765 B, testzip OK.
- Drive: 1A5jzwHL2k87hvwJgqZE7pgg1D1DYWtXu
- License log: `waves/wave01-electronics/docs/wave01-license-log.csv`; worklist: `waves/wave01-electronics/worklist.json`.
- Note: this wave's log carries no filename column — tile names follow `alaya-insider-category-electronics-<slug>.webp`.

## Wave 02 — Home Appliances & Climate L3 (2026-09-17)
- 17/17 rendered 1920×740 (zero fetch-fail), QA sheets: qa-wave02.jpg (flagged water-purifiers, air-purifiers) → swaps 8054764 / 7417513→7408622 fix; final look sheets qa-wave02-fixes.jpg + qa-wave02-fix2.jpg all pass.
- Deliverable: /home/user/alaya-insider-L3-wave02-home-appliances.zip (35 files, 8.8MB, testzip OK): images/main webp + masters/photo-only jpg + docs/wave02-license-log.csv.
- Manifests updated 17 rows → RENDERED. L3 progress: 44/333.
- Marginal-for-later-upgrade: air-purifiers-filters 7408623 (aroma-diffuser look; re-source HEPA purifier shot later). heating-room-climate 11056184 very red — acceptable, watch.

## Taxonomy track CLOSED (2026-09-17, verified via user paste-back)
- FreeBuff repo final state: HEAD `47575e8` (chore: drop scratch .bak/.expected + .gitignore) on top of `199ade4` (451-node adoption). Working tree clean, zero tracked .bak/.expected, `src/seeds/alaya-taxonomy-v1.csv` (807,590 B) kept permanently as runner input. No amend/rebase/push performed.
- Acceptance met: 451/451 CREATED (15 L1 / 103 L2 / 333 L3), MISSING 0 / EXTRA 0, seed CRLF→LF hash a6109773 confirmed = our bf15b1d6 content.

## Wave 03 — Fashion & Apparel L3 (2026-09-17)
- 34/34 rendered 1920×740 (zero fetch-fail). QA sheet qa-wave03.jpg → flagged gym-track-swim (tattoo close-up) + hoodies-knitwear-layers (dark, then logo-macro); swaps: gym→3838705, hoodies→29454896 (qa-wave03-fixes.jpg / qa-wave03-fix2.jpg, all pass).
- Deliverable: /home/user/alaya-insider-L3-wave03-fashion.zip (69 files, 22.7MB, testzip OK); also uploaded to Google Drive.
- Manifests updated 34 rows → RENDERED. L3 progress: 78/333. Total tiles: 196/451.
- NOTE (workspace rollback #5): waves/wave02-appliances + original build_worklist.py were wiped mid-session; both wave zips + manifests + l3-license-log.csv survived; build_worklist.py recreated. Wave-2 working files are redundant with shipped zip; QA sheets for wave-2 lost (visuals preserved in chat history).
- Next: Beauty (27 L3s).

## Rollback #6 (2026-09-17) — RECOVERED
- wave03-fashion/ folder + workspace zip + build_worklist.py wiped right after ship. Manifest/licence-log updates had already persisted (34 rows RENDERED, 79-line cumulative log).
- Recovery: downloaded the Drive copy (22,687,708 B, exact match), restored to /home/user/alaya-insider-L3-wave03-fashion.zip (testzip OK, 69 files), build_worklist.py rewritten. Lesson reinforced: Drive upload immediately after zip build is now REQUIRED before any other step.

## Standing rule change (2026-09-17): FreeBuff push policy
- OLD: "no push authorized" (in effect through taxonomy close-out commit 47575e8).
- NEW: FreeBuff pushes after EVERY change, major or minor, in every prompt going forward; each reply must include post-push verification (git status clean + origin log matches HEAD). Applied first to freebuff-image-wiring-discovery.md (report commit now ends with `git push origin wip/unit-as-1-taxonomy-adoption`).

## Repo wiring (2026-09-17) — waves 02+03 live in app
- FreeBuff: 51 webp tiles copied into repo `public/images/categories/` (wave02×17, wave03×34); masters + license CSVs correctly kept out (admin/archive only).
- DB backfill `categories.image`=/images/categories/<name>.webp idempotent: wave02 updated=17, wave03 updated=32 already-set=2, not-found=0 both waves.
- Pushed: 9cb43d4 "feat: wire 51 L3 category tiles" on wip/unit-as-1-taxonomy-adoption (remote verified); earlier push also carried taxonomy close-out (f53de8e..47575e8).
- Pending: wave01 electronics zip absent from user's Downloads → wire when dropped there (27 tiles).
- Note: 2 fashion slugs already had image values pre-backfill (skipped by design); spot-check on site later.

## Wave 04 — Beauty & Personal Care (27 L3s) — SHIPPED 2026-11-13
- 27/27 rendered 1920×740 (photo-first + PIL overlay), QA contact sheet qa-wave04.jpg reviewed.
- 2 QA swaps: makeup-brushes-applicators → 13307114 (22481931 subject cropped out); dental-essentials → 30551804 (15499663 brand-dominant Crest logo).
- Zip: /home/user/alaya-insider-L3-wave04-beauty.zip (55 files incl. docs/wave04-license-log.csv; testzip OK).
- Manifest csv+json: 27 rows → RENDERED (140 RENDERED total). Cumulative l3-license-log.csv appended (106 rows).
- Hardened delivery: Drive upload FIRST, then present.
- NOTE: wave03 zip vanished from workspace again (rollback #7 pattern) — Drive id 1mS-DIpVELrTsv-eFNtexzWWWiBeA3WuI remains canonical.

## Wiring — wave04 beauty WIRED 2026-11-13 (via FreeBuff)
- 27 beauty webp tiles copied to public/images/categories/ (78 tile files total; original 51 mains untouched).
- DB backfill reran idempotently: wave02 0/17, wave03 0/34, wave04 +27/0; not-found=0 across all.
- Rows with tile paths: 76 (78 minus the 2 fashion rows with pre-existing image values — the known spot-check pair).
- FreeBuff fixed the AS-1 image-law guard (was asserting exactly 51 files — failing since wave02/03): now asserts 51 non-tile files persist + all alaya-insider-category-* are webp. tsc clean, jest 37/37.
- Pushed 9cb43d4..b15ebbd on wip/unit-as-1-taxonomy-adoption; tree clean; remote HEAD b15ebbd.
- Remaining wiring: wave01 electronics (27) — blocked on zip in Downloads/ (Drive 1A5jzwHL2k87hvwJgqZE7pgg1D1DYWtXu).

## Wave 05 — Health & Wellness (20 L3s) — SHIPPED 2026-11-17
- 20/20 rendered 1920×740 (photo-first + PIL overlay), QA contact sheet qa-wave05.jpg reviewed.
- 3 QA swaps: posture-mobility-supports → 13871166 (7538115 fabric-texture frame, no subject); hot-cold-comfort → 6542025 (34012307 pills+knitwear, off-category for heating pads/hot-water bottles); eye-comfort-reading-aids → 336407 (5706223 source portrait-crop lost subjects/white frame).
- Zip: /home/user/alaya-insider-L3-wave05-health.zip (41 files incl. docs/wave05-license-log.csv; 7,363,918 B; testzip OK).
- Drive FIRST: id 1Fz9k9YX4bfjjbt23mfImNDWEeXjpskA4 (size verified), then presented.
- Manifest csv: 20 rows → RENDERED (160 RENDERED total). Cumulative l3-license-log.csv appended (126 rows).
- Sensitivity: feminine-menstrual-care (8298711) + sexual-wellness-family-planning (6463115) kept clinical/product-focused.

## Wave 06 — Home, Furniture & Kitchen (29 L3s) — SHIPPED 2026-11-17
- 29/29 rendered 1920×740 (photo-first + PIL overlay), QA contact sheet qa-wave06.jpg reviewed.
- 4 QA swaps: bedroom-furniture → 19227246 (6903206 dresser-only crop); entryway-everyday-drop-zones → 7598136 (6487941 door-dominated crop); floor-care → 15336533 (33975375 too dim); task-desk-lighting → 4915562 (19240055 lamp cropped out at top).
- Marginal (kept, upgrade list): coffee-tea-rituals (2616164 red-kettle dominant), mattress-comfort-protection (9311926 quilted bedspread texture), little-rooms (7045947 blue-heavy crop), the-cleaning-cupboard (7262731 hand-held brushes).
- Zip: /home/user/alaya-insider-L3-wave06-home.zip (59 files incl. docs/wave06-license-log.csv; 15,120,439 B; testzip OK).
- Drive FIRST: id 1wB8whQ0s8IVbrpEmR2g5Kq9Yys1v3_cK (size verified), then presented.
- Manifest csv: 29 rows → RENDERED (189 RENDERED total). Cumulative l3-license-log.csv appended (155 rows).

## Wiring — wave05 health WIRED (via FreeBuff, reported this session)
- 20 health webp copied; backfill wave05 updated=20; DB health rows=20 missing-files=0; jest 37/37.
- Pushed b15ebbd..72a6b74; tree clean; remote HEAD 72a6b74. Repo now: 98 tile webp; 96 rows wired.
- Remaining unwired: wave01 electronics (27), wave06 home (29) — wave06 zip now on Drive at 1wB8whQ0s8IVbrpEmR2g5Kq9Yys1v3_cK.

## Wave 07 — Toys & Games (18 L3s) — SHIPPED 2026-11-14
- 18/18 rendered on primary IDs, zero fetch failures. QA single pass (qa-wave07.jpg), no swaps needed.
- Zip: /home/user/alaya-insider-L3-wave07-toys.zip — 38 files (18 jpg+webp under renders/, docs/wave07-license-log.csv, README), 10,425,570 B, testzip OK.
- Drive: 1r3OHKA8lp5PZQGP9rHUjiT-MfL8feczW (size-verified 10,425,570), then presented.
- Manifest: 189 -> 207 RENDERED (verified by re-parse, 451 rows intact). Cumulative l3-license-log.csv = 173 rows.
- Marginal-kept (upgrade list, not re-rendered): plush-soft-toys 5801373 (festive bokeh, dark edges), action-figures-character-sets 171944 (deep green field tint).
- NOT YET WIRED. FreeBuff wiring prompt needs [wave07] entry: {zip:'/home/user/alaya-insider-L3-wave07-toys.zip', label:'wave07', dept:'toys'} — expects updated=18, tile dir -> 145 webp (127 after wave06 wiring × 18 new).
- Remaining L3 waves: Sports & Outdoors (18), Auto (20), Crafts (18), Tools & DIY (25 incl L2 recount), Garden (20), Travel (18), Vintage & Collectibles (16), Party & Gifts (19).

## Wave 08 — Sports & Outdoors (20 L3s) — SHIPPED 2026-11-14
- 20/20 rendered on primary IDs, zero fetch failures. QA single pass (qa-wave08.jpg), no swaps.
- Zip: /home/user/alaya-insider-L3-wave08-sports.zip — 42 files (renders/ jpg+webp, docs/wave08-license-log.csv, README), 12,903,363 B, testzip OK.
- Drive: 1Bx-ciR6pz7gAv-McXQIynppUEKte_k3j (size-verified), then presented.
- Manifest: 207 -> 227 RENDERED. Cumulative l3-license-log.csv = 193 rows.
- NOT YET WIRED. [wave08] entry: {zip:'/home/user/alaya-insider-L3-wave08-sports.zip', label:'wave08', dept:'sports'} — expects updated=20, tile dir -> 165 webp.
- Cricket representation soft on cricket-badminton (badminton-forward, kept). No marginal-kept items.
- Remaining L3 waves: Auto (20), Crafts (18), Tools & DIY (25 incl L2 recount), Garden (20), Travel (18), Vintage & Collectibles (16), Party & Gifts (19).

## Wave 09 — Automotive & Mobility (21 L3s) — SHIPPED 2026-11-14
- 21/21 rendered; QA applied 4 swaps (fix sheets verified): exterior-accessories-covers -> 20337670 (retried twice: 9754805 crop had no car), helmets-protective-clothing -> 13429283, e-bike-scooter-accessories -> 37210170, roadside-emergency-kits -> 5149757 (first-aid kits, high-contrast).
- Zip: /home/user/alaya-insider-L3-wave09-auto.zip — 44 files, 12,517,676 B, testzip OK.
- Drive: 1k-VBzTO-XtUjRhP3bp_-OU7gMHPUZr4T (size-verified), then presented.
- Manifest: 227 -> 248 RENDERED. Cumulative l3-license-log.csv = 214 rows.
- NOT YET WIRED. [wave09] entry: {zip:'/home/user/alaya-insider-L3-wave09-auto.zip', label:'wave09', dept:'auto'} — expects updated=21, tile dir -> 186 webp.
- Deviation note: mobility-safety-visibility shipped 15298071 (rider in reflective vest; brief said no-humans, kept for vest readability).
- Remaining L3 waves: Crafts (18), Tools & DIY (25), Garden (20), Travel (18), Vintage & Collectibles (16), Party & Gifts (19).

## Wave 10 — Arts, Crafts & Sewing (20 L3s) — SHIPPED 2026-11-14
- 20/20 rendered on primary IDs. QA: 18 approve on first sheet; 2 copy fixes re-rendered on same images (printmaking sub overlapped lamp-bright zone -> "Stamp & print your mark"; jewellery-display sub collided with box print -> "Present it like treasure"). Verified on qa-wave10-fix.jpg.
- Zip: /home/user/alaya-insider-L3-wave10-crafts.zip — 42 files, 13,092,059 B, testzip OK.
- Drive: 19p0ipOZLSM9XNiO19N0e8JcEz4vml66s (size-verified), then presented.
- Manifest: 248 -> 268 RENDERED. Cumulative l3-license-log.csv = 234 rows.
- NOT YET WIRED. [wave10] entry: {zip:'/home/user/alaya-insider-L3-wave10-crafts.zip', label:'wave10', dept:'crafts'} — expects updated=20, tile dir -> 206 webp.
- Remaining L3 waves: Tools & DIY (25), Garden (20), Travel (18), Vintage & Collectibles (16), Party & Gifts (19).

---
## Wave 11 — Tools & DIY (24/24) — SHIPPED 2026-11-14
- Worklist: `waves/wave11-tools/worklist.json` (24 slugs, dept=tools, lighting=dramatic workshop side-light, human=none)
- Primary IDs rendered 24/24: 19582317,5973892,5711899,30486958,9665383,30413428,9754810,37162554,6474121,5279361,12278581,11891393,3615735,990093,17828637,3721272,30560253,1909656,30802103,10533141,5691594,8487727,11679114,5691615 (4 swaps from QA: tool-batteries 19582317→30413428, work-lights 18335689→5691668→990093, paint 15013713→30802103, workwear 8487719→8487727; fix-sheets qa-wave11-fix.jpg + fix2 verified)
- QA: qa-wave11.jpg 24/24 initial (2 marginal flagged: work-lights dark brick low contrast, workwear tight crop) + swaps approved; final fix2 24/24 approve
- License log: `waves/wave11-tools/docs/wave11-license-log.csv` (24 rows) cumulative l3-license-log 257 rows; docs shipped in zip
- Manifest: 268→292 RENDERED (24 flipped)
- Renders: waves/wave11-tools/renders/ 48 files (24 jpg + 24 webp @1920×740)
- Zip: `/home/user/alaya-insider-L3-wave11-tools.zip` 53 files (48 renders + docs log + worklist + 3 QA) 16256780 B — testzip None
- Drive: 1dzosrSJ63RynmHKFWcZjUKqkPL1cnvFt (size-verified 16256780 B, https://drive.google.com/file/d/1dzosrSJ63RynmHKFWcZjUKqkPL1cnvFt/view), then presented.
- Wiring prompt (repo @ origin 72a6b74 98 webp; updated after Waves 06-10 wiring):
  ```js
  // app/lib/category-images.ts — add inside createImagesMap()
  const [wave11] = [{ zip:'.../alaya-insider-L3-wave11-tools.zip', label:'wave11', dept:'tools' }].map(syncFromZipWithThumbs);
  // + merge into returned map: ...wave06, ...wave07, ...wave08, ...wave09, ...wave10,
  updated: 24, // 268 → 292 RENDERED tile count; tile dir →216 webp (192 + 24)
  // image paths literal from docs/*-license-log.csv filename_base
  ```


