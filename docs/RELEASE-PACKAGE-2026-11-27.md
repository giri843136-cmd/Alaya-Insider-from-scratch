# Release package — prepared, NOT deployed

**Prepared:** 2026-11-27 (IST) · **Frozen commit:** `bb27ecf391fc59916ac4a4d623bd8baf7f09e6fc`
**Freeze honoured:** PR #116 open, not merged · no deployment triggered · `DATABASE_PATH` untouched · no seeding · production still `2642d48`.

Both deployment shapes are prepared because the Hostinger deployment type is still unconfirmed (§1 of `DEPLOYMENT-GATE-2026-11-27.md`). Neither has been triggered.

---

## A · Archive package (ZIP/archive deployment)

| | |
|---|---|
| File | `/tmp/release/alaya-insider-bb27ecf.tar.gz` |
| SHA-256 | `612632dbf30e99210f4d7b3635d012ab12a5c3dc64874fd40de23924186b824b` |
| Size | 257,625,668 bytes (245.7 MiB) |
| Tracked files | 1,831 |
| Tree digest | `39e8bb03e13487f2…` (from `.build-identity.json`, verified over the same 1,831 files) |
| Commit baked | `bb27ecf` (branch `arena/05a46346-alaya-insider-from-scratch`) |
| Built by | `node scripts/make-deploy-archive.mjs --out /tmp/release/alaya-insider-bb27ecf.tar.gz` |

**Contents verified:** `.build-identity.json` present; **zero** entries matching `.db`, `node_modules`, or `.git` — no production data, no dependencies, no history can ride in a deploy.

**Important:** this archive is a *candidate*. If you merge PR #116, the archive must be rebuilt so its baked identity is the **merge commit on `main`**; the SHA-256 above applies only to this exact artifact. Rebuild command and the same report are produced automatically.

## B · Git package (Git deployment)

Nothing to upload. The artifact is the commit itself:

- Candidate ref: `origin/arena/05a46346-alaya-insider-from-scratch` @ `bb27ecf391fc59916ac4a4d623bd8baf7f09e6fc`
- After merge: the merge commit on `main` (identity baked by the postbuild marker as `sha=… via git`).

Server-side the host runs `npm ci` and `npm run build`; no prebuilt `.next` is needed and none is shipped.

---

## Files and artifacts required on the server (both types)

| Required | Why |
|---|---|
| `package.json`, `package-lock.json` | deterministic install |
| `next.config.mjs`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.*` | build |
| `src/` (541 files) | application |
| `public/` (1,030 files) | images and static assets — branding unchanged |
| `data/seed/catalogue.json` | last-resort catalogue; **must never overwrite an adopted database** |
| `scripts/` (49 files) incl. `write-build-marker.mjs` | commit traceability |
| `.build-identity.json` | lets a git-less build be dated without `ALLOW_UNDATED_BUILD` |
| `.next/` (produced by the host's build) | runtime bundle |

**Environment:** `AUTH_SECRET` (already set), `DATABASE_PATH` (**unchanged**), optional `ALAYA_DATA_DIR` (not needed — the resolver finds `$HOME/alaya-data` by itself), optional `SNAPSHOT_DIR` (not needed — the bootstrap marker enables snapshots), `SUPABASE_URL` + `SUPABASE_SECRET_KEY` + bucket `alaya-backups` (for off-site, item 6).

---

## Deployment instructions (to use only after you say GO)

### Archive deployment
1. hPanel → your Node app → **Deployments** → **Redeploy** → **Upload new files**.
2. Upload the `.tar.gz` above (rebuilt on `main` if merged).
3. Wait for install + build. The build marker dates itself from `.build-identity.json`; `ALLOW_UNDATED_BUILD` is neither needed nor set.

### Git deployment
1. hPanel → app → **Deployments** → connect/pull the branch or `main`.
2. Deploy; the host installs and builds.

### First boot after either
Expect, in order: adoption of `hbuilds/…/data/alaya.db` via `VACUUM INTO` → `/home/u131951911/alaya-data/alaya.db` → snapshots enabled.

**Verify before anything else** — `https://alayainsider.com/api/version`:

| Field | Required value |
|---|---|
| `database.external` | `true` |
| `database.source` | `"external"` |
| `database.recovery` | `"ok"` |
| `database.persistRoot.source` | `"home"` (with `chosen: true`) |
| `database.counts.products` | `21` |
| `content.categories` / `brands` | `452` / `6` |
| `content.latestWrite` | moving forward, not reset to build time |
| `backup.configured` | `true` once Supabase keys exist |

A snapshot file must appear in `alaya-data/snapshots/` (`alaya-YYYYMMDDTHHMMSSZ.db`), and its `integrity_check` must be `ok` before the database is called protected.

### Rollback (unchanged from the gate report)
Deploy the previous archive (`2642d48`, "Use previous files"). The old build directory — and the original `data/alaya.db`, which this code never modifies — remains reachable. If the persistent database cannot be opened, `getDb()` refuses and the site errors: **no seeding, no overwrite**.

---

## Status of the objective

| Objective | State |
|---|---|
| Database independent of replaceable deployment files | **Implemented, sandbox-verified, not deployed** |
| Administrator changes preserved | **Designed + proven in sandbox**, not yet demonstrated in production |
| Dummy product resurrection prevented | **Implemented** (populated-beats-empty, newest-first, tombstones unaffected) |
| Verified recovery path | **Local snapshots implemented**; **off-site still empty** |
| Production protected | **No** — `external:false`, `backup.configured:false`, bucket 0 objects |
