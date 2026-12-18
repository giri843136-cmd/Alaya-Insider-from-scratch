# Bug tracker — ALAYA INSIDER

**Updated:** 2026-12-17 · Working branch `arena/b1e24f5d-alaya-insider-from-scratch`

| ID | Severity | Issue | Fix / next action | Status |
|---|---|---|---|---|
| ALY-001 | P0 release gate | Cannot verify live catalogue, backup restoration or protected-record preservation without production snapshot | Continue isolated/source work. No production migration/deploy until recovery evidence exists | Blocked by unavailable external access |
| ALY-002 | P0 release gate | Production upload inventory absent | Continue local fixture checks; no live media deletion/rewrite | Blocked by unavailable external access |
| ALY-003 | P1 release gate | Active database backend, environment and production deployment not verifiable | Vercel metadata shows only an initial-commit main deployment; Supabase project discovery returned HTTP 401. Obtain sanitized runtime identity and reauthenticate Supabase | Blocked by unavailable external access |
| ALY-004 | P2 | Admin login promised username support but browser email validation prohibited usernames | Changed input to text with username autofill semantics | Implemented, verification pending |
| ALY-005 | P2 | Admin logout used history API only and could desynchronize route/UI state | Changed to real location navigation to sign-in | Implemented, verification pending |
| ALY-006 | P2 | Admin menu had 25 peer-level entries | Grouped features under eight expandable areas; destinations retained | Implemented, verification pending |
| ALY-007 | P2 | Search effect cleanup referenced mutable ref, risking cancellation of a later request | Captured effect-local request gate and use it consistently | Implemented, verification pending |
| ALY-008 | P3 | Non-canonical `/privacy` alias returns 404; the declared and linked legal destination is `/privacy-policy` | No user-facing broken link found in checked newsletter flow; no alias added absent evidence that it is required | Deliberately deferred |
| ALY-009 | P2 | Contract test server did not start before local production build existed | Built locally; reran contract suite and all 8 tests passed | Completed and verified |
| ALY-010 | P2 | Full test shards revealed committed-identity check rejects a dirty worktree (expected manifest integrity behavior); test should be evaluated against clean committed tree | Preserve integrity gate; verify the committed baseline in clean-tree CI/release. Do not weaken manifest verification to make dirty-tree test green | Deliberately deferred to clean release verification |
| ALY-011 | P0 security risk | Supabase metadata shows `anon` SELECT/INSERT/UPDATE/DELETE grants on all 32 public tables; RLS disabled on 30, and no policies on two RLS-enabled tables. External REST reachability has not been tested | Validate reachability without writes; stage least-privilege/RLS remediation and application tests. Do not blindly alter production grants or RLS | Open — production unchanged |
| ALY-012 | P1 | Supabase Auth site URL is `http://localhost:3000`, redirect allow-list empty | Confirm intended production URL; stage and test auth email/recovery redirects before updating | Open — production unchanged |
| ALY-013 | P1 | Private Supabase backup bucket contains multipart catalogue backup candidates, but object metadata only; no checksum/download/restore validation | Obtain object bytes through authorized path, verify all parts/hash and isolated restore before destructive release operations | Open — backup restorable state unverified |
