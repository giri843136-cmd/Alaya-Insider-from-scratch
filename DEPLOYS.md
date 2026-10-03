# Deploy log

Deploys are push-driven: merging or pushing to `main` deploys automatically on
the Hostinger hPanel Node.js runtime (no deploy script, no pm2, no SSH — env
vars live in hPanel). Rollback = revert-and-push. Record one row per deploy
by hand; commit the row before the next push (the worktree must be clean to
deploy).

| Date (UTC)      | Sha                                      | Checks passed | Rollback |
| 2026-10-03      | bd31898                                  | suite 103/103 · 932 passed + 1 skipped + 1 todo, 0 failed (AM5 green on main first time) · tsc 0 · eslint baseline 23/26 · marker stamped bd31898 · canary x-app-rev bd31898 (poll 1, 2026-10-03T07:56:18Z) | n/a — no rollback; deploy = owner merge of PR #7 |
|-----------------|------------------------------------------|---------------|----------|
