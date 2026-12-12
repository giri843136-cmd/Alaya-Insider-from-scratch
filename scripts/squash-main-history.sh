#!/usr/bin/env bash
#
# squash-main-history.sh — fix the deploy clone timeout, in one reviewed step.
#
# WHY THIS EXISTS. Every hPanel deploy since 2026-12-11 has failed with
#
#     ==> Cloning repository
#     ERROR: Cloning timed out after 14 minutes        (retried 3x, 26m36s)
#
# The build is not the problem and neither is the current code: a full clone
# takes 12 seconds from a normal connection. The problem is that the repository
# is 488 MB, and 462 MB of that is HISTORY — thousands of past versions of
# category art. Git keeps every blob ever committed, so shrinking the files
# (233 MB -> 66 MB, PR #345) removed none of the copies already in the pack.
#
# WHAT THIS DOES. Replaces main with ONE commit that carries the exact tree of
# whatever main is RIGHT NOW: same files, same blob SHAs, no parent. Nothing
# about the site changes. A clone drops to ~80 MB.
#
# NO PINNED SHAS. An earlier version hard-coded the expected commit, which went
# stale every time a PR merged and forced a pointless re-pin round trip. The
# squash commit is reproducible — `git commit-tree <tree>` — so it is built here
# from the tree that is on the remote at run time. There is nothing to go stale.
#
# WHAT IT COSTS. Old commit SHAs on main stop resolving on GitHub. The complete
# old history is written to a verified bundle first:
#
#     data/backups/alaya-main-history-<sha8>.bundle
#
# USAGE
#     bash scripts/squash-main-history.sh                  # dry run, prints checks
#     bash scripts/squash-main-history.sh --apply          # rewrite main
#     bash scripts/squash-main-history.sh --apply --yes    # non-interactive
#
# BEFORE RUNNING: see docs/DEPLOY-CLONE-FIX.md.

set -euo pipefail

APPLY=0
ASSUME_YES=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --yes) ASSUME_YES=1 ;;
    *) echo "unknown argument: $arg"; exit 2 ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

echo "== 1. fetch current remote state =="
git fetch origin --prune --tags
OLD_MAIN="$(git rev-parse origin/main)"
OLD_TREE="$(git rev-parse 'origin/main^{tree}')"
echo "   origin/main = $OLD_MAIN"
echo "   its tree    = $OLD_TREE"

echo
echo "== 2. build the squash commit from that tree (reproducible, no pin) =="
NEW_COMMIT="$(
  GIT_AUTHOR_NAME="giri843136-cmd" \
  GIT_AUTHOR_EMAIL="276510171+giri843136-cmd@users.noreply.github.com" \
  GIT_COMMITTER_NAME="arena agent" \
  GIT_COMMITTER_EMAIL="agent@arena.ai" \
  git commit-tree "$OLD_TREE" -m "Squash history: one commit carrying the exact current tree

Every deploy since 2026-12-11 failed with 'Cloning timed out after 14 minutes'.
The cause is history size, not the build: thousands of past versions of category
art kept 462 MB reachable, so a clone transferred 488 MB. Git keeps every blob
ever committed, so no file-level change could remove them.

This commit carries the tree of $OLD_MAIN unchanged — same files, same blob
SHAs — with no parent. The old history is preserved in
data/backups/alaya-main-history-${OLD_MAIN:0:8}.bundle"
)"
echo "   squash commit = $NEW_COMMIT"

NEW_TREE="$(git rev-parse "$NEW_COMMIT^{tree}")"
if [[ "$OLD_TREE" != "$NEW_TREE" ]]; then
  echo "STOP: trees differ — this would change the site itself, not just history."
  exit 1
fi
echo "   tree identical — the deployed files are unchanged, byte for byte."

echo
echo "== 3. file count sanity =="
FILES_OLD="$(git ls-tree -r --name-only origin/main | wc -l | tr -d ' ')"
FILES_NEW="$(git ls-tree -r --name-only "$NEW_COMMIT" | wc -l | tr -d ' ')"
echo "   old: $FILES_OLD files    new: $FILES_NEW files"
if [[ "$FILES_OLD" != "$FILES_NEW" ]]; then
  echo "STOP: file counts disagree."
  exit 1
fi

echo
echo "== 4. preserve the old history (verified) =="
mkdir -p data/backups
BUNDLE="data/backups/alaya-main-history-${OLD_MAIN:0:8}.bundle"
if [[ -f "$BUNDLE" ]] && git bundle verify "$BUNDLE" >/dev/null 2>&1; then
  echo "   $BUNDLE (already present, verifies)"
else
  echo "   writing $BUNDLE …"
  git bundle create "$BUNDLE" --all >/dev/null
  git bundle verify "$BUNDLE" >/dev/null 2>&1 || { echo "STOP: bundle does not verify."; exit 1; }
  echo "   created and verified."
fi
echo "   restore with: git clone $BUNDLE /tmp/old-history"

echo
echo "== 5. projected clone size for main alone =="
echo "   current tree: $(git ls-tree -r -l "$NEW_COMMIT" | awk '{t+=$4} END {printf "%.0f MB", t/1048576}')"
echo "   (today's clone transfers 488 MB because of history)"

if [[ "$APPLY" -ne 1 ]]; then
  echo
  echo "DRY RUN — nothing was pushed."
  echo "To apply:  bash scripts/squash-main-history.sh --apply"
  exit 0
fi

echo
echo "== 6. THIS REWRITES main =="
echo "   Old SHAs on main will stop resolving. The bundle above is the undo."
if [[ "$ASSUME_YES" -ne 1 ]]; then
  printf "   Type 'squash' to continue: "
  read -r CONFIRM
  [[ "$CONFIRM" == "squash" ]] || { echo "aborted."; exit 1; }
fi

echo
echo "== 7. pushing =="
git push --force origin "$NEW_COMMIT:refs/heads/main"

echo
echo "== 8. verifying the remote took it =="
AFTER="$(git ls-remote origin refs/heads/main | cut -f1)"
echo "   origin/main = $AFTER"
if [[ "$AFTER" != "$NEW_COMMIT" ]]; then
  echo "STOP: remote did not take the push (branch protection?)."
  echo "      main is still $OLD_MAIN; nothing was lost."
  exit 1
fi
echo "   OK."
echo
echo "NEXT: hPanel → Deployments → Redeploy. Then confirm:"
echo "      curl -s 'https://alayainsider.com/api/version?cb=1' | head -c 200"
