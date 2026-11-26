# Deploy log

Deploys are push-driven: merging or pushing to `main` deploys automatically on
the Hostinger hPanel Node.js runtime (no deploy script, no pm2, no SSH — env
vars live in hPanel). Rollback = revert-and-push. Record one row per deploy
by hand; commit the row before the next push (the worktree must be clean to
deploy).

| Date (UTC)      | Sha                                      | Checks passed | Rollback |
| 2026-10-03      | bd31898                                  | suite 103/103 · 932 passed + 1 skipped + 1 todo, 0 failed (AM5 green on main first time) · tsc 0 · eslint baseline 23/26 · marker stamped bd31898 · canary x-app-rev bd31898 (poll 1, 2026-10-03T07:56:18Z) | n/a — no rollback; deploy = owner merge of PR #7 |
|-----------------|------------------------------------------|---------------|----------|
| 2026-11-26      | a2c38c4 (PR #88)                         | Live autocomplete shipped to the header search. Suite 158/1463 before the audit · tsc 0 · no runtime dependency · live canary: `alayainsider.com/api/search/suggest?q=headphones` returns the new payload (`Category` + own-query row) | n/a — reverting the merge restores the previous header |
| 2026-11-26      | 4a4d968 (PR #89)                         | Audit fixes: comparisons as a suggestion source, DOM behaviour suite, axe-core a11y audit, department subtree attribution, reachable empty state. Suite 161 suites / 1491 passed, 0 failed · tsc 0 · eslint clean on touched files · build marker stamped 4a4d968 · live canary CONFIRMED — /api/search/suggest?index=1 now ends with "comparisons":[] (a key that exists only in this build) | n/a — revert-and-push PR #89 |
