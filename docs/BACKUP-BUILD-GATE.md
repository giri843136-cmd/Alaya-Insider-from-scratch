# Why the deploy was failing, and what changed

**Date:** 2026-12-11
**Merged:** `#352` `7801311`, `#353` `fb7a1a5`, `#355` `0ec7a80`, `#356` `fc8c0f2`
**Status:** fixed in `main`; needs one redeploy, then one backup run.

---

## 1. Two separate failures, in sequence

The log showed the same message every time — `ERROR: Failed to build the
application` — but it was two different problems wearing one hat.

**First, the clone.** `Cloning completed in 1m 23s`. That is the fix from the
earlier rounds working: the clone no longer times out.

**Then the build died before it ever started.** `next build` never ran. The
build script is a chain:

```
bake-committed-identity → predeploy-backup → next build → write-build-marker
```

`predeploy-backup` exited non-zero, so the chain stopped there. The 28.9s
"build" was almost entirely that gate refusing to publish.

## 2. What the gate was objecting to

The gate does not trust an empty build-time database (hPanel injects
`DATABASE_PATH` only at run time). Instead it asks the **live site** to prove
that its real catalogue is external, healthy, and covered by a verified off-site
backup. The live site said:

```
"backupVerification": { "verified": false, ... "latestRunMatches": true }
"reason": "offsite-backup-not-verified"
```

and the gate's own independent inspection agreed with the live site's *name*
but not its *verdict*:

| candidate | products in archive | live products | manifest counts match? | verdict |
|---|---|---|---|---|
| **#1** (newest, what the live app names) | 57,636 | 57,636 | **false** | **unverified** |
| #2 | 30,867 | 57,636 | true | verified, but stale |

So the newest archive was rejected, and the only "verified" archive was a third
of the catalogue out of date. Both refusal paths were correct given the facts —
the facts were wrong.

## 3. Root cause: the manifest counted the wrong database

`runOffsiteBackupNow` (`src/lib/offsite-backup.ts`) did this:

1. `VACUUM INTO` a consistent copy of the live database
2. gzip it and upload the parts — **minutes** on a 343 MB catalogue
3. **then** count the *live* database to write `manifest.counts`

Between (1) and (3) the site keeps taking writes. Every save, import or sweep in
that window moved the live counts while the archived file stayed at its start
state. The manifest ended up describing a catalogue that was never uploaded.

Proof it was a count-only problem: `manifestProductsMatch: true` (57,636 live
vs 57,636 in the archive) with `manifestCountsMatch: false`. The bytes were
right; the metadata about them was not. Once written, that manifest is
immutable and can never verify — the archive is permanently unusable.

**Fixed:** the manifest is now read from the uploaded copy, so it always
describes the bytes a restore will actually see.

## 4. Second defect: a backup bug made its own fix undeployable

The gate required the **currently running** build to vouch for its newest
archive. The running build had the bug. So the deploy carrying the repair could
never pass a gate that demanded the broken build's approval — a closed loop with
the site stuck on `d1b13596` permanently.

**Fixed:** the gate also accepts evidence the build host can reproduce itself —
download the exact archive the live app names, restore it, and verify integrity,
foreign keys and every manifest count on those bytes. Nothing is copied,
substituted or moved, and the override is deliberately narrow: only a *backup*
verdict can be overridden, and only when the live catalogue is external,
`recovery: ok` and non-empty. A non-external catalogue is refused exactly as
before (proved by a test).

## 5. Third defect: the bad archive would never be replaced

After #352 the deploy could proceed, but the live site would still report
"unverified" — the archive already in storage kept its wrong count, and the boot
verifier re-failed it on every restart while declining to replace it (the
`products` comparison passed, so it looked merely *stale*).

A manifest that disagrees with its own restored bytes is a **corrupt record**,
not a stale snapshot: re-checking it can never succeed. #353 replaces it once,
and remembers the failed manifest so a host that keeps writing bad records
cannot upload on every boot. An archive that is merely empty is still re-checked,
never silently overwritten.

## 5b. The first attempt at #352 was a no-op, and why

Build `01a265c8` failed on `94fa1b9` with `storageProven: false` on an archive
whose integrity, foreign keys and row count were all fine. The override added in
#352 could never fire, because both of its entry conditions required the broken
thing to look healthy:

```js
inspectedCandidates.find(c => c.verified === true)                  // the old build's wrong verdict
... && c.manifestCountsMatch === true                               // the bug itself
```

The branch existed to bypass that verdict and then demanded it. Fixed in #355,
which judges the archive only on integrity, foreign keys, a real live catalogue,
its own `products` claim matching its own bytes, freshness, and the same row
count the live site serves.

The regression test that guards it is a **replay of build `01a265c8`'s exact
numbers**, and it earns its place the hard way: the first version of that test
passed against the *broken* code, because its fixture manifest was internally
consistent. A test that passes on the bug proves nothing — always run the new
test against the code that actually failed.

## 6. What you need to do, in order

1. **hPanel → Deployments → Redeploy.** This build should pass the gate.
2. Check the version endpoint answers with the new SHA:
   `curl -s 'https://alayainsider.com/api/version?cb=1'`
3. **Then take one backup by hand**, because the daily timer will not fire for up
   to 24 hours and until it does the site still reports the old unverified
   archive. Either:
   - Admin → Backup → "take one now" (`POST /api/admin/backup`), or
   - wait for the boot verifier, which now replaces the corrupt record itself.
4. Confirm `/api/version` reports `backup.verification.verified: true`.

Nothing here needs a terminal, and nothing here rewrites git history.

## 7. What was deliberately not changed

- **The gate still fails closed.** It was never wrong to refuse; it was given
  false evidence. The override requires the exact archive, an independent
  restore, and a healthy external live catalogue.
- **No history squash.** See `docs/DEPLOY-CLONE-FIX.md` — the clone now
  completes in ~1m23s, so rewriting `main` is not currently justified.
- **No data was touched.** No archive was overwritten by the deploy, no database
  was copied, moved or substituted. The only writes are a new backup upload,
  which is the backup's own job.
