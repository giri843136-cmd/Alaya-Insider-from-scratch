# RUNBOOK — Going live with the Amazon Creators API (Amazon.in + Amazon.com)

> **PLATFORM TRUTH (2026-09-19, supersedes any pm2/SSH/.env/nginx instruction
> below):** production is the Hostinger **hPanel Node.js runtime**. There is
> no VPS, no root, no SSH, no pm2, no on-box shell, no nginx layer we control.
> **Push to `main` IS the deploy** (automatic, within seconds); **revert-and-
> push IS the rollback**. Environment variables live in hPanel, not in a
> `.env` file. Legacy pm2/`.env`/VPS passages in this document pre-date that
> discovery and are scheduled for the TASK 25 rewrite; nothing in this repo
> references a deploy or rollback script any more (they were removed from
> HEAD and a test keeps them out).

This is the step-by-step guide for **alayainsider.com**. The site is a
**dual-store** system:

| Store | Marketplace | Tag | Credential version | Token endpoint | Currency |
|---|---|---|---|---|---|
| India 🇮🇳 | www.amazon.in | `alayainsider-21` | 3.2 (EU) | api.amazon.co.uk | INR ₹ |
| United States 🇺🇸 | www.amazon.com | `alayainsider-20` | 3.1 (NA) | api.amazon.com | USD $ |

Visitors are routed **server-side**: India → amazon.in + ₹; any other
**detected** country (US, DE, GB, AE, …) → amazon.com + $ with the `-20` tag
— the international default — and **Amazon OneLink** rewrites those `.com`
anchors to each visitor's local store (a German visitor lands on amazon.de
with `-20`). Products without a US ASIN — and visitors whose country cannot
be detected — keep the .in rendering: those products only exist on
amazon.in.

Geo detection chain (first hit wins): `CF-IPCountry` header → MaxMind
GeoLite2 local DB (`data/GeoLite2-Country.mmdb`, optional) → default India.
As of 2026-09-04 the site is served by Hostinger's hcdn (not Cloudflare), so
`CF-IPCountry` is currently absent — install GeoLite2 (see "Install
GeoLite2") to activate IP-based routing; until then every visitor defaults to
the India store (.in rendering).

> ⚠️ **PA-API 5.0 no longer exists.** Amazon deprecated Product Advertising
> API 5.0 on **April 30, 2026** and retired the endpoint on **May 15, 2026**
> (`webservices.amazon.in/paapi5/...` now returns HTTP 404). The AWS Access
> Key + Secret + SigV4 flow from older tutorials **cannot work anymore**, with
> real keys or dummy keys. The official replacement is the **Amazon Creators
> API**: OAuth 2.0 (Credential ID + Credential Secret + Version), one global
> endpoint (`creatorsapi.amazon`), and a marketplace header. This codebase is
> already built against it. See "Credentials" below.

---

## What success looks like (your checklist)

- [ ] Product boxes show the real Amazon.in image, live ₹ price, availability
- [ ] An "as of <date/time> IST" stamp sits next to product-page prices
- [ ] All Amazon links carry your real tag ending `-21` (`alayainsider-21`)
- [ ] One test click lands on the right amazon.in product with your tag in the URL
- [ ] No errors in `data/logs/creators-api.log` after 24h; hourly cron refreshes visible per store
- [ ] (US optional) US visitors see $ + amazon.com links; other detected countries get the .com default that OneLink localizes

> Timezone note: "as of" stamps show **IST** for India-store prices and **UTC**
> for US-store prices (each price is stamped in its own store's timezone).

---

## Adding the US store later

The US store is **optional** and the site works perfectly India-first without
it — the US tab simply shows "Not configured". Add it whenever the US
Associates account is approved:

1. Get US credentials from **affiliate-program.amazon.com** → Tools → Creators
   API (primary owner; approval / qualifying-sales gate applies per store).
   Amazon.com accounts use credential version **3.1** (NA).
2. Admin → **Amazon API** → **United States 🇺🇸** tab.
3. Paste Credential ID / Secret / Version (`3.1`) / Partner Tag
   (`alayainsider-20`). Marketplace is fixed to www.amazon.com.
4. Click **Run connection test** with three amazon.com ASINs (clothing /
   handbag / watch). Dummy keys → `invalid_client` = plumbing OK.
5. Products need a **US ASIN**. Set it per product in Admin → Products →
   Affiliate → **US Shopping (amazon.com)** URL field. ⚠️ **The seeded
   ASINs are not valid on either marketplace.** A 2026-09-04 live audit found
   the catalog reused one fabricated ASIN string per product: 19/20 return
   404 on amazon.in (1 maps to a different product) and 18/20 return 404 on
   amazon.com (2 map to different products). Run `node scripts/fix-amazon-links.js`
   on the server (dry-run first, then `--apply`; it backs up the DB) to write
   the 12 verified amazon.in ASINs + 16 verified amazon.com ASINs and
   neutralize the 4 products with no US listing. Products with **no genuine
   amazon.in listing** (MUJI items, Away toiletry bag, Aesop Reverence Hand
   Balm — printed by the script as a REVIEW list) keep their dead India CTA
   until you decide editorially: find a real listing, or unpublish/rewrite
   the product. To source a listing for a new product run
   `node scripts/find-in-listing.js "Product Name"`.
6. US visitors now see $ prices + amazon.com links with `alayainsider-20`.
   Products without a US listing fall back to the .in price/link automatically.
   Once GeoLite2 is installed (below), the same .com default serves every
   non-India visitor, with OneLink localizing their links.

## Bulk product import (CSV)

Admin → **Import CSV** (`/admin/import`) pastes a CSV and creates products as
**drafts** (safe default — review in Admin → Products before publishing).

Required columns: `name`, `category` (must ALREADY exist — unknown
categories are refused, never auto-created; see IMPORT-MAPPING.md for the
category map, incl. the furniture-rows rule and the ampersand-name caveat).
Optional columns:
`brand`, `short_description`, `why_we_recommend`, `best_for`, `pros`,
`cons`, `tags`, `buying_advice`, `primary_image` (URL), `image_source`
(`owner-photographed` | `owner-generated` | `supplier-permissioned` — anything
else normalizes to unverified), `india_asin`,
`us_asin`, `current_price`, `currency`, `rating`, `review_count`, `status`
(`draft`|`published`), `seo_title`, `seo_description`. Pros/cons/tags are
pipe (`|`) separated. `india_asin` / `us_asin` build the tagged
amazon.in / amazon.com URLs automatically (`alayainsider-21` / `-20`).

⚠️ Verify every ASIN in your browser before importing — the seeded catalog's
ASINs were invalid on both marketplaces (see the audit note in “Adding the US
store later”). Endpoint: `POST /api/products/import` (admin auth).

### One-click fix for the existing (broken) catalog — no server terminal needed

Admin → **Import CSV** → “Existing catalog — apply verified link fixes”:
**Preview fixes** (dry run) then **Apply verified link fixes**. The endpoint
`POST /api/products/apply-amazon-fixes` (admin auth) runs on the server, so it
updates the **live database** directly — no SSH/hPanel terminal required. It
backs up `data/alaya.db` to `data/backups/` first, writes the 12 verified
amazon.in ASINs + 16 verified amazon.com ASINs, neutralizes the 4 with no US
listing, archives the 4 with no listing on either store, and drafts the 4
.com-only products. Equivalent to the terminal script
`scripts/fix-amazon-links.js --unpublish-noin --apply`.

## The demo catalogue is seeded ONCE (2026-11-19)

Owner report: "when i try to add or remove any product its getting temperverly
deleted again after some time its showing products."

Cause: `seedDemoData()` ran on every boot and only checked *"is the products
table empty?"*. Archiving rows leaves them in the table (no re-seed), but
purging the recycle bin — or a host that lost `data/alaya.db` — leaves it
empty, and the next boot re-created all twenty demo products.

Now:
- A database that has been seeded carries `site_settings.demo_seed_completed`
  and is **never seeded again**, empty catalogue included.
- A database that already had products when the marker was introduced is
  marked on its next boot and left untouched.
- **Production seeds nothing** unless `SEED_DEMO=1`. A fresh production host
  starts with an empty catalogue.

Reseed on purpose (demo box / local dev): `SEED_DEMO=1 npm run dev`, or delete
the marker row and restart.

A product created in Admin → Products starts as **draft** and is invisible on
the storefront until you press **Publish** — if a new product seems to vanish,
check its status badge before assuming it was deleted.

## Removing the whole catalog (the seeded/demo products)

**Production (no shell — this is the path that actually runs).**
Admin → **Products** (`/admin/products`) → tick the header checkbox (selects
every row in the list) → **Archive (N)** → confirm. That is the app's own
removal: `deleted_at = now()`, `status = 'archived'`, every public query stops
seeing the row, and the recycle bin keeps it for 90 days.

**Undo:** Admin → Products → **Archived** filter → **Restore all**
(`POST /api/admin/products/bulk-restore`), or per row → Restore.

**⚠️ Never hard-delete the rows.** `seed-demo.ts` re-seeds the demo catalog
whenever `products` is EMPTY (`COUNT(*) > 0` guard). Deleting the rows means
the next boot puts all 20 demo products back — a purge cannot empty this site.

**Local copy / any host with a shell:**

```bash
node scripts/remove-all-products.mjs                       # report only, writes nothing
node scripts/remove-all-products.mjs --apply --cascade     # archive all + hide emptied collections/comparisons
node scripts/remove-all-products.mjs --undo                # restore from the newest backup
```

The script writes every row it is about to hide to
`data/product-removal-backups/` (git-ignored) and re-reads it before touching
anything, so `--undo` restores names, copy, ASINs and links exactly. It uses
the same soft-delete state as the admin button and never deletes a row.

**What the storefront looks like afterwards (measured on a scratch DB):**
`/products` — "0 curated products", "No products found", no department or brand
facets; `/collections` — "Collections are being assembled"; `/compare` — "No
comparisons"; product URLs 404; sitemap carries zero `/product/` URLs. With
`--cascade`, collections that lost every product go inactive and comparisons
with fewer than one live member are drafted.

## Installing OneLink in admin

OneLink rewrites Amazon anchors for the **9 secondary marketplaces** to each
visitor's local store with the `-20` tag. Everything on this site is already
OneLink-ready — product links are **direct amazon.in / amazon.com anchors**
(no `/go/` redirector), so OneLink can see and rewrite them.

1. In the **US** Associates account: Account Settings → OneLink → generate the
   snippet (or copy from the "OneLink" product linking tool).
2. Admin → **Amazon API** → **Amazon OneLink** section → paste the snippet →
   **Save & validate**.
3. Only `<script src="https://…amazon-adsystem.com|amazon.com|amazon.co.uk">`
   is accepted — inline JS or other hosts are rejected. The validated src(s)
   are injected site-wide via `next/script` (`afterInteractive`).
4. Status chip turns **Installed**. Verify on a live page with a German/UK
   visitor (or `x-test-geo: DE` in a dev build) that the anchor still points
   directly at amazon.in — OneLink performs the rewrite in the visitor's
   browser.

---

## Before you start (get the credentials)

Creators API credentials come from **Amazon Associates Central**, not from the
old PA-API console:

1. Sign in to Associates Central with the **primary account owner** of your
   Amazon.in store (final-accepted status; the store may need recent
   qualifying referred sales — Amazon gates Creators API access per region).
2. Menu → **Tools → Creators API** (or the "CreatorsAPI" tab).
3. **Create Application** → name it (e.g. "Alaya Insider").
4. **Create Credential** → copy and store:
   - **Credential ID** (replaces the old Access Key)
   - **Credential Secret** (replaces the old Secret Key — shown **once**)
   - **Version** — Amazon.in accounts are **3.2** (EU region)
5. Your **Partner Tag stays the same**: `alayainsider-21`.

If you don't see the Creators API tab, you don't have access yet — apply via
Associates Central support. **Do not** try to reuse old PA-API access/secret
keys; Amazon explicitly states they will not work.

---

## Switch to real keys (≈2 minutes per store)

1. Deploy this code (see the repo's DEPLOYMENT.md / Hostinger git deploy).
2. Open **https://alayainsider.com/admin** → **Amazon API** (left sidebar).
3. Pick the store tab (**India 🇮🇳** or **United States 🇺🇸**).
4. Paste:
   - **Credential ID**
   - **Credential Secret** (blank = keep the stored one if you're just fixing a tag)
   - **Credential Version** → `3.2` (India) or `3.1` (US)
   - **Partner Tag** → `alayainsider-21` (India) or `alayainsider-20` (US)
   - **Marketplace** → fixed per store, not editable
5. Click **Save credentials**. (Each secret is encrypted separately in the
   database with `AUTH_SECRET`; never shown again or sent to the browser.)
6. Click **Run connection test** with three ASINs for that store's marketplace.
   - Real keys ⇒ items appear with images + prices. Done.
   - Any error ⇒ see "Troubleshooting" below.
7. Repeat on the other tab if you have that store's credentials.

### 60-second post-entry smoke test

1. Open any product page → you should see a price with
   *"as of … · Live price from Amazon.(in|com), refreshed hourly"* for your
   geo store (India visitors: ₹ + IST; US visitors with a US ASIN on the
   product: $ + UTC).
2. Open the homepage → product cards show prices for your store.
3. Click the primary shopping button → the correct amazon marketplace opens
   **with your real tag** (`-21` or `-20`) in the URL — a **direct** amazon
   URL, not a `/go/` redirect.
4. Open **Admin → Amazon API** → each store's "Last connection test" + "Last
   successful API call" show recent timestamps; the cron card shows
   `live / refreshed` counts per store.
5. Check `data/logs/creators-api.log` (server-side only) — lines are prefixed
   `[in]` / `[us]` per store.
6. Geo simulation (dev only): send header `x-test-geo: US` to see the US
   rendering, `x-test-geo: DE` to see the .com international default (products
   with a US ASIN), `x-test-geo: IN` for the India rendering.

---

## Install GeoLite2 (activate per-country routing)

Routing is India-first until a country can be detected per request. Detection
is free and stays entirely server-side (no third-party geo API, no
client-side lookup): drop a MaxMind **GeoLite2-Country.mmdb** into
`data/GeoLite2-Country.mmdb` (or point `GEOIP_DB_PATH` at it). Until the file
exists every visitor is treated as India (.in rendering); once installed,
non-India visitors get the amazon.com default (`-20`) that OneLink localizes
for their local marketplace.

1. Create a free MaxMind account: maxmind.com → GeoLite2 → Sign up.
2. Account → **Manage License Keys** → generate a key.
3. On the server, download + install the DB (≈6 MB):
   ```bash
   node scripts/install-geolite2.js --license-key=XXXXXXXX
   ```
   (the installer also accepts `MAXMIND_LICENSE_KEY` in `.env`)
4. Make the GeoLite2 file available to the app. PLATFORM TRUTH (2026-09-23):
   this host has no SSH/pm2/on-box shell — you cannot "restart" anything and
   cannot run the installer on the server. The file must be uploaded via
   hPanel File Manager to the path `src/lib/geo.ts` resolves, and the app
   picks it up on the next request or deploy. If the path is only creatable
   on-box, this step is NOT EXECUTABLE ON THIS HOST and the feature stays
   off — record it as such rather than improvising.

Verify with a real IP: `curl -s -H 'x-forwarded-for: 1.2.3.4' …` is dev-only;
simplest is the smoke-test header `x-test-geo: DE|US|IN` on a dev build, or a
VPN test in production.

### Monthly auto-refresh (recommended)

MaxMind publishes weekly; a monthly refresh is plenty. The DB swap is
atomic and failure-safe — a failed download leaves the previous `.mmdb`
untouched and the endpoint never throws.

1. Add `MAXMIND_LICENSE_KEY=<your key>` to `.env` on the server (needed only
   for the refresh; the one-off installer can use the flag instead).
2. In the same cron-job.org account as the price refresh, add a second job:
   ```
   URL:    https://alayainsider.com/api/cron/geolite2
   Method: POST
   Header: x-cron-secret: <CRON_SECRET from .env>
   Every:  monthly (1st of the month is fine)
   ```
3. Response: `ok:true` + new file size/build date on success;
   `skipped:true` when the license key is unset; `502` with a reason on
   failure (the old DB is kept). The running process serves the DB it loaded
   at boot — the new file is picked up on the next restart/redeploy.

---

## Hourly refresh (cron)

Prices are cached for **1 hour** and refresh automatically on page views, but
Amazon policy (and low traffic) wants a guaranteed hourly refresh. Point an
external cron service at the refresh endpoint:

**cron-job.org / UptimeRobot (recommended)**
```
URL:    https://alayainsider.com/api/cron/amazon-prices
Method: POST
Header: x-cron-secret: <CRON_SECRET from .env>
Every:  60 minutes
```

**Server crontab alternative**
```bash
echo "0 * * * * curl -s -X POST -H 'x-cron-secret: <CRON_SECRET>' https://alayainsider.com/api/cron/amazon-prices >/dev/null" | crontab -
```

Set `CRON_SECRET` in `.env` first (any long random string). The same endpoint
can also be triggered from **Admin → Amazon API → "Refresh all prices now"**
(signed in as admin).

---

## Rollback plan (if real keys misbehave)

Fallback mode is always one click away and is safe/compliant:

1. **Admin → Amazon API → Clear credentials** on the offending store tab (it
   asks for confirmation). The site instantly returns to "Check current price
   on Amazon" text-link boxes for that store — no blank pages, no errors.
   Clearing the US store only returns the site to the India-first state.
2. If you also set `CREATORS_*` / `CREATORS_US_*` in `.env`, remove those
   lines and restart.
3. Restore-point backups taken before the dual-store integration:
   - Database: `data/backups/alaya-dualstore-20260904-144753.db` (pre-migration)
     and `data/backups/alaya-backup-20260904-131421.db` (original India build)
     (restore: `cp data/backups/alaya-dualstore-20260904-144753.db data/alaya.db` then restart)
   - Code: this repo — commit `4950381` is the pre-dual-store HEAD (India-only;
     `8a75c26` is the same code one commit earlier) and commit `3bda9a0` is the
     dual-store build. Undo a bad deploy by checking out / reverting to
     `4950381` and redeploying.

---

## Troubleshooting

| Symptom | Meaning / fix |
|---|---|
| Token test returns HTTP 401/400 `invalid_client` | Credentials rejected. Re-check Credential ID/Secret/Version. **With dummy keys this is the expected PASS result.** |
| `NotAuthorizedException` / "not approved" on GetItems | Credentials work but Creators API access isn't approved for the marketplace/region yet (or wrong Partner Tag for the store). |
| `ItemNotAccessible` | The ASIN isn't sold on that marketplace (amazon.in vs amazon.com) or isn't API-accessible. Paste an ASIN from an open product page on the same marketplace. |
| HTTP 429 throttling | Expected occasionally under bursts; the 1-hour cache absorbs it. Don't raise request volume — the cache refresh cadence already exceeds requirements. |
| Product shows fallback text after saving keys | Cache retains failed lookups for 60s per store. Wait a minute, or run "Refresh all prices now". |
| Secret decryption error in logs | `AUTH_SECRET` changed after saving the secret → re-enter the Credential Secret once. |
| International visitor still sees ₹ | Product has no US ASIN (no `us_affiliate_url` and no amazon.com `global_affiliate_url`) → intentional .in fallback (the product only exists on amazon.in). Add the US URL in the product editor. |
| International visitor gets .in links for everything | Country not detected (no GeoLite2 DB, no CF header) → everyone currently defaults to India. Install GeoLite2 (see above) to activate per-country routing. |
| OneLink "Installed" but links not rewritten | Confirm product anchors are direct amazon.in/com URLs (they are — the `/go/` redirector was removed for Amazon links) and the snippet src host is amazon-adsystem.com. |
| Page loads but price empty / stale | Confirm the product row has an affiliate URL for that store. Products without one intentionally show fallback text. |

---

## Admin login lockout (login_lockouts table)

5 consecutive failed logins lock the **account** and the **source IP** for 15
minutes (per identifier). Rows live in the app's sqlite DB, table
`login_lockouts` (identifier, fail_count, locked_until, last_failure_at).
Expired locks are ignored automatically — there is no cron and nothing to
reset for normal operation.

**Unlock a locked admin NOW (production, deliberate action only):**

```bash
# PLATFORM TRUTH (2026-09-23): there is no VPS and no on-box shell on this
# host (see PLATFORM TRUTH at the top of this file). This command CANNOT run
# against the live production DB. It is kept verbatim because it is exactly
# what to run against a DOWNLOADED copy (read-only audit) — see
# scripts/prod-db-audit.js for the audit form. Mutating the LIVE DB requires
# hPanel tooling during a maintenance window: last resort only.
cd /path/to/alaya-insider   # project root (DATABASE_PATH points at data/alaya.db)
node -e "
const db = require('better-sqlite3')(process.env.DATABASE_PATH || './data/alaya.db');
const out = db.prepare(\"DELETE FROM login_lockouts WHERE identifier = ?\").run('<ip-or-email>');
console.log('rows deleted:', out.changes);
"
```

Replace `<ip-or-email>` with the exact locked identifier (the account key is
the lowercased login email/username; the IP key is the single X-Forwarded-For
address nginx forwarded — one element only, multi-element headers are
rejected as spoofed — or `shared:untrustable-ip` for requests that arrived
without a parseable one). Deleting the account row only clears the account
lock; delete the IP row too if the source IP was also locked. Never run this
as routine cleanup — it is for "I locked myself out" moments.

**Row growth — no pruning is automatic.** `login_lockouts` rows are never
deleted by the app (except by a successful login clearing that request's
account+IP rows), so the table grows by one row per new account/IP that ever
fails a login. In practice this is tiny (one row per attacker IP / typo), but
if it ever matters, this is the safe manual cleanup — it removes ONLY rows
whose lock already expired, never an active lock:

```bash
# Same platform truth as above: no VPS — run only against a downloaded copy.
node -e "
const db = require('better-sqlite3')(process.env.DATABASE_PATH || './data/alaya.db');
const out = db.prepare(\"DELETE FROM login_lockouts WHERE locked_until IS NOT NULL AND locked_until <= ?\").run(new Date().toISOString());
console.log('expired rows deleted:', out.changes);
"
```

**`X-Forwarded-For` and the per-IP lockout — ONE unit (FIX D + FIX G).**
The per-IP login lockout is only as real as the edge's XFF handling. There is
no nginx layer we control: the platform chain is client → hcdn (Hostinger CDN)
→ Node (hPanel Node.js runtime), and the edge is configured in hPanel, not by
any script in this repo.

1. **Edge behaviour to confirm (hPanel-side, not repo-side):** the platform
   edge must OVERWRITE `X-Forwarded-For` with the single address it saw —
   never append (appending preserves the attacker's header:
   `X-Forwarded-For: 8.8.8.8` would arrive as `8.8.8.8, <hcdn-ip>` and any
   code reading that chain reads attacker input). The
   app additionally rejects ANY multi-element XFF header as spoofed
   (`IP_UNTRUSTABLE`), and the shared untrustable bucket **records but never
   locks** — the account lock is authoritative — so no XFF failure mode can
   lock legitimate logins out (self-DoS) or bypass the account lock. Never
   reintroduce `$proxy_add_x_forwarded_for` in front of this app, and never
   use any `X-Forwarded-*` value for an authorization decision.
2. **Single verification command (run after any edge change).**
   Enable the debug echo once via the hPanel environment configuration
   (`DEBUG_IP=1`), REDEPLOY (git push, verify x-app-rev), run BOTH curls,
   then remove `DEBUG_IP` and redeploy again:

   ```bash
   # Enter the existing CRON_SECRET from hPanel without putting it in shell history.
   read -rsp "CRON_SECRET: " CRON_SECRET; echo
   curl -s --config - <<EOF
   header = "X-Cron-Secret: ${CRON_SECRET}"
   header = "X-Forwarded-For: 8.8.8.8"
   url = "https://alayainsider.com/api/debug/peer-ip"
   EOF
   curl -s --config - <<EOF
   header = "X-Cron-Secret: ${CRON_SECRET}"
   url = "https://alayainsider.com/api/debug/peer-ip"
   EOF
   unset CRON_SECRET
   ```

   Read the `resolved` / `headers.x-forwarded-for` / `verdict` fields:
   - Spoofed call shows `"resolved":"ip-untrustable"` with a MULTI-element
     x-forwarded-for → the edge APPENDS/passes client XFF through: FIX the
     nginx overwrite before trusting per-IP lockout keys.
   - Spoofed call shows a single x-forwarded-for element equal to the same
     address the no-XFF call resolves → the edge OVERWRITES XFF: per-IP
     lockout is safe to trust.
   - No XFF header at all in either response → the edge strips/overwrites
     the header away; per-IP keys fall back to `shared:untrustable-ip`
     (record-only), which is safe but coarse.
   - Both calls printing `{"error":"Not found"}` means DEBUG_IP is not set
     (the route is 404 in normal operation).

Related hardening in the same change: the app **refuses to start** in
production without `AUTH_SECRET` (no fallback secret exists anymore). If the
app exits at boot with `AUTH_SECRET is not set`, generate one and add it to
the project `.env`:

```bash
# Generate a long random secret (value is shown on YOUR terminal — never
# paste it into tickets, chats, or git):
openssl rand -base64 48
# then set AUTH_SECRET in the host's environment configuration (hPanel —
# NOT VERIFIABLE FROM REPO which control exposes it) and redeploy; the app
# REFUSES to boot in production without it, so a successful canary IS the proof.

# Prove it is set WITHOUT revealing it (prints length only, e.g. AUTH_SECRET length=64):
node -e "console.log('AUTH_SECRET length=' + (process.env.AUTH_SECRET||'').trim().length)"
# On this host there is no pm2: run the length probe through any app-reachable
# endpoint that echoes env NAMES, or read it from the hPanel environment panel.
```

**Keep the env file OUTSIDE the repository (recommended).** `.env` is
gitignored and currently untracked (`git ls-files .env` prints nothing), but
gitignore is not a guarantee — one careless `git add -f .env` would capture
every secret in a commit, forever. The robust setup keeps the real env file
outside the repo and leaves only a symlink behind:

```bash
# PLATFORM TRUTH (2026-09-23): no VPS/no sudo — the /etc/alayainsider
# pattern below is NOT EXECUTABLE ON THIS HOST. Keep secrets in the host's
# environment configuration (hPanel) and never in the repo tree at all; the
# env file lives with the deploy, not inside it.
# One-time, on the VPS (kept for reference on hosts where it IS possible):
sudo install -d -m 700 /etc/alayainsider
sudo install -m 600 /dev/null /etc/alayainsider/alaya.env
sudo mv /path/to/alaya-insider/.env /etc/alayainsider/alaya.env   # move existing file out
sudo ln -sf /etc/alayainsider/alaya.env /path/to/alaya-insider/.env
```

Next still reads the project `.env` (the symlink resolves outside the repo),
while git can only ever track the symlink — a forced add would commit a path,
never the values. Alternative without a symlink on a shell host: export the
vars from the external file before starting the app. On THIS host, set them
in hPanel's environment controls and redeploy (a successful boot with the
x-app-rev canary is the proof the value was accepted).The same hygiene applies to `ADMIN_SEED_PASSWORD` and `CRON_SECRET`; the
Creators API credential secrets are stored encrypted in the DB (keyed by
`AUTH_SECRET`) and must never enter the repo either.

---

## Compliance notes (Amazon policy)

- **PRICE_ENRICHMENT_ENABLED=1 may only be set together with official-API-sourced
  display** — i.e. when the enricher is re-enabled, every displayed price/availability
  value must come from the official Creators API (never editorial/seeded/CSV values),
  and the TASK 3/5 removals (JSON-LD offers/ratings, price-claim copy) must be
  revisited in the same change. **CSV/admin entry must never repopulate
  `current_price`/`rating`/`review_count`** — those columns stay NULL until an
  official source exists (the NULLing script was removed from HEAD; the
  quarantine is enforced in schema/code — see TASK 4).
- **Refresh cadence**: prices refresh hourly (1-hour cache per store). While
  `PRICE_ENRICHMENT_ENABLED` is unset the enricher is a display no-op and nothing
  is shown; the cache only feeds the admin/ops surfaces.
- **No scraping**: all live data comes from the official Creators API over HTTPS.
  This codebase never fetches, crawls or parses amazon.com/.in HTML.
- **Images**: the site displays its own editorial product images; the admin
  connection test hotlinks Amazon CDN images (never re-hosted/downloaded).
- **Ratings**: no star ratings or review counts are displayed anywhere — the
  editorial DB values were quarantined (TASK 4) and the Creators API does not
  return them. Keep it that way until an official source is approved for display.
- **Disclosure**: all outbound buttons are `rel="nofollow sponsored"`,
  `target="_blank"`, with the exact sentence "As an Amazon Associate I earn from
  qualifying purchases." rendered adjacent to every CTA (plus the `(paid link)`
  PaidLinkTag label).
- **OneLink**: product links are direct amazon.in/amazon.com anchors (no `/go/`
  internal redirector), so OneLink can rewrite them for secondary markets.
- **Secrets**: Credential Secret is encrypted at rest (AES-256-GCM keyed by
  `AUTH_SECRET`), never returned to the browser, never logged, never in
  sitemap/RSS/JSON. Failures log only to `data/logs/creators-api.log`.

---

## Where the code lives

| Concern | File |
|---|---|
| Store definitions (in/us, tags, token endpoints) | `src/lib/stores.ts` |
| Creators API client (OAuth2 per store, GetItems, encryption, diagnostics) | `src/lib/creators-api.ts` |
| Geo detection (CF-IPCountry → MaxMind → India default; non-India → .com) | `src/lib/geo.ts` |
| Price cache + page helpers (per-store 1h TTL, ASIN resolution, direct URLs) | `src/lib/amazon-price.ts`, `src/lib/price-format.ts` |
| Product JSON-LD builder (store-consistent, omit-when-no-price) | `src/lib/product-schema.ts` |
| OneLink sanitizer + root-layout injection | `src/lib/onelink.ts`, `src/lib/onelink-server.ts`, `src/app/layout.tsx` |
| Cache table + dual-store migration + amazon_clicks | `src/lib/schema.ts` |
| Credentials UI (two tabs) + OneLink + logs + cache table | `src/app/admin/amazon/page.tsx`, `src/app/api/creators/*` |
| Hourly refresh endpoint (both stores) | `src/app/api/cron/amazon-prices/route.ts` |
| Click beacon (direct anchors stay direct) | `src/app/api/clicks/route.ts`, `src/components/public/DestinationSelector.tsx` |
| Standalone plumbing diagnostic (both token endpoints) | `scripts/diagnose-creators.js` |
| Env reference | `.env.example` (CREATORS_*, CREATORS_US_*, GEOIP_DB_PATH, CRON_SECRET) |

---

## Deploying to Hostinger (TASK 28)

Deploy and rollback are push-driven: pushing or merging to `main` deploys
automatically on the Hostinger hPanel Node.js runtime (no deploy script, no
pm2, no SSH, no on-box git checkout; env vars live in hPanel, not .env).
There is no rollback script — a rollback IS `git revert <sha> && git push`,
which deploys the revert within seconds.

```bash
# from your workstation:
git push origin main          # deploy
git revert --no-edit <sha> && git push origin main   # rollback
```

### DEBUG_IP (edge-chain probe) — enable → probe → record → DISABLE

`DEBUG_IP=1` turns on `GET /api/debug/peer-ip`, which echoes `via`,
`x-real-ip`, `host` and the raw XFF chain — enough to fingerprint the edge.
**Never leave it on.**

```bash
# 1) enable
echo 'DEBUG_IP=1' >> .env && pm2 restart alayainsider --update-env

# 2) run BOTH probes
curl -s 'https://alayainsider.com/api/debug/peer-ip' -H 'X-Forwarded-For: 8.8.8.8'
curl -s 'https://alayainsider.com/api/debug/peer-ip'

# 3) record the verdict in DEPLOYS.md or your notes:
#    - spoofed header SURVIVES (multi-element XFF, resolved=IP_UNTRUSTABLE)
#      → hcdn APPENDS/passes XFF; per-IP lockout stays account-authoritative
#      (the app rejects multi-element chains by design)
#    - spoofed header GONE (single element, resolved = the IP nginx saw)
#      → hcdn OVERWRITES XFF; per-IP lockout keys on real client IPs

# 4) DISABLE — mandatory, same session
sed -i '/^DEBUG_IP=/d' .env && pm2 restart alayainsider --update-env
```

The deploy verification suite fails if the debug route answers anything but 404,
so a forgotten `DEBUG_IP=1` blocks the next deploy.

### AUTH_SECRET rotation — two consequences, not one

Rotating `AUTH_SECRET` (1) **invalidates all admin sessions** — everyone logs in
again, and (2) **breaks decryption of the AES-stored Creators API Credential
Secret** (it is encrypted keyed by `AUTH_SECRET`). After rotating, re-enter the
Amazon credential **once** in `/admin` → Amazon API, then verify with the
connection test. Symptom if you forget: `Secret decryption error` in the logs
(troubleshooting table above).

### Commercial fields stay NULL until an official source exists

The NULLing script was removed from HEAD (WAVE 0 cleanup) and never runs
against production; the quarantine lives in schema and code, not in a
script. Commercial columns (`current_price`, `previous_price`, `rating`,
`review_count`, `currency`, `in_stock` semantics) stay NULL/absent unless
TASK 22/32 bring an official-API source, and the public projection strips
them regardless.

The platform edge (hcdn) is configured in hPanel, not in this repo. The
app-side protection is what this repo owns and tests: it rejects ANY
multi-element XFF header as spoofed (`IP_UNTRUSTABLE`) — never reintroduce an
appending proxy in front of this app, and never use any `X-Forwarded-*` value
for an authorization decision.

### DEPLOYS.md — per-deploy log

DEPLOYS.md records one row per push-deploy (kept by hand now that deploys are
push-driven):

| Column | Meaning |
|---|---|
| Date (UTC) | when the deploy finished |
| Sha | the 40-char sha that is live |
| Checks passed | e.g. `10/10` — the verification suite tally |
| Rollback | `no` on success — change to `yes` (by hand) if you later revert-and-push |

Deploys are push-driven (hPanel auto-deploys `main`); keep the row committed
by hand before the next push.

## What survives a restart, a redeploy and a re-seed

Owner ruling (2026-11-29): *"it should not change until I make any changes in the
only admin panel."* Pinned by `src/lib/__tests__/owner-edits-survive-boot.guard.test.ts`,
which boots the real `ensureDbReady()` twice against one database with panel
edits written in between and compares every row field for field.

**Guaranteed — no boot ever overwrites these:**

| Surface | Why |
|---|---|
| Products (name, price, SEO copy, images, status, links) | the shipped catalogue loads only into an EMPTY table, and only on a first install |
| Category name, order, parent | `owner_edited` — set by the categories PUT the moment a save moves name/slug/parent/order; the taxonomy pass then treats the row as the owner's |
| Category descriptions / SEO copy | filled only while the column is empty |
| Site settings, pages, homepage sections, hero slides, menus | `INSERT OR IGNORE` on the natural key — an existing row is never updated |
| Articles, brands, collections | seeded only into an empty table |
| Deleted products | `purged_products` + `product_deletions` tombstones outrank the shipped seed |

**Deliberately NOT guaranteed (know these):**

- Emptying an ENTIRE table re-fills it at the next boot: delete all homepage
  sections (or all site settings) and the defaults return. Deleting *some* is
  permanent. The exception exists so a brand-new install cannot boot blank.
- An existing database whose products table is empty is **never** re-imported
  (`existing-database`), so "I emptied the catalogue on purpose" stays empty.
  `SEED_CATALOGUE=1` re-runs the loader, which still only INSERT-OR-IGNOREs.
- A fabricated build (new deploy) does not carry panel changes that live only in
  the database — that is what the catalogue snapshot is for.


## Is my merge actually serving? (`deploy-status`)

`/api/version`'s `stale` field compares the RUNNING process with the build **on
disk**. It says nothing about whether that build is behind `main` — on
2026-11-29 the site reported `stale: false` while two merges had never deployed.

```bash
node scripts/deploy-status.mjs                  # against https://alayainsider.com
node scripts/deploy-status.mjs --json           # machine-readable
node scripts/deploy-status.mjs --url http://localhost:3000
```

Exit codes: `0` current, `1` behind, `2` could not check. Read-only.

| Verdict | Meaning | Action |
|---|---|---|
| `CURRENT` | served == disk == HEAD == origin/main | none |
| `SERVING-STALE` | the process predates its own build | restart the app |
| `BUILD-STALE` | the build predates the checkout | rebuild |
| `DEPLOY-BEHIND` | the build predates `origin/main` | the deploy is stuck — open hPanel → the Node app → deployment/build log |

If `DEPLOY-BEHIND` persists: the host is not building what you merged. Check the
build log for a failed step (`bake-committed-identity` → `predeploy-backup` →
`next build`). The predeploy gate refuses to build over a deployment it cannot
verify, and it requires a verified backup younger than **30 hours** — a stalled
nightly backup will block every deploy, so check that too.

