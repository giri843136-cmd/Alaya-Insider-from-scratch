# Hostinger deploy blocked: git clone times out

**Symptom (2026-12-11 15:25)** — hPanel deployment of `ad57813` fails after
`14m 2s`. The build never starts:

```
==> Cloning repository
Cloning github.com/giri843136-cmd/Alaya-Insider-from-scratch (branch: main)
ERROR: Cloning timed out after 14 minutes
```

Production therefore stayed on `d1b1359` while `main` moved to `ad57813`
(#336) and then `498a082` (#337). `/api/version` reports `stale: false`
throughout — correctly. A stale runtime is not the failure here; the build
host never got the files.

## Measured cause

| Component | Size |
|---|---|
| Tracked tree on `main` | **258.7 MB** over 2,177 files |
| `public/images` (category art, banners, thumbs) | **233.0 MB** over 1,031 files |
| Everything else tracked | 25.7 MB |
| Objects reachable from the 128 non-`main` branches | 256.3 MB (4,378 blobs) |
| `.git` in a full working clone | 249 MB |
| **Server-side repository (GitHub's own figure)** | **~429 MB** |

Each deploy clones the whole history. Two things made that clone expensive
enough to miss a 14-minute window:

1. **`public/images` is 90% of the tree** — 233 MB of category art that is
   referenced at runtime by path, never imported by the build.
2. **128 remote branches**, one per Arena session. They add ~256 MB of
   blobs that `main` never needs.

### What was checked and ruled out

- **Git LFS is not the cause.** `docs/zips/*.zip` are LFS pointers (133 B
  each) totalling **138.7 MB** of payload, but the objects do not resolve any
  more (`/info/lfs/objects/batch` → 422 for all 11). A clone fetches pointers
  and fails or skips. They are dead weight worth 138.7 MB of *intent*, not
  bytes on the wire.
- **`google_drive/` is not the cause.** It is **gitignored** (`.gitignore:91`)
  and is not in any tree. It never reaches the host.
- **Deleting the 102 branches whose PRs are merged reclaims only 2.6 MB.**
  Measured, not estimated. Branch cleanup is therefore not the fix, and it is
  not safe to automate: this repo squash-merges, so a merged branch is not an
  ancestor of `main` (`git branch --merged` matches nothing).
- **The tree itself is already correct** — nothing to remove for the build's
  sake. It is simply large.

## The unblock: archive deploy, no clone

`scripts/make-deploy-archive.mjs` exists for exactly this. It packs the
tracked tree and bakes `.build-identity.json`, so the host verifies the source
file-by-file **without git** — the constraint that motivated the script in the
first place (see `docs/RELEASE-PACKAGE-2026-11-27.md`).

Built from `main` @ `498a082` in a clean worktree of `origin/main`:

| | |
|---|---|
| Artifact | `hostinger-deploy-498a082.tar.gz` |
| Size | 247.2 MiB (259,360,000 B approx.) |
| Files | 2,176 |
| Baked commit | `498a082` |
| SHA-256 | `081bc3bd0ab16fe49baae7e2682d6a71cc399b1fac10cf419d9be0a2dbca4478` |

Verified after extraction **with no `.git` present**:

```
identity verifies without .git: true | 2176 files
verified 2176 file(s) against .build-identity.json (baked from 498a082)
```

Confirmed absent: `.git/`, `node_modules/`, `.next/`, any `*.db`. No production
data and no dependencies ride in a deploy.

### Procedure

1. hPanel → Deployments → Redeploy → **"Upload new files"**.
2. Upload `hostinger-deploy-498a082.tar.gz`.
3. Publish.
4. Confirm: `https://alayainsider.com/api/version?cb=<random>` must report
   `sha` starting `498a082`. `CB` is required — the endpoint is CDN-cached.
5. Then set `IMPORT_MEM_BUDGET_MIB` (≈150–180) before pressing Import.

**Rebuild, don't reuse, if `main` moves.** The archive's identity is baked from
one commit; a later `main` must be packed again or the host will verify a tree
that is no longer `main`.

```
git worktree add -f /tmp/main-clean origin/main
cd /tmp/main-clean && node scripts/make-deploy-archive.mjs --out /tmp/hostinger-deploy-<sha>.tar.gz
```

## Why not fix the clone instead

Making the clone fit in 14 minutes means shrinking history, not the tree:

- **`public/images` → object storage** (Supabase bucket already in use for
  backups, or the media host). This is the only change that removes 233 MB from
  every clone. Needs a path rewrite and a serving decision for ~1,031 files.
- **Prune the 128 branches** — 2.6 MB. Not worth the risk of deleting unmerged
  work, and it does not address the 233 MB.

An LFS-to-object-storage move for `public/images` is the durable answer, but it
is a separate piece of work and it is **not** required to ship the import fix.

---

## Update — 2026-12-12: the squash landed, the clone did not shrink, and that is expected

The `Squash main history` workflow was run and **succeeded** (`main` →
`9129e04`, one commit, tree byte-identical to the previous tip — verified by
comparing `git rev-parse <commit>^{tree}` before and after). The pre-squash
history is archived as the `main-history-before-squash` artifact (493 MB,
expires 2027-03-12) and the operation is reversible from it.

**The clone is still expensive, and the reason is not `main`.** Refs, measured
rather than assumed:

| | |
|---|---|
| Remote branches | **129** (one per Arena session) |
| Carrying content identical to `main` | **2** |
| Carrying content that exists nowhere else | **127** |
| `main`'s tree | 91.8 MiB over 2,220 files |
| `public/images` within it | 66.1 MiB over 1,031 files |

A clone fetches the objects of every branch, so squashing `main` could never
have been the whole fix — and the 127 unique branches **must not be deleted**.
This supersedes the earlier "prune the 128 branches — 2.6 MB" note only in its
figure; the conclusion is unchanged and now firmer: branch deletion is not the
fix, it is a way to lose the owner's work.

### The supported path is now one click

`.github/workflows/deploy-archive.yml` runs on every push to `main` and can be
dispatched by hand. It packs a clean checkout of `main` with
`scripts/make-deploy-archive.mjs`, so the archive cannot differ from what CI
tested, and it verifies `.build-identity.json` file-by-file — **no git on the
build host**.

1. Actions tab → **Build deploy archive** → latest run
2. Download the **`alaya-deploy`** artifact (run #1: 80 MB, 2,223 files)
3. hPanel → Deployments → Redeploy → **Upload new files**

This is how #364 and #365 reach production, and how every future merge will.
The manual `git worktree` recipe above still works and is equivalent.

**What would still make a real clone cheap:** moving `public/images` (66 MiB,
1,031 files) to object storage and rewriting the paths. That remains the durable
answer and remains separate work; it is no longer on the critical path, because
nothing has to clone any more.
