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
# is 488 MB, and 462 MB of that is HISTORY — 3,998 past versions of category
# art. Git keeps every blob ever committed; shrinking the files (233 MB -> 66 MB,
# PR #345) removed none of the old copies.
#
# WHAT THIS DOES. Replaces main with ONE commit that carries the exact tree of
# the current main: same 2,188 files, same blob SHAs, no parent. Nothing about
# the site changes. The clone drops to ~80 MB.
#
# WHAT IT COSTS. Old commit SHAs on main stop resolving on GitHub. The complete
# old history is in a bundle you can restore from at any time:
#
#     data/backups/alaya-main-history-f2fae1f6.bundle   (493 MB, verified)
#
# USAGE
#     bash scripts/squash-main-history.sh                 # dry run, prints checks
#     bash scripts/squash-main-history.sh --apply         # actually rewrite main
#
# BEFORE RUNNING, collect the invariants that only exist on the live database
# (see docs/DEPLOY-CLONE-FIX.md): recent activity_logs, the latest backup
# manifest, and the current /api/version payload. They are written outside the
# repo, so this rewrite does not touch them — this is a reminder, not a blocker.

set -euo pipefail

APPLY=0
[[ "${1:-}" == "--apply" ]] && APPLY=1

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

NEW_COMMIT="6097a57a8f3e62815bc6683ddd20c3afdf879d21"
OLD_MAIN="f2fae1f6e53758431e9a1ed3047142e81826bf8a"

echo "== 1. fetch current remote state =="
git fetch origin --prune
CURRENT="$(git rev-parse origin/main)"
echo "   origin/main = $CURRENT"

if [[ "$CURRENT" != "$OLD_MAIN" ]]; then
  echo
  echo "STOP: origin/main has moved since this script was written."
  echo "      expected $OLD_MAIN"
  echo "      found    $CURRENT"
  echo
  echo "Re-run the prep (see docs/DEPLOY-CLONE-FIX.md) to build a new squash"
  echo "commit for the new tree, then update NEW_COMMIT at the top of this file."
  exit 1
fi

echo
echo "== 2. the squash commit exists locally and carries the SAME tree =="
if ! git cat-file -e "$NEW_COMMIT^{commit}" 2>/dev/null; then
  echo "   building it from origin/main's tree (reproducible)…"
  NEW_COMMIT="$(
    GIT_AUTHOR_NAME="giri843136-cmd" \
    GIT_AUTHOR_EMAIL="276510171+giri843136-cmd@users.noreply.github.com" \
    GIT_COMMITTER_NAME="arena agent" \
    GIT_COMMITTER_EMAIL="agent@arena.ai" \
    git commit-tree 'origin/main^{tree}' -m "Squash history: one commit carrying the exact current tree

Every deploy since 2026-12-11 failed with 'Cloning timed out after 14 minutes'.
The cause is history size, not the build: thousands of past versions of category
art kept 462 MB reachable, so a clone transferred 488 MB.

This commit carries the tree of ${OLD_MAIN} unchanged —
same files, same blob SHAs — with no parent."
  )"
fi

TREE_OLD="$(git rev-parse "origin/main^{tree}")"
TREE_NEW="$(git rev-parse "$NEW_COMMIT^{tree}")"
echo "   old tree: $TREE_OLD"
echo "   new tree: $TREE_NEW"

if [[ "$TREE_OLD" != "$TREE_NEW" ]]; then
  echo "STOP: trees differ — this would change the site itself, not just history."
  exit 1
fi
echo "   IDENTICAL — the deployed files are unchanged, byte for byte."

echo
echo "== 3. the old history is recoverable =="
BUNDLE="data/backups/alaya-main-history-${OLD_MAIN:0:8}.bundle"
if [[ -f "$BUNDLE" ]]; then
  echo "   $BUNDLE"
  git bundle verify "$BUNDLE" >/dev/null 2>&1 && echo "   bundle verifies." || { echo "   WARNING: bundle does not verify."; }
else
  echo "   no bundle found at $BUNDLE"
  echo "   creating one now…"
  mkdir -p data/backups
  git bundle create "$BUNDLE" --all
  echo "   created $BUNDLE"
fi

echo
echo "== 4. file count sanity =="
echo "   files in new tree: $(git ls-tree -r --name-only "$NEW_COMMIT" | wc -l | tr -d ' ')"
echo "   files in old tree: $(git ls-tree -r --name-only origin/main | wc -l | tr -d ' ')"

if [[ "$APPLY" -ne 1 ]]; then
  echo
  echo "DRY RUN — nothing was pushed."
  echo
  echo "To apply:  bash scripts/squash-main-history.sh --apply"
  exit 0
fi

echo
echo "== 5. pushing the squash to main (force, no lease: main is being replaced) =="
git push --force origin "$NEW_COMMIT:refs/heads/main"

echo
echo "== 6. verifying the remote now points at the squash =="
AFTER="$(git ls-remote origin refs/heads/main | cut -f1)"
echo "   origin/main = $AFTER"
if [[ "$AFTER" != "$NEW_COMMIT" ]]; then
  echo "STOP: remote did not take the push (branch protection?). Nothing is lost:"
  echo "      main is still $OLD_MAIN, and the bundle restores anything."
  exit 1
fi
echo "   OK."
echo
echo "NEXT: in hPanel → Deployments → Redeploy. The clone should now take seconds"
echo "      instead of timing out. Then confirm with:"
echo "      curl -s 'https://alayainsider.com/api/version?cb=1' | head -c 200"
