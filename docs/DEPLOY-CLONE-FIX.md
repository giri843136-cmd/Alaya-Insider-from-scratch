# Deploy fix: the clone timeout is history size

**Status:** NOT NEEDED YET — read this box before running anything.
**Date:** 2026-12-11
**Runs against:** whatever `main` is when you run it — there is no pinned commit.

> ### The clone timeout is gone on its own
>
> A build on `main` (`2d67ba7`) cloned the repository in **1m 23s** and then
> failed much later, at the backup gate — not at the clone. The 14-minute clone
> timeout that this document exists to fix did **not** reproduce.
>
> So do **not** squash history yet. As of this writing the repository still
> reports ~505 MB and a green clone can turn red again if GitHub's clone cache
> is cold, so this fix stays ready. But it rewrites `main`, and rewriting history
> to solve a problem that is not currently happening is not worth it.
>
> **Run this only if a build actually fails at "Cloning repository" again.**
> If it fails anywhere else, this is the wrong document.
>
> What actually broke the builds is recorded in `docs/BACKUP-BUILD-GATE.md`.

---

## 1. What the failure actually was

hPanel deploys a Git app by **cloning the repository**. Its log, three times in
a row in a single 26m36s attempt:

```
==> Cloning repository
Cloning github.com/giri843136-cmd/Alaya-Insider-from-scratch (branch: main)
ERROR: Cloning timed out after 14 minutes
```

This is not a build failure, not a test failure, and not a code failure. CI has
been green on every commit. The clone itself does not finish inside Hostinger's
window.

## 2. Why, measured

| Quantity | Value |
|---|---|
| Repository size reported by GitHub | **440 MB** |
| Full clone (all branches + tags) | **488 MB** |
| Blobs reachable from the current tree | **89 MB** (2,160 files) |
| Blobs reachable from all history | **585 MB** (17,246) |
| Of which: past versions of category art | **462 MB** |

A full clone from a normal connection here takes **12 seconds**. So the data is
not corrupt and the pack is not pathological — hPanel's clone link is simply
bandwidth-bound, and 488 MB is too much for it.

Two earlier fixes were real but insufficient:

- **PR #345** re-encoded the art from 4800px to 1920px: the *tree* went from
  233 MB to 66 MB and the deploy archive from 247 MiB to 80.5 MiB. That helps a
  clone's checkout, not its transfer.
- Git keeps **every blob ever committed**. Superseded art stays reachable
  forever, so no file-level change can remove it.

## 3. Why branch deletion was not required

The owner asked to keep the 128 old branches. Measured, that is compatible:

| Scenario | Clone size |
|---|---|
| Today | 488 MB |
| `main` squashed, 128 branches **kept** | **~105 MB** (89 tree + 15.6 branch-unique) |
| `main` squashed, branches deleted | ~89 MB |

So: **squash `main` only.** No branch has to be deleted. (351 pull-request refs
exist on the remote and are managed by GitHub; they are not deletable and were
not counted on either side above.)

## 4. What the squash does, exactly

One commit, no parent, carrying **whatever tree `main` has at run time**:

```
git commit-tree "$(git rev-parse 'origin/main^{tree}')"
```

The script then verifies that the new commit's tree **is** the old tree, so the
deployed files cannot differ. There is deliberately **no pinned SHA**: an earlier
draft pinned one, and every merged PR made it stale and triggered a pointless
re-pin round trip. `git commit-tree` is deterministic over a tree, so the commit
is rebuilt on the spot and there is nothing to expire.

**Verified (on a squashed commit built exactly this way):**
- `git ls-tree -r` over both trees: identical, every path and blob SHA;
- file counts agree (2,190 at the time of writing);
- a clone of it: **79 MB**, all files present, `npm ci` (693 packages, 13 s),
  the targeted tests including `committed-identity` pass, `next build` in **59 s**.

## 5. What it costs, and the undo

Old commit SHAs on `main` stop resolving on GitHub. Anything that cites
`653bba61`, `42efe50a`, and so on, will 404.

The complete old history is preserved in a verified bundle:

```
data/backups/alaya-main-history-f2fae1f6.bundle    493 MB
git bundle verify → "The bundle records a complete history."
```

To inspect or restore it later:

```bash
git bundle verify data/backups/alaya-main-history-f2fae1f6.bundle
git clone data/backups/alaya-main-history-f2fae1f6.bundle /tmp/old-history
# or, to put the old history back on the remote:
git push --force /tmp/old-history HEAD:refs/heads/main
```

Note: `data/backups/` is git-ignored, so the bundle lives in the workspace and
on disk, not in the repository.

## 6. Running it

### Option A — no terminal needed (use this if you deploy from the panel)

**GitHub → Actions tab → "Squash main history (deploy fix)" → Run workflow.**

- type `squash` in the confirm box (it refuses anything else);
- leave "archive history" ticked;
- press **Run workflow**.

The run archives the full pre-squash history as the artifact
`main-history-before-squash` (90 days), verifies the squashed tree is identical
to the current one, pushes, and re-reads `main` from the remote to confirm.
Nothing is installed and nothing is typed on your machine.

If it fails at any gate it stops **before** touching `main`, and the old history
is already archived.

### Option B — from a terminal

```bash
bash scripts/squash-main-history.sh                 # dry run: prints every check
bash scripts/squash-main-history.sh --apply         # asks for confirmation
bash scripts/squash-main-history.sh --apply --yes   # non-interactive
```

The script refuses to proceed unless all of these hold:

1. `origin/main` is still exactly `f2fae1f6` (if it moved, it stops and asks for
   a fresh squash commit rather than silently squashing something else);
2. the squash commit's tree equals `origin/main`'s tree;
3. a verifying bundle of the old history exists;
4. both trees have the same file count.
   (With `--apply` it also asks you to type `squash` before touching the remote.)

Only then does it force-push, and afterwards it re-reads `refs/heads/main` from
the remote to confirm the push landed.

## 7. After the push

1. hPanel → **Deployments** → **Redeploy**. The clone should take seconds.
2. Confirm the running build:

   ```bash
   curl -s "https://alayainsider.com/api/version?cb=$(date +%s)" | head -c 300
   ```

   `sha` should be the squashed commit and `content.published` should be 56,954.

3. Only once that matches do the fixes from this session become live: BM25
   similarity search over the whole catalogue, the `?limit` clamp, and the
   backup-mismatch detail.

## 8. If the clone still times out after the squash

Then the constraint is not repository size and the answer is the other deploy
path — hPanel's archive upload, which does not clone at all. The archive is
built with `node scripts/make-deploy-archive.mjs` and is **80.5 MiB**:

```
/tmp/hostinger-deploy-latest.tar.gz   sha256 703c41ff…51af939
```

Hostinger's own docs note that creating an archive-based app for a domain that
already exists requires removing that website first, so this replaces the app
rather than repairing it. That is why it is the fallback, not the plan.
