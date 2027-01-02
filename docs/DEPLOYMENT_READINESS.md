# Deployment readiness — ALAYA INSIDER

## 2026-12-26 · Catalogue photo matching

Verify the green dress upload against the production discovery endpoint. Rollback by reverting the photo search release. No migration.


## 2026-12-26 · Garment fit and catalogue review

Verify the release identity, default look, a shoe swap and reordered search after deployment. No migration. Revert this release to roll back.


## 2026-12-26 · Default 3D outfit viewer

Test /looks without query parameters, explicit photos, the product section, old shared links and viewer recovery. Generated previews remain estimates.


## 2026-12-26 · Browser fabric sampling

After deployment confirm that the verified photo on a server miss reaches the client. Keep generated weaves when a sample fails.


## 2026-12-26 · Generated garment previews

Verify studio view and product swaps. Only complete fitted sets use fitted wording. Incomplete data, unreadable photos and single views cannot establish measured fit or exact prints.


## 2026-12-26 · Discovery schedule recovery

Check both domains, Discovery workflow verdict and live photo search after deployment. DISABLE_DISCOVERY_RECOVERY=1 disables the server timer without affecting cron.


## 2026-12-26 · Compact supplier lookup

Compare the served and on-disk revisions after the previous rollback window, then check selected look links.


## 2026-12-26 · Catalogue continuity

After deploy, check image and keyword searches plus a product-to-studio link. Supplier access and a valid item ID still determine recoverability.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
Verify served asset hashes, keyword and image search responses, and version after deployment. Provider limits may delay semantic indexing.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

Check the Catalogue photo descriptors job after deploy. The scheduler uses the existing CRON_SECRET. A nonzero saved count is required before reporting that supplier indexing succeeded.

## 25 December 2026 | Integrated wardrobe · 1f1b684

After release, compare both domains with the deployed commit, check the Bordeaux assets, then use the authenticated Discovery coverage report. Review supplier identifier conflicts and blocked image hosts independently of 3D file counts. DISABLE_PHOTO_SYNC=1 pauses the production SQLite worker after restart. No per-product deployment is required.

## 25 December 2026 | Catalogue fitting · fdcf9a7

Verify that missing models render the product inset. Check selections and shared links with newly imported fashion rows. Validate the body, pose and garment alignment before adding reviewed GLBs. See FITTED_WARDROBE.md.

## 24 December 2026 | Maison Edit · bf5d329

Open /looks and follow Try on 81 looks. Check /looks/maison-edit on both hosts, including mobile layout, bag and shoe swaps, undo and the sample bag. Check /api/version against the merged revision and compare the product count with the previous 57,636. The release can be reverted in Git without a database migration.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

After publishing, check /looks on a phone and desktop. Confirm the initial reference, Product photos toggle, accessory swaps and /showroom#showroom/fashion. Roll back the presentation by reverting this release without restoring any database.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

For the occasion-mapped photo commit (`618d18e`) verify after merge: `/looks?piece=<fashion slug>` (female) shows the occasion-appropriate photo (Everyday→casual, Work→kurta, Evening→navy-dress, Festive→saree) with the selected pieces pasted into the regions of that photo; occasion change, swap, remix and pinning re-compose the model in-place; the product page's `OutfitPreview` also renders the occasion photo; male looks keep the illustrated mannequin and never show any female photo; if a photo is missing the renderer falls back to the mannequin rather than showing a broken frame. Rollback is a revert of `618d18e`. The model photos are illustrative stand-ins — the disclaimer is rendered under the model; keep it.

## 24 December 2026 | Photoreal model image from 636eaa3

For the photo feature commit (`636eaa3`) verify after merge: `/looks?piece=<fashion slug>` (female) shows the casual model photo with the selected pieces pasted into their regions; swap, remix, occasion change and pinning re-compose the model in-place; the product page's `OutfitPreview` shows the model above the matching picks; `/api/looks/cutout` returns transparent webp + side assets (fallback original bytes); male looks keep the illustrated mannequin and never show the casual photo; if `/models/casual.webp` is missing the renderer falls back to the mannequin rather than showing a broken frame. Rollback is a revert of `636eaa3`. The casual photo is an illustrative stand-in — the disclaimer is already rendered under the model; keep it.

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

For the feature commit (`0e4461b`) verify after merge: both hosts serve `/looks?piece=<fashion slug>` with the Model image as default view, the model wearing the selected pieces exactly as the picks show, and the 3D/photos toggles still present; `/api/looks/cutout?image=<local-path>` returns `image/webp` with `Cache-Control: public, max-age=86400` and `nosniff` (and 404s for traversal/absolute URLs); product pages under `/product/<slug>` render the model above the matching picks; all four occasions re-render the model; swaps, remix, occasion change and pinning change the mannequin in-place (no stale state). Rollback is a revert of `0e4461b`. The illustrative mannequin until the owner's model image is provided must NOT be presented as a real person — the disclaimer text is already rendered under the model; keep it.

## 24 December 2026 | Outfit announcements from 043c456

Verify the selected outfit, including trousers, kurta and midi dress, in the spoken description on the deployed showroom. Revert this follow-up independently if needed.

## 24 December 2026 | Alaya wardrobe from 1c476bb

For PR #435 verify CI on the final head, both host revisions and /studio/alaya-v1.glb after the normal Hostinger build. Inspect a product-linked outfit, mobile fallback, saved look and the journal photos. Revert the merge to roll back. No data migration is needed.

## 24 December 2026 | Complete saved outfits from e727113

After merge, check the release SHA on both domains, then save and reopen a larger outfit and verify the final selected accessory. No database work is required.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

Check both domains for the merged version, exact shared look recovery, retailer link preservation, original product categories and empty-room behaviour. Roll back by reverting this change. The saved look format remains compatible with 5e34bbf.

## 23 December 2026 | Catalogue outfits from 41eebfc

After checks, verify both hosts on the same merge, /looks, /api/looks, four occasion states, saved links and unchanged retailer destinations. Revert the feature commit for rollback. Existing retailer data, analytics settings and storage require no migration.

## 23 December 2026 | Shopping and search follow-up from f6293c7

Verify both live revision headers, visible counts, scoped supplier canonical preference, unchanged sponsored links, guide details, 3D reference and public visibility after deployment. The analytics configuration indicator does not establish delivery to Google.

## 23 December 2026 | Catalogue and showroom from aef40e6

Verify the exact host revision, both hostnames, catalogue count, filters, collections and each corrected slug. Review missing data and failed syncs under Analytics. No synthetic catalogue imports are included.

## 23 December 2026 | Live verification of 11a7440

#425 served on apex and www with current runtime and passing media checks. Check duplicate text again on the original 12 pages after the follow-up.

## 23 December 2026 | Shopping flow from decfbed

Require green checks on the exact candidate, verify live revision and compare the same homepage, clothing, audio, search and catalogue routes after release. No migration required.

## 22 December 2026 | Studio storefront from 89a8b8c

Release from 89a8b8c via the normal CI and Hostinger path. Check both domains, version, local portraits and room art, homepage, showroom, matching results and existing deployment verification after promotion.

## 22 December 2026 | Outfit Atelier product matching

The title matching change starts at 9b2d552. Recheck both hostname revisions, showroom load and all four tabs. Check real item titles as well as response counts. No migrations.

## 22 December 2026 | 3D showroom from 0548ac5

Candidate based on 0548ac5. Confirm both homepages contain the showroom, /showroom returns 200, production serves the local poster and engine scripts, and published products remain reachable. No database migration is required.

## 22 December 2026 | Shopper fixes from b7bacbbb

The shopper changes on alaya/shopper-journeys-20261222 start from b7bacbbb. Verify both production hostnames, archive boundaries and comparison of long published slugs after CI and deployment. No data migration is required.

## 22 December 2026 | PR #419 verified live at fff340a4

Hostinger served the merged commit on both domains without a manual upload. The live checker passed six of seven checks. The remaining failure concerned replacement characters on the homepage. Check again following the display fix. Rollback remains available by reverting the relevant PR.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

Pending full application checks and staging. Confirm page 1, page 2, the last page, out-of-range behavior and redirects on the deployment candidate. Check HTML response size, page-specific canonicals, duplicate rows, both marketplace modes and the number of enriched products. Follow the existing preservation and rollback procedures before any release.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Updated:** 2026-12-20 · Branch `docs/r24-4855f79-live-verified-2026-12-20` (based on `origin/main` `4855f79df8a7054974d34f80e5d1a09bc6dbfd5e`)

## Status: `4855f79d` LIVE & DEC-20 BACKUP RENEWED (`db/2026-12-20T060954-984253f3`) — `ALY-015` HOST APPLY & MARKETPLACE ENV PENDING

- **PRs #414 & #413 Merged (`4855f79df8a7054974d34f80e5d1a09bc6dbfd5e`) & Verified Live (Dec-20 `10:58Z`):**
  - Both `https://alayainsider.com/api/version` (`startedAt: 2026-12-20T10:58:27.578Z`) and `https://www.alayainsider.com/api/version` (`startedAt: 2026-12-20T10:58:39.794Z`) serve `sha: "4855f79df8a7054974d34f80e5d1a09bc6dbfd5e"` (`builtAt: "2026-12-20T10:56:13.692Z"`, `stale: false`, `catalogueRevision: 986`, counts `57636`/`453`/`1231`).
  - `verify-live-deploy.mjs --url https://alayainsider.com --sha 4855f79df8a7054974d34f80e5d1a09bc6dbfd5e`: `6/7 PASS` (`hasFFFD=true`, `railsChecked=3 repeatedSlugs=none`, `zeroProductLabels=0`; moves `6/7 -> 7/7` after owner host `ALY-015` `--apply` + re-check against `<CURRENT_MAIN_SHA>`).
- **`ALY-013` Dec-20 Offsite Backup Renewal (`COMPLETED AND VERIFIED`):** Both hosts report `backup.lastRun`: `{ at: "2026-12-20T06:09:54.871Z", ok: true, parts: 3, bytes: 100047706, products: 57636, manifest: "db/2026-12-20T060954-984253f3/manifest.json" }` (`57636` == live `57636`) and `backup.verification`: `{ verified: true, at: "2026-12-20T06:11:16.605Z", backup: "db/2026-12-20T060954-984253f3/manifest.json" }` (`14` storage objects in `alaya-backups`; next renewal due `~2026-12-21T06:10Z`; `30h` freshness horizon extends to `~2026-12-21T12:11:16Z`; trigger path not distinguishable from `/api/version` alone).
- **`ALY-001` Restore Drill (`COMPLETED AND VERIFIED`):** Round-10 drill restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), verified parity (`57636`/`453`/`1231`, `0` dup slugs), smoked `200`, and deleted temp copy.
- **`ALY-018` Discovery Cron Continuity (Dec-19 -> Dec-20 Overnight on `e870a471`):**
  - **Green scheduled passes (`4` overnight):** `50507327323` (`15:51:25Z`, R1 `200` `20297ms` `embedded: 100`, `text.indexed: 5203` / R2 `200` `20278ms`), `50531665441` (`19:46:12Z`, R1 `200` `20306ms` `embedded: 100`, `text.indexed: 5303` / R2 `200` `20293ms`), `50550790272` (`22:57:44Z`, R1 `200` `20323ms` `embedded: 100` / R2 `200` `20289ms`), and `50599088571` (`07:57:35Z`, R1 `200` `20332ms` `embedded: 100`, `text.indexed: 5503` / R2 `200` `20374ms`).
  - **Overnight transient stall (`50567069573`, `2026-12-20T01:50:35Z`, `failure`):** Round 1 `POST /api/cron/discovery` hit GitHub runner client timeout (`curl: (28) Connection timed out after 120000 milliseconds`, `HTTP 000000`); **not** an HTTP 307 redirect, and recovered automatically on `50599088571`.
  - **Telemetry (`2026-12-20T07:58:21.708Z`) & Honesty Note:** `scanned: 20000`, `missingFound: 100`, `throttled: 100`, `indexed: 0` (`51,451` products waiting — down by `400` from Dec-19 `51,851`; `text.indexed` advanced `5103 -> 5503`). Search index remains incomplete and quota-paced.

---

## Owner Actions Checklist (Production Safety Preserved)

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Never merge without explicit owner instruction. Leave unrelated PR #398 and dependabot PRs untouched.

### 1. Marketplace Full Sync Unblock (`BLOCKED BY EXTERNAL RESOURCE: VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL`)

1. Open **Hostinger hPanel -> Node.js web app -> Environment variables**.
2. Set **`VCOMMISSION_FEED_URL`** to the tokenised vCommission feed URL for **Ajio** (campaign `10364`) — or upload the dashboard-downloaded feed file via **Admin -> Marketplace Sync -> upload** if the network will not tokenise it.
3. Set **`VCOMMISSION_TATACLIQ_FEED_URL`** to the vCommission dashboard feed-download URL for **Tata CLiQ** (campaign `10240`, `feedId: null` in `src/lib/marketplace-sync/sources.ts`).
4. Enter values in hPanel only — never chat, PRs, logs, or repo files.
5. Restart the Node.js application in hPanel, verify `/api/version` still serves `main`, and dispatch full **Marketplace sync** (`source` blank) expecting `HTTP 200` with every `sources[].ok === true`. (Amazon-only dispatch `50449054316` was green; full sync `50449102742` and overnight scheduled runs through `50590724782` at `2026-12-20T06:22:18Z` returned `HTTP 503`.)

### 2. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY**)

Local fresh-set dry-run on `db/2026-12-20T060954-984253f3/` is **BLOCKED BY EXTERNAL RESOURCE** locally (only `.env.example` exists; no `SUPABASE|ALAYA|BACKUP` env vars or signed URLs in session); Dec-11 dry-run found `totalAffected: 23` (`safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`). Resolve `<live-db-path>` per `src/lib/db-path.ts` precedence (`DATABASE_PATH` -> external persist root `alaya-data/alaya.db` -> `./data/alaya.db` — never guess):

```bash
# 3a. (Operator shell with SUPABASE_SERVICE_KEY) Fresh Dec-20 restore + dry-run in tmpdir
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/2026-12-20T060954-984253f3 --out /tmp/alaya-r22-restore
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-r22-restore --db catalogue.db
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r22-restore/catalogue.db --report /tmp/alaya-r22-restore/mojibake-report.csv

# 3b. Review mojibake-report.csv before modifying production data

# 3c. Owner executes on Hostinger host ONLY (`--apply` creates a .pre-mojibake-*.bak copy first):
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db <live-db-path> \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 3d. Re-verify cleaned DB, live storefront (6/7 -> 7/7 with hasFFFD=false), and next backup verification cycle
node scripts/verify-production-snapshot.mjs --dir <live-db-dir> --db <live-db-filename>
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <CURRENT_MAIN_SHA>
```

### 4. Cron Verification Status Table

| Workflow & Run ID (`e870a471` / `fe191775`) | Result | Finding / Evidence | Status |
|---|---|---|---|
| `Central Automations Cron` (`50494064275`, `50520296741`, `50543567485`, `50557720954`, `50587347628`) | `success` (`5/5` overnight) | `HTTP 200` (`50587347628` `2026-12-20T05:43:09Z`: `"ok":true,"paused":false`, `marketplace-feed-check` / `affiliate-link-validation` ok) | **COMPLETED AND VERIFIED** |
| `Marketplace sync` (`50449054316`, `source=amazon`) | `success` (dispatch) | `HTTP 200` workflow green (scheduled `50590724782` Amazon diagnostic step returned `HTTP 200 ok:false` `"products table is not readable yet"`) | **COMPLETED AND VERIFIED** (Amazon dispatch) |
| `Marketplace sync` (`50497511746`, `50523772244`, `50546236239`, `50562351135`, `50590724782` `06:22:18Z`) | `failure` (`5/5` overnight) | `HTTP 503` — `ajio` hit `network.vcommission.com` sign-in page (`VCOMMISSION_FEED_URL`), `tatacliq` unset (`VCOMMISSION_TATACLIQ_FEED_URL`) | **BLOCKED BY EXTERNAL RESOURCE** |
| `Discovery index` (`50507327323`, `50531665441`, `50550790272`, `50599088571` green; `50567069573` timeout) | `4/5` overnight `success` | `50599088571` (`07:57:35Z` `HTTP/2 200` R1 `20332ms` `embedded: 100` `text.indexed: 5503`, `51,451` waiting — down `400` from `51,851`); `50567069573` (`01:50:35Z`) failed on 120s curl timeout (`HTTP 000000`, not `307`); index incomplete | **COMPLETED AND VERIFIED** (`ALY-018`) |

### 5. Rollback Steps (If Any Live Check or Host Apply Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the `.pre-mojibake-*.bak` file or verified offsite snapshot (`db/2026-12-20T060954-984253f3/`) and verify `PRAGMA integrity_check = ok` and count parity (`57636`/`453`/`1231`).
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **`ALY-002` / `ALY-003`:** Hostinger `/uploads` binary assets & runtime `.env` remain external to workspace.
- **`ALY-015` fresh dry-run & host apply:** Fresh Dec-20 bucket restore locally blocked on missing `SUPABASE_SERVICE_KEY` / signed URLs; owner host `--apply` awaits CSV review (`ALAYA_SNAPSHOT_VERIFIED=1`).
- **`Marketplace sync` full feed:** Requires owner hPanel `VCOMMISSION_FEED_URL` and `VCOMMISSION_TATACLIQ_FEED_URL`.
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`), and live PostgreSQL runtime.

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

Check SMTP_HOST, SMTP_USER, SMTP_PASS, sender address and AUTH_SECRET. Use GET /api/newsletter/showroom for configuration status only. Confirm receipt with a controlled mailbox. The in-process scheduler runs while the app is awake. INSIDER_MAIL_PAUSED=1 pauses that timer. Optional POST /api/cron/insider requires the existing secret header.

### Brevo free-plan delivery
Use TLS SMTP credentials from the verified ALAYA sending domain, with `SMTP_REPLY_TO` set to the monitored business inbox and `INSIDER_MAILING_ADDRESS` to its approved mailing address. The privacy page describes Brevo's delivery role. Set `INSIDER_MAIL_DAILY_LIMIT` to at most 250 attempts per rolling 24 hours; the SQLite atomic reservation also counts failed attempts. This is intentionally below the provider free allowance. A 202 signup is a saved request with delayed confirmation, not a successful send.

The Hostinger Node.js cron can run `scripts/cron-insider.mjs` every 15 minutes using its existing private environment file. Check a scheduled result before disabling the in-process timer (`INSIDER_MAIL_PAUSED=1`). The authenticated cron handles confirmation retries as well as welcome/digest work. No credentials or mailing-address values belong in Git. Test actual receipt, explicit confirmation, welcome and unsubscribe with one controlled mailbox before promoting the signup.

## Product discovery · 2027-01-01 · base 752fadd

Verify speaker, air fryer, fashion and beauty pages and both sitemap parts after deployment. Keep the current hosting subscription unchanged.

Follow-up to 57cd982 (local build passed). Reproduced sandals for “power bank” on production. Added compound noun and accessory filtering in product-search-relevance, with 73 cross-department tests passing on isolated data. Targeted lint and type check passed. No catalogue writes. Live verification pending.

## Department discovery and feed safety · 2027-01-01 · base 043e622

Header and category pages distinguish empty departments and link to populated alternatives using the live index. The offline vCommission converter maps AJIO and Tata CLiQ to India drafts, checks link identity and rejects uncertain rows. Local checks passed TypeScript, scoped lint and 112 focused tests (15 skipped). Archived AJIO feed produced 92 draft candidates offline. No product imports or media changes. Recheck backup health before bulk changes.

## Search and outfit eligibility · 2027-01-01 · base b4d4973

Search cards receive the recorded availability and a positive outfit flag from the existing wardrobe lookup, bounded to 24 search results. Removed camera-bag fallback after fashion handbags surfaced for camera searches. Local TypeScript and targeted lint passed. 348 search, outfit and product-card tests passed in 27 suites, including sold-out and non-fashion exclusions. No migration or production catalogue changes. Verify a saree search and a non-fashion query after deployment.

## Bounded catalogue reads · 2027-01-01 · base 861c379

Source-only patch: SQLite ordinary newest catalogue pages select compact IDs before loading wide rows and retain the same count, ordering, page clamp and all product links. Brand slug/name filtering resolves matching brand IDs without the per-product count join; homepage reuses its category promotion index and existing clicked rail before querying a fallback. Synthetic 57,678-record medians: listing SQL 137.8 → 26.4 ms, brand count 61.6 → 22.6 ms; 200,000-record listing 387.6 → 96.0 ms. Equivalent rows/ordering and brand selection checked in isolated fixtures; no live speed or Core Web Vitals claim. No migration, product, offer, media or settings change. Exact-head CI and approved backup-gated deployment still required.

### 2027-01-01 | Reversible photo review on 861c379

Admin Analytics now includes PhotoHoldControls and the owner-only catalogue/photo-hold endpoint. The queue excludes usable gallery evidence. Preview the 25-item pilot and verify rollback before holding up to 41,160 conflicts. Only status and update time change on products. The SQLite ledger and separate private recovery file on the same persistent volume are not offsite backups. Preview all to find rollback batches. Edited timestamps and slugs are skipped. Three focused suites passed (11 tests), including failed file writes and stale plans. Release and live execution require separate verification.

### 2027-01-01 | Owner review for unresolved photo drafts on efbb992

PhotoHoldControls and the photo-restore route use photo-recycle.ts to preview verified holds in ranges of up to 1,000. Signed ranges are rechecked inside each transaction. Recycle records include tombstones, a private receipt and audit log. Only unchanged draft conflicts qualify. Standard recycle recovery is available for 90 days. No automatic move on deploy. TypeScript, targeted lint and 16 focused tests passed. Live use requires a separate owner action.

## Storefront presentation | 2027-01-02 | 60309348e81c

Release candidate. Check exact-head CI and verify production identity and shopper paths following a release.
