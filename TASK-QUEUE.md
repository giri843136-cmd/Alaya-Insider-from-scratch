# Task Queue

One task per session. Mark `[x]` when committed.

## State block (update after every task)

WORKFLOW RULE (2026-09-18, user-mandated): **NO `git push origin main`.**
Production auto-deploys from main on push, so merging to main = deploying.
Every task commits to branch `wip/<task>` only, pushes THAT branch, and
STOPS. Only the user authorises merges to main, after review.

```
TASK-QUEUE STATE (updated 2026-09-18)

DONE:
[x] TASK 1 — public API allow-list                 (commit 7c7c63d)
[x] TASK 2 — server-side auth on /admin/* + login lockout
        (commits 0383d1f, d578eb3, 535afa2, 2d09b34, 61f3795)
[x] TASK 3 — Product JSON-LD: drop offers/aggregateRating   (commit 15cc72d)
[x] TASK 4 — quarantine fabricated price/rating fields (+ scripts/NULL-commercial-fields.ts)
        (commit ecd2e0d)
[x] TASK 5 — price-claim wording + OneLink sentence removal  (commit 7e92b55)
[x] FIX D/E/F/G/H/I — TASK 2 follow-ups (2026-09-17/18): client-owned CTA
        beacon on compare pages (211c6c0), untrustable-IP lockout carve-out +
        debug peer-IP route (2d09b34), standalone-serving detection + dev
        sentinel gate (61f3795), hard-fail prod AUTH_SECRET + lockout
        recovery docs (d578eb3), client-IP trust + AUTH_SECRET serving guard
        (535afa2).

NOT STARTED (work in this order):
[ ] TASK 6  — link liveness
[ ] TASK 11 — cache-control   (RUN EARLY: TASK 2's middleware stamps no-store
        on every public page)
[ ] TASK 7  — canonical + meta
[ ] TASK 8  — og + og:image
[ ] TASK 9  — image provenance CSV + alt
[ ] TASK 10 — breadcrumb + sitemap
[ ] TASK 12 — internal links
[ ] TASK 13 — thin-content guard
[ ] TASK 14 — product template v2
[ ] TASK 15 — remove "Honest Review"/testing overclaims
[ ] TASK 16 — journal depth + affiliate links
[ ] TASK 17 — slug year fix
[ ] TASK 17b — repo-file exposure check (UPDATED WAVE 0, 2026-09-19):
        scripts/price-workflow.md REMOVED FROM HEAD (WAVE 0.2) — it carried
        the infrastructure host address, SSH port and username at a public
        raw URL; a full-tree token sweep proved it was the ONLY tracked file
        carrying that address and that no private key material or key file
        was ever tracked. HISTORY still holds it (repo public since
        68a016b, 2026-08-24) — the chosen remedy is ROTATION of that host's
        credentials by the owner, not history rewriting; the host belongs to
        the cancelled VPS path (TASK 28). ASK_ME: rotate or formally
        decommission those credentials.
        (was: purge scripts/price-workflow.md from history; rotate
        credentials for that host)
[x] TASK 18 — click tracking via sendBeacon on the existing /api/clicks (DONE-VERIFIED 2026-09-24: units bf2fc2c + b0e6782, canary-proven; see TASK 18 row below)
[ ] TASK 19 — static + ISR
[ ] TASK 20 — performance
[ ] TASK 21 — 50k headroom test
[ ] TASK 22 — harden the EXISTING src/lib/creators-api.ts (do not rebuild;
        keep PRICE_ENRICHMENT_ENABLED off)
[ ] TASK 23 — GSC/Bing runbook
[ ] TASK 24 — revenue report
[ ] TASK 25 — deploy docs
[ ] TASK 11 — cache-control (REVERTED 2026-09-19 per the owner's rule 2:
        production verification failed, fix-forward exhausted, so main must
        match what prod serves. Commit 0bd766d preserved on wip/task-11-cache
        (pushed). Final evidence — even after the owner's hPanel unblock AND
        a fresh trigger push, prod kept serving the OLD header combo, while
        a LOCAL boot of the same tree emitted the new one. TIMELINE: ba0d25c
        deployed in ~2 min; every commit from 720603f onward produced ZERO
        runtime change. SMOKING GUN for an edge-side header rewrite: mixed
        casing in one response — Node emits what Next sets ('Cache-Control',
        capital), but / comes back with lowercase 'cache-control:' +
        'surrogate-control:' while 'Pragma:'/'Expires:' arrive CAPITALIZED
        (a second, non-Node header source) — consistent with hcdn/LiteSpeed
        rewriting Cache-Control to no-store for dynamic responses REGARDLESS
        of origin. The original implementation record (audit + policy + 9
        tests) is preserved in the 0bd766d commit message and the wip
        branch. MIDDLEWARE AUDIT AS OF THE REVERT (serving state):
        /admin/* authed+redirect no-store (41-51), /admin/login no-store
        (55-58), /api/admin/* no-store (62-71) — all kept verbatim; the
        DEFAULT branch (87-93) stamped 'no-store, no-cache,
        must-revalidate, proxy-revalidate' + Pragma: no-cache + Expires: 0
        + Surrogate-Control: no-store on EVERYTHING
        public — HTML, images, robots.txt, sitemap — forcing hcdn to re-fetch
        origin for every request (the cache mistake). RE-LANDING PATH (after
        the ASK_ME answers): if the edge is the rewriter, Cache-Control must
        be set in a place the edge honours (next.config headers(), or the
        hPanel/LiteSpeed cache toggle enabled) — NOT the middleware, which
        the edge demonstrably overrides; if the stall was the only issue,
        re-land 0bd766d as-is and re-run the double-curl.
        AUDIT BEFORE (src/middleware.ts): /admin/* authed+redirect no-store
        (41-51), /admin/login no-store (55-58), /api/admin/* no-store
        (62-71) — all kept verbatim; the DEFAULT branch (87-93) stamped
        'no-store, no-cache, must-revalidate, proxy-revalidate' + Pragma:
        no-cache + Expires: 0 + Surrogate-Control: no-store on EVERYTHING
        public — HTML, images, robots.txt, sitemap — forcing hcdn to re-fetch
        origin for every request (the cache mistake). NEW POLICY: /api/*
        (non-admin) stays no-store; any cookie-bearing request to a public
        path stays no-store (defence in depth); anonymous public images get
        'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800'
        + matching Surrogate-Control; anonymous public HTML/robots/sitemap
        get 'public, max-age=0, must-revalidate, s-maxage=300,
        stale-while-revalidate=86400'. NO Vary on cookies (must-not-vary-on-
        cookie: the cached object IS the anonymous render); no Set-Cookie is
        added.        Tests: middleware.cache-policy.test.ts (9). next.config.mjs
        /admin/:path* no-store unchanged. HCDN CAVEAT (unverifiable from the
        repo): whether hcdn honours s-maxage/Surrogate-Control is host-side;
        the prod double-curl proof below shows what the edge actually does.
        VERIFICATION INCIDENT (open): prod kept serving the OLD middleware
        headers 30+ min after 0bd766d. Local boot of the same build PROVES
        the new code correct (GET / -> public, max-age=0, must-revalidate,
        s-maxage=300, stale-while-revalidate=86400; /api/* no-store; /admin
        302 no-store). Served chunks match the LATEST build on disk while the
        running process behaves pre-ba0d25c => the hPanel runtime has not
        restarted since ba0d25c. The stall began EXACTLY at 720603f (the
        approved deletion commit) — PLAUSIBLE CAUSE: the hPanel git
        integration's deploy action itself invokes one of the deleted
        scripts (e.g. scripts/deploy.sh) — a host-side config invisible in
        the repo. ASK_ME (owner, hPanel): check the deploy log / git
        integration action; if it references a deleted script, repoint it to
        the plain Node flow (npm install && npm run build && restart) per
        the platform truth. No revert is useful while the pipeline is
        stalled (a revert would not deploy either); prod is nonetheless
        serving ba0d25c, a fully verified state. UNBLOCK ATTEMPT
        (2026-09-19): owner intervened in hPanel (hook repoint or restart);
        prod still served old headers afterwards, consistent with no build
        having run since the stall began — a fresh push is the trigger for
        the repointed pipeline. This commit IS that trigger (docs-only).
        RE-LAND (2026-09-19, owner-mandated): pushes DO deploy — proven by
        handler-level evidence (POST /api/cron/snapshot 401 is emitted by
        the route's own code, dating ba0d25c live; the 3e24ddf revert
        header behaviour is observable in production). The stall theory was
        a misread of edge-rewritten cache headers and is WITHDRAWN. THE
        MISSING FACT the first attempt lacked: a ROLLOUT-WINDOW CHECK, now
        built in (src/lib/rollout-window.ts + scripts/verify-rollout.mjs,
        6 tests): after pushing, poll the build marker (GET /api/admin/build,
        added this day in b67b1eb/75c58a9) until marker.sha matches the
        pushed sha OR 10 minutes elapse; ONLY a marker-confirmed deploy
        proceeds to cache verification. If headers still show no-store
        after a marker-confirmed deploy, then and only then is the edge
        implicated.
        HEADER-SOURCE RULING (2026-09-19, owner-directed single-source
        migration, commit after c65ac16): next.config.mjs headers() carried
        a no-store family on /admin/:path* — a SECOND cache-header source
        layered under the middleware, and the config's Pragma/Expires were
        TITLE-CASE while middleware-set values arrive lowercase — which
        explains the mixed casing seen in production. The /admin/:path*
        cache block is REMOVED; headers() now carries security headers only;
        middleware is the SINGLE source of truth for cache headers.
        Origin-boot evidence (same day, port 3111, exact prod tree): origin
        emits the NEW policy verbatim on anonymous /, so the app-side code
        is correct; the live host still returns the no-store combo with the
        old lowercase/title-case mix, and hcdn has never shown a HIT on
        dynamic or static paths (P5a/P5b MISS twice). Whether the residual
        host behaviour is edge rewrite or a still-stale runtime is now
        SEPARABLE: after this commit deploys, the /admin 302 loses Expires/
        Surrogate-Control at origin — if the LIVE /admin 302 STILL carries
        them, the host is not running this build (stale runtime); if they
        disappear but anonymous / stays no-store, the edge is the rewriter.
[ ] TASK 26 — drop `id` from public /api/categories (NOTE 2026-09-19:
        the /api/comparisons allow-list fix ships first — same leak class,
        id/status/product_ids were still exposed there; TASK 26 owns the
        ?flat=true category surface next)
[ ] POLICY PAGES — owner decision (enumerated 2026-09-19, chrome-links
        guard test): /terms-of-service, /returns-policy,
        /shipping-information are linked from NOWHERE (Header nav and
        Footer columns verified in code AND in live HTML; the legal chrome
        links /terms, /privacy-policy, /cookie-policy,
        /affiliate-disclosure — all 200 live). The three slugs 404 by
        absence. Owner to supply copy (then add pages + links) or formally
        retire the paths; no copy was invented by the agent. /compare index
        WAS built this day from published comparison rows, and the
        chrome-links guard now fails the suite if any chrome link points at
        a missing route.
[ ] TASK 27 — affiliate disclosure CONTRAST fix (implemented on
        wip/task-27-disclosure, awaiting merge). Accurate statement: the
        pre-merge VIOLATION was contrast — the footer rendered the sentence
        at text-white/25 (~1.4:1, effectively invisible). Amazon requires
        the sentence to be present and legible, NOT per-CTA placement, so
        the footer alone satisfied placement; per-template adjacency
        (disclosure immediately adjacent to the first CTA on product and
        compare pages) is OUR OWN stricter standard, also implemented there
        (>=14px, >=4.5:1, render-tested). TASK 16 will bring journal
        in-content affiliate links under the adjacency rule.
        CARRIER-SCAN LIMIT (recorded verbatim 2026-09-18): ProductCTA.tsx is
        a legitimate affiliate anchor whose disclosure is rendered one level
        up by DestinationSelector, so file-level registration covers NEW
        carriers only and cannot detect a refactor that moves the sentence
        away from an existing one. The served-bytes assertion on the product
        page is the real protection; the scan is a tripwire.
[x] TASK 28 — CANCELLED: built for a VPS that does not exist. Confirmed
        platform is Hostinger hPanel "Node.js app" (no pm2, no root, no SSH,
        no npm on the box; env vars live in hPanel, not .env). Commit
        b1f69af and both scripts stay as a dead record — NOT the deploy path.
[x] TASK 28b — CANCELLED with it: releases/<sha>/ + `current` symlink +
        pm2 are meaningless on hPanel. PLAN-28b.md stays as the RECORD;
        retain its DB-backup (VACUUM INTO + integrity_check, FATAL on
        failure) and boot-verification ideas; drop releases//current/pm2
        entirely.
[x] WAVE 0 FILE DELETION (executed 2026-09-19, user-approved; one commit,
        live-verified per RULE 11): REMOVED FROM HEAD — scripts/deploy-hostinger.sh,
        scripts/rollback-hostinger.sh, scripts/setup-nginx.sh, scripts/deploy.sh,
        scripts/security-setup.sh, scripts/NULL-commercial-fields.ts (the VPS
        that never existed; the last one wrote NULLs into product data). Every
        reference repaired: DEPLOYS.md header, RUNBOOK.md (deploy/rollback
        section → push-deploy truth; XFF switch section → hPanel-side edge;
        NULLing runbook → schema/code quarantine note; DEPLOYS.md column doc),
        README.md deploy section → push-deploy truth, DEPLOYMENT.md (truth
        banner + Update Code → push/revert), PLAN-28b.md record (de-pathed),
        src/lib/rate-limit.ts:50 comment → real chain (hcdn → Node, no nginx).
        KEPT per owner instruction: .env.example, ecosystem.config.cjs (pm2
        doc text remains for the TASK 25 rewrite; RUNBOOK/DEPLOYMENT now carry
        a PLATFORM TRUTH banner stating: hPanel Node runtime, push to main IS
        the deploy, revert-and-push IS the rollback, env vars in hPanel, no
        nginx layer we control). GUARD: dead-vps-artifacts.guard.test.ts fails
        the build if any of the six paths is re-tracked or referenced as
        tooling anywhere outside this ledger. History note: git history still
        holds all six files (and price-workflow.md from 0.2) — rotation, not
        rewriting, remains the chosen remedy.
[x] scripts/deploy.sh + scripts/security-setup.sh — NON-FUNCTIONAL AND
        NOT-DEPLOY-PATH (verified 2026-09-18): both sed-WRITE .env
        (deploy.sh lines 81–91 incl. AUTH_SECRET rewrite;
        security-setup.sh lines 9–11). On hPanel, .env is not the env
        mechanism — never run either script.
[x] TASK 28d — CANCELLED (2026-09-18): unnecessary and unsafe on this
        platform. VERIFIED FACTS: production auto-deploys from main via
        hPanel — a merge to main was LIVE on the next curl (new
        POST /api/auth/change-password returned 401 JSON where it 404'd
        before the merge; 12 unauthenticated POSTs returned 401 while the
        shared login limiter allowed TEN requests per its 60 s window and
        returned the first 429 on the ELEVENTH (10/60 s per code)); /admin still
        302s to /admin/login; /api/products?limit=1 still returns exactly
        the 12 allow-listed fields with status absent. main is the ONLY
        deploy trigger. A manual .next/node_modules upload would rewrite
        every file around the live SQLite DB and risks clobbering data/ —
        never do it.
[ ] TASK 31 — DB durability (PROPOSED — do not implement blind): on this
        hosting the SQLite file is the only copy of the catalogue and every
        deploy rewrites the files around it. Plan a scheduled snapshot of
        data/alaya.db via better-sqlite3 VACUUM INTO into a NON-public
        path, retaining N copies, with PLAN-28b's -wal/-shm handling
        (copy alongside if present; integrity_check the backup; any
        failure is FATAL/loud). NEVER snapshot into public/. PREREQUISITE
        (before any snapshot logic is written): harden /api/uploads/[filename]
        with realpath containment (realpathSync the uploads dir and the
        candidate; 404 unless the resolved path starts with the resolved
        uploads dir + path.sep), killing the sibling-prefix flaw and the
        symlink-following read. [DONE 2026-09-18 on
        wip/task-31-snapshot-hardening: route.ts realpathSync containment +
        uploads-route.containment.test.ts — fs-spy symlink-equivalent proof
        (404, EMPTY body, zero bytes read) + e2e on-disk symlink suite that
        runs on symlink-capable hosts; this Windows sandbox cannot create
        symlinks (EPERM), so the e2e layer is a NAMED GAP there, reported
        loudly by the suite, never silent. NOTE: commit d20843b accidentally
        dropped this prerequisite block; restored here.] HARD RULES
        (agreed 2026-09-18, before any implementation):
        - Snapshots may ONLY be written to a configurable SNAPSHOT_DIR;
          default = REFUSE TO RUN. If the resolved absolute path starts
          with <appRoot>/public OR lies inside the app root AT ALL, ABORT
          with a non-zero exit and NO file written. Never "just use
          ./backups inside the project".
        - Tests: assert the computed snapshot path is NOT under public/
          (implementation-time, needs the path resolver to exist), and a
          snapshot file existing in public/ fails the suite — that second
          assertion is ALREADY WIRED in public-dir.guard.test.ts
          (public/ must contain no *.db/*.sqlite* files).
        - Snapshot filenames contain NO secret material and NO PII.
        - Retention deletes oldest-first and MUST NEVER delete the file
          currently being written.
        UNKNOWN without hPanel: the real app-root path; whether any path
        OUTSIDE the app dir is writable; whether hPanel cron can run an
        internal script or only trigger an HTTP endpoint (if HTTP-only: a
        /api/cron/snapshot route guarded by CRON_SECRET writing to
        SNAPSHOT_DIR).
        STATUS UPDATE (2026-09-19, WAVE 1, commit follows): 31b IMPLEMENTED
        as HTTP-only tooling — scripts/snapshot-db.mjs CLI was deliberately
        DISCARDED during development (importing a process.exit-calling CLI
        into the Next server is a footgun, and hPanel cron runs URLs, not
        shells). Shipped instead: src/lib/snapshot-policy.ts
        (checkSnapshotDir — UNSET/INSIDE_PUBLIC/INSIDE_APP_ROOT refusals,
        public/ checked FIRST so the doubly-forbidden case gets its own
        code), src/lib/snapshot.ts (runSnapshot: VACUUM INTO to a
        timestamp-only filename alaya-YYYYMMDDTHHMMSSZ.db, integrity_check
        on the COPY with any failure FATAL and the failed file REMOVED,
        retention oldest-first that never deletes the in-flight file),
        GET+POST /api/admin/snapshots (session-gated status listing size+
        mtime; env variable NAMES only, never values; POST = manual
        trigger) and /api/cron/snapshot (x-cron-secret/x-api-key HEADER-ONLY
        — no ?secret=, per the TASK 32 log-safe rule; GET aliases POST for
        cron UIs). Tests: snapshot.test.ts (9: policy refusals, happy path,
        integrity-fatal removal, retention) + snapshot.endpoints.test.ts
        (10: both gates, 409 UNSET semantics, alias, query-string
        rejection). READ-TIME GUARD (2026-09-19, owner-approved follow-up):
        GET /api/admin/snapshots now routes the listing through the SAME
        checkSnapshotDir policy via listSnapshots() — every entry carries an
        explicit `exposed` flag (true when it resolves under public/ or the
        app root) plus a top-level exposed/exposedCount summary, so a backup
        that somehow lands in a web-served path is LOUD in the admin response,
        never merely unlisted by the write-time policy. Found and fixed by
        the guard's own tests: the naive implementation suppressed the
        listing when the dir failed policy — exactly the case where a backup
        sits inside public/; forbidden-but-existing dirs are now still listed
        with every entry forced exposed:true (UNSET/absent dirs still list
        nothing). ASK_ME still stands: SNAPSHOT_DIR must be set in hPanel
        to a writable path OUTSIDE the app dir (and outside public/) —
        until then every snapshot surface answers 409 UNSET / disabled by
        design; nothing is guessed.
[ ] TASK 32 — hourly price-refresh wiring (BLOCKED on user): needs env
        var NAMES CREATORS_* (client id/secret) + CRON_SECRET set in
        hPanel — values are the user's to paste, never the agent's to
        print or read. Stays inert until the Creators API is configured in
        Admin -> Amazon API. CONFIRMED (2026-09-18):
        /api/cron/amazon-prices accepts header `x-cron-secret` (alias
        `x-api-key`, or ?secret=) — the SAME header name the admin page
        documents (src/app/admin/amazon/page.tsx:532-536); accepts POST
        and GET. Sub-item (security): query-string secrets land in access
        logs — prefer HEADER-ONLY auth for cron calls; the user verified a
        bogus secret -> 401. If GET stays supported, document that the URL
        with ?secret= must NEVER be pasted into a public place (the admin
        page renders a Copy-able block for this endpoint). Doc fix needed
        when wiring: the admin page still says CRON_SECRET "lives in
        .env" — on hPanel it is an env var.

QUEUE ORDER AFTER 31/32: resume TASK 27 (disclosure placement + contrast —
        1x per page today, footer-only at text-white/25), then TASK 11
        (cache-control — TASK 2's middleware no-ops every public page;
        critical now that hcdn sits in front), then the original order.

[x] TASK 30 — admin self-service password change (DONE; merged to main
        4bb7620 with the merge-review fixes below, LIVE in production):
        POST
        /api/auth/change-password (session-gated) + src/lib/change-password.ts
        + Settings "Change Password" card + tests. Current password
        required, bcrypt cost 10, new password >= 12 chars, never logged or
        returned; test proves a wrong current password cannot change the
        hash. Merge-review fixes (same branch): (1) the endpoint shares the
        EXACT login buckets — in-memory rateLimit(login:<ip>, 10/min) AND the
        durable sqlite lockout (isLockedOut/recordFailure/recordSuccess,
        UNTRUSTABLE_BUCKET carve-out), checked BEFORE bcrypt; wrong
        current-password guesses lock the account at 5 failures (route test
        proves 429 without reaching bcrypt). (2) SIGN OUT EVERYWHERE: success
        clears the auth_token cookie AND getAuthUser rejects tokens whose iat
        predates users.updated_at — written ONLY by the password-change flow
        (grep-verified), fail-open on unparseable timestamps, no schema
        change; ≤1 s token-grace from second-precision timestamps.
        URGENT because
        raw.githubusercontent.com/giri843136-cmd/Alaya-Insider-from-scratch/eb09a2e^/public/auth-test.html
        still serves the credential literals (the repo is PUBLIC) — the fix
        is ROTATION, not deletion: deletion cannot remove old blobs from a
        public repo. NEVER print those values.
```

## Notes

- WAVE 0 (2026-09-19, autonomous run; commits 5fc7d1b merge + 874e2a3):
  0.1 DONE — main adopted wip/task-31-snapshot-hardening (realpath
  containment, 31a prerequisite) via no-ff merge 5fc7d1b; wip/queue-ops was
  a STALE pre-merge snapshot (its only unique commit's text already on main
  verbatim; its tree would have reverted main 2,140 lines) so it was NOT
  merged, deliberately; wip/task-31-snapshot-hardening,
  wip/task-27-disclosure (already merged via PR #2) and wip/queue-ops
  deleted on the remote, plus wip/task-30-password (fully merged at
  4bb7620). Prod verify: traversal probes 400/404, nonexistent file 404
  with EMPTY body. 0.2 DONE — scripts/price-workflow.md removed from HEAD
  (874e2a3); token sweep proved it was the ONLY tracked file carrying the
  leaked infra address; no private keys/key files tracked; raw URL now 404;
  HISTORY still holds it — remedy is owner-side ROTATION (ASK_ME). 0.3
  DONE — public/ already clean (testers removed in eb09a2e); public-dir
  guard extended with a content-based check: no static page may contain a
  password input, whatever its filename. 0.4 PENDING (honest): the prod
  DB is unreachable from this sandbox (no SSH/host access) and BOTH
  mutation paths need the current password — bootstrap endpoints would
  recreate the hole class; owner steps handed over below (ASK_ME). 0.5
  DONE — deploy mechanism confirmed: NO GitHub workflows, NO postbuild
  scripts, NOTHING in-repo pulls from main; hPanel's git integration is
  the sole deploy trigger. 0.4 owner steps (admin UI): sign in →
  /admin/settings → Change Password → require current password → new
  >=20-char password from a password manager → the 4bb7620 rule kills
  every existing session on save.

- WAVE 0.5 (2026-09-19, user-directed interrupt; DONE, commits 3b7d14e +
  a77322d): admin product add/edit was BROKEN in production —
  ProductEditor.tsx POSTs/PUTs/GET-deletes on /api/admin/products[/id], but
  only the list GET ever existed (bare 405/404). Root cause: TASK 1 moved
  admin reads to /api/admin/* and never created the write handlers. FIXED:
  (1) public /api/products write path DELETED — every mutating method on
  /api/products and /api/products/[id] answers a uniform 401, session or no
  session (public-write-path.closed.test.ts; the old public POST was
  session-gated and reached its handler before 401). (2) The admin write
  handlers now EXIST (route.ts POST + [id]/route.ts GET/PUT/DELETE) with
  per-field human-readable validation (400 field_errors), server-side
  publish blockers (422, texts = editor modal), FK reference checks
  ("choose from the list"), and NULL-safe commercial fields — absent stores
  NULL, explicit 0 stays 0, explicit null clears; public projection keeps
  them stripped (admin-product-flow.test.ts, 16 steps, green). Admin list
  Archive buttons repointed to the admin route. Authenticated production
  verify (user session, create→read→delete probe) PENDING on the user.
  Step-10 sweep RESULT (report-only): contact GET leaks ALL submissions
  unauthenticated; settings GET + newsletter POST ungated; articles/hero
  ?admin=true serve drafts unauthenticated; comparisons/collections public
  GETs include drafts; categories ?flat=true leaks id/slug/parent_id/
  sort_order; users POST lacks a role gate (super_admin only by
  convention); brands/[id] + categories/[id] GET full rows unauthenticated.
- WAVE 0.5b (2026-09-19, user probes + repo verify; same session): nine
  admin-read GET endpoints were ungated. FIXED (all in-handler, fail CLOSED,
  before any row lookup so no 404-vs-200 existence oracle): /api/settings GET
  (full site_settings incl. contact_email — USER-PROVEN leak), /api/contact
  GET (every submission incl. emails), /api/articles?admin=true (drafts +
  status filter — USER-PROVEN), /api/hero-slides?admin=true (drafts —
  USER-PROVEN), /api/articles/[id|slug] (COMPLETE row incl. drafts),
  /api/categories/[id|slug] (full row + children tree). /api/brands/[id|slug]
  keeps a PUBLIC allow-listed shape (name/slug/logo/description) because the
  public list serves brands; full row needs a session (FULL-ROW leak proven
  live via a real slug: internal UUID, website_url, is_featured). SWEEP
  CORRECTIONS recorded honestly: (1) users POST ALREADY required
  permissions.all — no escalation hole, my earlier flag was wrong;
  (2) newsletter POST ALREADY rate-limited 5/min;
  (3) comparisons/collections GETs ALREADY filtered published/active — my
  sweep line was wrong; (4) the user's ZERO-BYTE comparisons 200 was an
  hcdn JS-challenge interstitial artifact (repro'd 403 HTML + stable 845 B
  JSON after) — NOT an app response; (5) the [id] 404s in the user's probes
  were numeric-id artifacts — these routes match UUID-OR-SLUG, so slugs DID
  leak (proven). Known remaining: public /api/categories?flat=true still
  carries id/parent_id/sort_order (TASK 26 owns it; the admin category tree
  currently consumes that endpoint — give it a gated variant when 26 lands).
  Tests: admin-read-gates.test.ts (13 + 1 todo), suite 22/208 green, tsc 0.

- PROCESS RULE (user-mandated 2026-09-18, recorded in the TASK 31 step-1
  commit): **force-push is allowed ONLY on unmerged wip branches. NEVER on
  main. NEVER after a task has been review-approved.** Prefer a new commit
  over amending once the user has seen the sha.

- TASK 1 (done): allow-list in `src/lib/public-product.ts`; applied to
  `/api/products`, `/api/products/[id]`, `/api/brands`, `/api/categories` and
  `/api/search`. Admin full rows via new session-authenticated
  `/api/admin/products`; admin products page + ProductEditor repointed.
  `?status=` and `admin=true` removed from the public list; detail route 404s
  non-published rows for unauthenticated callers.
- TASK 2 (done): `src/middleware.ts` gates /admin/* (302 → /admin/login) and
  /api/admin/* (401) server-side with the auth_token JWT, Node runtime
  (`runtime: 'nodejs'`, stable in Next 16; no experimental flag). AdminShell
  client gate kept as UX. Login lockout in sqlite `login_lockouts`:
  5 consecutive failures → 15-min lock, enforced per account AND per IP
  (`src/lib/login-lockout.ts`, wired into POST /api/auth/login). Existing
  10/min in-memory limiter kept.
- TASK 2 finding (REPORTED, not silently fixed): the admin password is set by
  the `ADMIN_SEED_PASSWORD` env var. Its configured value was not read by the
  agent (secret); the seeding code only enforces length >= 8 and the
  variable exists in .env, so no hard evidence of a default/weak value — but
  rotation + a stronger policy (>= 12 chars, mixed classes) is recommended.
- Carry-over watch item for TASK 4: `StarRating` still renders DB
  `rating`/`review_count` on the compare page and was re-extracted to
  `src/components/public/StarRating.tsx`; the product page rating render was
  removed in TASK 1's commit. The compare page also still renders
  `priceText()` / live price fields (server-rendered from Creators API cache).
- Homepage/category/collection/brand public pages still call
  `enrichProductsWithLivePrice` server-side and render live price boxes; they
  are page rendering, not the public JSON API — touch in TASK 3/4/5 as needed.
- TASK 4 (done): `enrichProductsWithLivePrice` is a display NO-OP
  (explicit null live_* shape + tagged direct URLs only; zero network on page
  renders). Re-enable path: `PRICE_ENRICHMENT_ENABLED=1` — only together with
  an approved official-source display. Creators plumbing kept for the
  10-sales/30-days threshold (admin/ops callers: `/api/cron/amazon-prices`,
  `/api/creators/cache`). seed-demo + CSV import now default the commercial
  columns to NULL (schema untouched). Product page passes an allow-listed
  object to the ProductCTA client boundary — the raw DB row was being
  serialized into the RSC flight payload (real leak, found by live verify).
  `scripts/NULL-commercial-fields.ts` (staging-only, --apply/--restore) is
  ready for the user to run on a staging copy.

## OWNER DECISIONS 2026-09-20 — admin import pages + endpoint namespace

- DECISION 1 (done): `src/app/admin/products/import/` DELETED. Correction on
  the record: the page was NOT unreachable — the Products list header had an
  "Import" button linking to it (`admin/products/page.tsx:102`) and the
  sample-CSV route linked back (`api/products/sample-csv/route.ts:37`). Both
  links repointed to `/admin/import` (the working page). No redirect left
  behind per owner instruction — old URL now 404s.
  Guard: `src/lib/__tests__/admin-import.guard.test.ts` — asserts exactly one
  admin import route exists, that it posts `{ csv }` to
  `/api/admin/products/import` matching the handler contract (`csv is
  required`), and that no admin page posts the dead `{ products: ... }` shape.
  Negative controls run: resurrecting the orphan page trips it; repointing the
  import call to the public route trips both guards. Restored green.
- DECISION 2 (done): namespace rule enforced — admin write surfaces call
  `/api/admin/*` only. `/admin/import` migrated to POST
  `/api/admin/products/import` and `/api/admin/products/apply-amazon-fixes`
  (both new routes re-export the public handlers verbatim — one
  implementation, two gated entry points; `/api/admin/*` is additionally
  middleware-401'd for anonymous callers). Public `/api/products/import` and
  `/api/products/apply-amazon-fixes` stay auth-gated (getAuthUser) and
  unchanged.
  Guard: `src/lib/__tests__/admin-write-namespace.guard.test.ts` — scans
  `src/app/admin` + `src/components/admin` for non-GET `fetch`/`adminFetch`
  calls; every write must target `/api/admin/*`, the auth class, or the
  explicit allowlist; allowlist entries with no matching call fail (stale
  pruning). Known limitation: method is detected within 500 chars of the call
  opening — a write with its `method:` further away would be missed; the
  `method:`-side grep in review covers the residue.
- REMAINING EXCEPTIONS (listed per owner instruction, NOT silently fixed):
  - Auth class (deliberately out of scope — session lifecycle, not admin-data
    writes): `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`,
    `/api/auth/change-password`, `/api/auth/2fa/setup|verify|disable` called
    from AdminShell.tsx and admin/settings/page.tsx.
  - Allowlisted legacy writes (migration candidates, each needs a new
    `/api/admin/*` route + page repoint): `/api/upload` (UploadsPanel media
    picker), `/api/media` (MediaPicker), `/api/creators/*` (creator console:
    settings/test/onelink/logs/cache), `/api/hero-slides`, `/api/articles`,
    `/api/settings`, `/api/homepage`, `/api/categories`, `/api/brands`,
    `/api/users` (all editor pages), `/api/cron/amazon-prices` (admin
    price-refresh trigger; route is CRON_SECRET-gated).
  - Read-only, no write calls found (not allowlisted):
    `/api/analytics`, `/api/activity`, `/api/system-health`,
    `/api/newsletter` (+`/export`), `/api/collections`,
    `/api/affiliate-links`.
- DECISION 3 (RECORDED 2026-09-21, owner-authorized choice executed): the
  four `/api/users` callsites on /admin/users migrate to `/api/admin/users`
  twins (list/create + [id] DELETE, verbatim re-exports). Rationale: the ONLY
  consumers of /api/users anywhere in the tree are the admin users page — a
  user-management surface belongs behind the admin namespace, and the public
  route must never become a dependency of admin reads. Public /api/users keeps
  its getAuthUser gating and safe column list (id/email/username/names/
  is_active — never password_hash). The namespace guard's write AND read
  allowlists are now EMPTY — zero unexplained residue.
  (The other half of the old DECISIONS 3+4 pair — the /admin discriminator
  poll — remains pending and unrelated to the namespace rule.)
- DECISIONS 3+4 (pending in this session): `/admin` discriminator poll for the
  `7980ce9` runtime (15-min stop rule) and the Add-Product client-side
  diagnosis — appended below when resolved.

## SECURITY INCIDENT 2026-09-20 — deploy tarball published .env publicly

- FINDING (verified live this session): `alaya-deploy.tar.gz` AND
  `.next-deploy.tar.gz` tracked on main; the former carries a real `.env` and
  raw.githubusercontent.com served it anonymously (HTTP 200, 7,895,105 bytes).
  Exposure window: since 815e048 (2026-08-24) — four weeks. Burned (names and
  lengths only, values never printed): AUTH_SECRET (49 chars — middleware's
  hasValidSession verifies signature only, so it mints full admin sessions)
  and ADMIN_SEED_PASSWORD (8 chars — also brute-forcible). NOT burned:
  AMAZON_ACCESS_KEY / AMAZON_SECRET_KEY (empty in both snapshots), and no .db
  member exists in either archive (the database never leaked).
- REPO FIX (this commit): both tarballs removed from the tree (evidence copies
  preserved outside the repo); secrets-hygiene guard added — no tracked
  .env/key material (.env.example allowed), no tracked tar archives outside
  public/uploads, and no archive may contain an .env member (the exact
  evasion that leaked). NOTE: tree removal does NOT unpublish history —
  every prior commit's raw URL remains fetchable until a filter-repo scrub +
  force-push, which requires the owner's written sign-off. Rotation, not
  scrubbing, is the real remediation.
- OWNER ACTIONS (blocking, repo-side cannot do these):
  1. Rotate AUTH_SECRET in hPanel env (openssl rand -base64 36) + restart the
     app — invalidates every existing session. MANDATORY; old value is burned.
  2. Change the admin password immediately (ADMIN_SEED_PASSWORD is 8 chars
     AND burned; do this even if 2FA is enabled).
  3. Optionally rotate Amazon PA-API keys if they were ever set in any prod
     env (empty in both leaked snapshots — likely nothing to do).
  4. After rotation, sign off on (or defer) the filter-repo scrub + force-push.
  5. Rotate any OTHER real secret ever present in a prod .env if its value
     equals a leaked snapshot's (lengths above identify which).
- ZIP AUDIT (same day, owner-reported): the 11,060,155-byte
  `Alaya-Insider-from-scratch-34192e75…​.zip` (added de02c8d, 2026-08-22) is a
  GitHub "Download ZIP" source snapshot — 329 files, only `.env.example`
  inside, NO real `.env`, no db members. NOT a secret burn. Removed as repo
  hygiene; the guard now covers the .zip class (an archive of any kind can
  carry .env — that is the evasion that leaked).
- ROTATION × CREATORS-API: creator PA-API secrets are stored AES-256-GCM keyed
  by sha256("alaya-creators:" + AUTH_SECRET) (creators-api.ts:172-174), so
  rotating AUTH_SECRET invalidates any stored `enc:v1:` ciphertext. Failure
  mode is GRACEFUL by design: getCredentials catches the GCM failure, logs it,
  and falls back to CREATORS_* env vars or null (creators-api.ts:224-229) —
  no crash, no data loss; the ciphertext survives until re-entered.
  Post-rotation step: re-enter creator secrets in the creator console (re-
  encrypts under the new key). Local db check: zero enc:v1 rows in
  site_settings — owner should confirm the same on prod via /admin/creators.
- PERMANENT ORDERING RULE (owner directive, 2026-09-20): rotate AUTH_SECRET
  BEFORE any Creators credential is ever stored (binding on TASK 22 and TASK
  32). The AES key is derived from AUTH_SECRET, so anything stored pre-rotation
  is permanently undecryptable — there is no re-encryption path for ciphertext
  whose key material is gone. Rotation is now VISIBLE in code:
  /api/creators/settings returns secretHealth per store (creators-api.ts
  storedSecretHealth) and the admin console shows a warning banner when a
  stored credential can no longer be decrypted. Guard:
  secret-rotation.guard.test.ts — rotation invalidates ciphertext (throws,
  not silent) and flips storedSecretHealth to readable:false.
- ZIP AUDIT RESULT (owner-directed extension): the zip has exactly ONE
  historical version (added de02c8d 2026-08-22; removed e1adf1d). Member
  classes: 106 media files, 5 uploads/ entries, ZERO .db/.sql/.pem/.key/
  secret-named members, and only .env.example among dotfiles — no .env in any
  version. It carries MORE media than the tarball (106 vs 68) but nothing
  secret-bearing the tarball did not already expose. No .db anywhere.
- LEAK TIMELINE REFINED (owner observation: the .env mtime post-dates the
  commit that first shipped a tarball). TWO generations exist — gen1 added
  815e048 (2026-08-24; ./.env written 2026-08-21 15:23 UTC, 235 B) and gen2
  the tip rebuild (c111015, 2026-08-31; .env written 2026-08-27 15:07 UTC,
  458 B). Per-key value digests prove the secret values NEVER CHANGED between
  generations: AUTH_SECRET (49 chars) and ADMIN_SEED_PASSWORD (8 chars) are
  byte-identical in both snapshots; AMAZON_MARKETPLACE merely gained a
  non-secret value; Amazon keys stayed EMPTY. Consequences: (a) the burned
  AUTH_SECRET has been public since 2026-08-24 and, never having been
  observed to rotate, is very likely STILL LIVE in production — rotation is
  mandatory, not precautionary; (b) both eras burned the SAME two values, so
  one rotation closes both; (c) if prod's current AUTH_SECRET or seed
  password were set AFTER 2026-08-27 15:07 UTC the leaked values are stale —
  only the owner can know, and rotation removes the question entirely.
- FOURTH LEAKED ARTIFACT (owner-directed, 2026-09-20): `public/auth-test.html`
  — a public login tester with credential defaults, added 34192e7 (2026-08-21,
  "debug: add auth diagnostic page"), deleted from the tip by eb09a2e
  (2026-09-18, "security: remove public login tester and credential defaults")
  but STILL FETCHABLE at raw @ eb09a2e^ (913eb43) — verified live: HTTP 200,
  20 credential-shaped matches inside (per the standing rule, the file was
  never read; names and counts only). Deletion from the tip on 09-18 did not
  unpublish history — same class as the tarballs. SCRUB SCOPE grows to FIVE
  paths: the three archives + public/auth-test.html + public/visual-test.html
  (sibling, zero credential matches, removed as the same class). The filter-
  repo scrub inverts all five; force-push follows the owner's rotation
  confirmation. Note: the auth-test credential may overlap the burned
  ADMIN_SEED_PASSWORD (both admin-login defaults); the password change covers
  both regardless, and contents remain unread by policy.
- CLAIMS-SANITISER SCOPE DECISION (Unit I, 2026-09-25, recorded so it is a decision rather than an inconsistency someone finds later): the sanitiser governs EMITTED TITLES ONLY — per-product headline claims ("Honest Review", "Tested", "we recommend", judgment claims gated on the review-basis fields) on pages the app generates from rows. It does NOT govern site-level voice copy. The site's own meta description (src/app/layout.tsx:13 and the site_settings seed, schema.ts:423) reads "Curated products, honest comparisons, and practical recommendations to help you buy with confidence." — that phrase is a first-person voice claim about how the SITE operates, not a per-product claim any single row must be able to support, and it is EXEMPT from the sanitiser BY DECISION. The copy stays unchanged. If the owner ever wants "honest comparisons" governed too, that is a new, separate policy — it would need its own basis definition (what makes a comparison honest) and its own guard; it does not fall out of the existing two-tier per-product policy.
- CLAIMS ENFORCEMENT (owner-directed, separate commit): the actual defect was
  middleware.ts hasValidSession verifying SIGNATURE ONLY — any leaked secret
  was a permanent, unrevocable admin key (arbitrary claims accepted, no exp
  requirement, admin-page shell served to forged tokens; getAuthUser matched
  decoded.id against the users table but the id itself was attacker-chosen).
  Now: tokens must carry a non-empty id, a numeric exp (no forever-tokens),
  and an id matching a REAL ACTIVE USER (DB check inside hasValidSession;
  getAuthUser remains the per-request defence in depth). Guard:
  middleware-claims.guard.test.ts — a correctly-signed token with missing
  claims, no exp, wrong user, or inactive user is refused.
- SESSION 2026-09-21 (new machine; working dir re-established from GitHub —
  yesterday's session ran elsewhere and its working directory does not exist):
  - ROTATION GATE (owner-mandated: paste live proof or NOT DONE): **NOT DONE**
    at session start. Live probes (values never printed; ONE login attempt, no
    lockout triggered): POST /api/auth/login with leaked ADMIN_SEED_PASSWORD →
    401, no set-cookie (weak signal — 401 also equals lockout/deactivation);
    forged claim-free HS256 token signed with leaked AUTH_SECRET → 302 to
    /admin/login and 401 on /api/admin/* (claims enforcement confirmed live —
    prod Last-Modified 08:09:48Z, 40s after 0925693). Structural finding: with
    hasValidSession requiring {id, exp} + live DB row, AUTH_SECRET rotation is
    UNPROVABLE from outside — the hole c74a8e6 closed is the one that made it
    testable. Owner decision: rotate in hPanel NOW + land an admin-gated probe
    route so future rotations are verifiable on demand.
  - BUNDLE IGNORE REPAIRED (commit 2ad7319): .gitignore line 57 was ONE
    literal entry containing text "\n" — it matched nothing since 6b7cf6d;
    check-ignore proved neither tarball ignored (re-commit risk via git add -A).
    Now: real entries + *.tar.gz + Alaya-Insider-from-scratch-*.zip.
  - MAINTENANCE-PAGE GUARD (this commit): owner-directed 503 ownership check —
    NOTHING in src/ or next.config.mjs emits a 503 or depends on
    public/503.html (grep evidence session log; only references are the legacy
    DEPLOYMENT.md LiteSpeed copy instructions, whose target lives outside the
    docroot). REMOVAL branch taken per owner amendment: public/503.html
    deleted (prod served it 200 with NO x-app-rev — static files bypass
    middleware and the canary entirely), guard added:
    maintenance-page.guard.test.ts — no loose root-level .html in public/
    except allow-listed entries, each with a one-line enforced reason
    (allow-list empty by default). hPanel follow-up (owner): real error page
    stays in /usr/local/lsws/error/ only; verify prod /503.html → 404 after
    the next deploy. VERIFIED 2026-09-21 after 17180fb deployed: prod
    /503.html → HTTP 404.
  - APP-REV DERIVED FROM THE BUILD (owner-directed, this commit): hand-bumped
    APP_REV counter retired — rev "6" proved "≥ f339c33" and dated nothing
    about the seven security commits that shipped after it. middleware now
    emits x-app-rev = short sha read from .next/build-marker.json (markerless
    runtime emits NO header rather than a falsified one); the writer FAILS
    THE BUILD on unreachable/detached/tag HEAD — never stamps a placeholder
    (silently-wrong is the banned failure mode). Guards:
    app-rev.guard.test.ts — (1) value is a real hex sha 7-40, not a counter;
    (2) value equals the build commit's sha (isolated temp-repo stamp via the
    real writer + real-output assertion against HEAD, named-gap when never
    built); (3) a new commit moves the value with NO source edit; (4) loud
    nonzero failure with no marker on unreachable HEAD. A stale marker vs
    HEAD fails the suite until `npm run build` re-stamps it.
  - HISTORY SCRUB (owner-authorized in writing, 2026-09-21) — AUDIT RECORD:
    PRE-SCRUB MAIN TIP = cec5a11bf8326774f676f8936c559445f163b9e2.
    Scope per ruling: main lineage ONLY, in a throwaway full-history clone
    (never the deploy folder — filter-repo rewrites the repo it runs on and
    strips its remote). Paths inverted: alaya-deploy.tar.gz,
    .next-deploy.tar.gz, Alaya-Insider-from-scratch-*.zip (glob),
    public/auth-test.html. public/visual-test.html NOT in scope this pass
    (zero credential matches, recorded in 0925693; next-pass candidate).
    Pre-flight findings: 6 tags exist but NONE anchors any burned-era commit
    (ancestry-proven) — tags untouched, nothing stranded; stale branches
    (master, backup/2026-09-18, 5x wip/task-*, arena) still carry artifacts
    in their TREES but are ruled out of scope by the owner (raw @ branch-sha
    remains fetchable until they are deleted — recorded, not forgotten);
    3 GitHub-managed refs/pull/* refs (one carries the zip-era tree) cannot
    be rewritten by any push — support-request/purge territory. Post-scrub
    old→new tip map to be appended in the next entry; expect commit-count
    drift where a commit ONLY deleted burned artifacts (filter-repo prunes
    commits that become empty — the removal records live here, in the queue).
    NOTE: every sha below this line that predates the scrub is a PRE-SCRUB
    sha — the same work lives under different shas after the rewrite.
  - SCRUB EXECUTED (same day, throwaway clone /tmp/alaya-scrub, deleted
    after; deploy folder synced via fetch + reset --hard, untracked files
    untouched): 123 -> 121 commits — exactly two pruned (the commits whose
    ONLY change was deleting burned artifacts; their removal records live
    in these entries). Leak-check over the ENTIRE rewritten main lineage:
    git log <main> -- <4 paths> = EMPTY. OLD -> NEW tip map:
      2ad7319 -> 8f3cf403c73f8e4f4670768b4ca31f6c5df5542f
      17180fb -> 867c6e8a308ed42913e35698bec72bea330f6710
      d860f87 -> 45a848d933b492f38640be0df18104aedefdf8fe
      cec5a11 -> ec06b80cf75c68c039a82c1a8391ad111a4c5d76
      dee5046 -> 3252a0533b5e9b7ae5f994595d130d072417660e (rewritten tip)
    Push proof: '+ dee5046...3252a05 main -> main (forced update)';
    ls-remote = 3252a0533b5e9b7ae5f994595d130d072417660e.
    RAW-URL EVIDENCE at old shas, re-checked AFTER the raw CDN TTL window
    (~5 min) had fully elapsed:
      815e048/alaya-deploy.tar.gz   -> 200   (PAST TTL — contingency met)
      c111015/alaya-deploy.tar.gz   -> 200   (PAST TTL — contingency met)
      e1adf1d/alaya-deploy.tar.gz   -> 404
      cec5a11/alaya-deploy.tar.gz   -> 404
      34192e7/public/auth-test.html -> 200   (PAST TTL)
    DIAGNOSIS (owner-reported contingency tripped, but cause is NOT cache):
      api.github.com commits/815e048 -> 200 — the old commit OBJECTS are
      still resolvable server-side. Mechanism: the stale branches left in
      scope (master @ c111015 — a former main tip —, backup/2026-09-18,
      5x wip/task-*, arena) SHARE main's pre-rewrite ancestry, so every
      burned-era commit stays reachable and raw serves it until deletion;
      3 GitHub-managed refs/pull/* (one carries the zip-era tree) are
      untouchable by any push. SUPPORT REQUEST (owner opens): purge raw
      caches + delete refs/pull/* + repo gc — a cache purge alone would
      only hide the URLs until the next raw resolution. DEFERRED DECISION
      (needs fresh ruling): delete the 9 stale remote branches — that is
      the durable kill for every burned-era object except refs/pull/*.
  - ROTATION STATUS RULE (owner ruling, 2026-09-21): rotation status =
    UNKNOWN until the owner states the hPanel value was replaced; no probe
    result may be presented as rotation evidence.
  - CANARY FALLBACK LIVE (owner ruling, 2026-09-21): runtime git-HEAD
    resolution added UNDER the build marker (precedence: marker first —
    the cannot-lie source; deployed-tree HEAD second; neither → NO
    header). Deployed with ZERO host-side changes; live header observed
    x-app-rev: b4c70c5 == the pushed tip — the canary is now self-dating
    per deploy on any pipeline that ships the tree with its .git (loose
    ref, packed-refs and detached HEAD all handled; cache is once per
    process). Guard additions in app-rev.guard.test.ts: repo-HEAD resolve
    + cache contract, packed-refs shape, no-repo null, detached HEAD,
    marker-beats-HEAD and malformed-marker-defers precedence. Same-pass
    fix: fallback branch returned the full sha — header is short in every
    branch. HONEST LIMIT (owner-directed, 2026-09-21, one line): runtime
    git HEAD proves WHICH TREE is on the host and survives every pipeline
    change, but unlike a build-time marker it reports the uploaded tree
    rather than the compiled output — a deploy that copies .git without
    rebuilding would self-date AHEAD of the running code; build-marker
    precedence is retained as the authoritative path. Mechanism serving
    this session's values: RUNTIME GIT-HEAD fallback (host build remains
    marker-less) — read x-app-rev: ead4dfa at 07:50:32Z.
  - REPO MADE PRIVATE + ALL STALE BRANCHES DELETED (owner rulings,
    2026-09-21). Evidence chain: raw @ master served the .env-bearing
    tarball BY BRANCH NAME (7,895,105 bytes) and the anonymous repo root
    was 200 — an access-control decision, not a caching quirk. Order of
    operations: (1) repo flipped private via API (token scope: repo —
    value never printed); anonymous root -> 404, anonymous raw @ master ->
    404 BEFORE any branch was touched. (2) arena-root ANNOTATED TAG pushed
    at arena tip 34192e7… — the orphaned original early lineage (14 commits
    not ancestors of pre-scrub main: initial commit, UI polish, category
    imagery, publishing workflow) stays reachable for provenance; tags are
    not served by raw, so no public path to its 2 leaked tree paths
    remains. (3) NINE BRANCHES DELETED: master, backup/2026-09-18,
    wip/task-11-cache, wip/task-11-reland, wip/task-33-build-marker,
    wip/task-33b-comparisons-allowlist, wip/task-33c-compare-index,
    wip/task-34-header-single-source, arena/01a01e9d-… — deletion
    proven content-safe for eight (all unique commits are ancestors of
    pre-scrub dee5046); arena's lineage preserved via the tag. Branch-name
    raw serving is dead with the refs. REMAINING: support request for raw
    cache purge at OLD SHAS + refs/pull/* deletion + gc (refs/pull/1/head
    still carries the zip-era tree; objects still server-resolvable while the repo was public — private already blinds anonymous fetches, the
      request is belt-and-braces). OWNER RULING 2026-09-21 — SUPPORT
      REQUEST CLOSED-UNNECESSARY: do not file, do not wait on it. Reason:
      once the repo is private, anonymous raw fetches stop for EVERY ref
      and every history object at once — strictly better than a cache
      purge, which only covers the old-sha URLs. Post-deletion checks
      (same day): raw @ master, raw @ backup/2026-09-18, raw @ 815e048 ->
      ALL 404; anonymous repo root -> 404. DEPLOY-PATH WATCH RESOLVED
      (same day): canary advanced d037ade -> ead4dfa at 07:40:52Z — the
      hPanel integration pulls the now-private repo with no reconnection.
  - SESSION CONT. 2026-09-21 — REF CLEANUP PROOF + TASK 11 VERDICT
    (RECORD CORRECTION: this entry was written for commit 8e9ca59 but an
    anchor collision in the edit batch silently dropped it; the verdict
    evidence was pasted live in-session at 07:50:32Z and is recorded here,
    late, intact):
    - REF CLEANUP (owner ruling: ordinary branch cleanup, sign-off rule
      never engaged; never touch main's history again): fresh proof —
      ls-remote --heads: refs/heads/main ONLY (all nine stale branches
      gone; no task-2x/task-3x refs remain); raw @ master -> 404,
      raw @ backup/2026-09-18 -> 404, raw @ 815e048 -> 404 (branch-name
      tarball URL dead), anonymous repo root -> 404. Only non-main refs
      left: 4 tags (ancestry-proven clean + arena-root) and GitHub-owned
      refs/pull/*.
    - TASK 11 CACHE-CONTROL — APP-SIDE CORRECT, EDGE-BOUND VERDICT:
      the missing rollout-window check now exists via the canary.
      Discriminating experiment, run live against x-app-rev: ead4dfa
      (deploy IS current — the running build CONTAINS the TASK-11
      middleware, same file as the canary): anonymous / still serves
      'cache-control: no-store…' + 'surrogate-control: no-store'
      (lowercase = rewritten) with TITLE-CASE 'Pragma: no-cache' +
      'Expires: 0' injected by a second source; /favicon.ico gets
      title-case no-store; /admin 302 carries 'Expires: 0' +
      'Surrogate-Control: no-store' which NO current origin source emits
      (next.config block removed by the header-source ruling; the
      middleware admin branch sets neither). Per this task's own
      separability test: the EDGE (hcdn/LiteSpeed) is the rewriter — it
      forces no-store and injects Pragma/Expires/Surrogate-Control
      regardless of origin. VERDICT: implementation verified as far as
      repo-side can prove (origin-boot evidence + live current-deploy
      evidence); remaining blocker is HOST-SIDE and named: enable the
      hPanel/LiteSpeed cache toggle (or edge config honouring origin
      Cache-Control) — an OWNER ACTION. Until then edge no-store is
      correctness-safe (never stale, never leaks), just unoptimized.
      Task state: APP-SIDE DONE, PROD CACHE PENDING OWNER EDGE TOGGLE.
      Re-verify after owner flips it: double-curl anonymous / expecting
      s-maxage=300 family + a HIT.
  - BATCH 2 RE-VERIFICATION PASSES (owner-defined 2026-09-21): six
    findings-only passes, one commit each; live observation pasted beside
    every claim; x-app-rev + build marker as the only deploy evidence; NO
    fixes mixed in. Full ledger: FINDINGS-BATCH2.md (repo root).
    PASS A done 6900dda, canary confirmed 08:08:09Z (blockers: /products
    client-only render — 0 products server-side vs 20 post-hydration;
    /category/fashion empty even post-hydration; 0-byte home.jpg served
    by host while repo file is 211 KB; no home h1; generic 404 title).
    PASS B done this commit (TASK 15 target "Honest Review" still live:
    1 product title + journal article title/h1 + 4 card references;
    zero commerce-verb/guarantee/stock/testing claims sitewide across all
    20 product pages + 16 others; the only price sentence is an explicit
    disclaimer). PASSES C-F follow.
  - BRAND BUG EXECUTION (owner five-step order, 2026-09-21):
    - STEP 1 RED (no fix written first): admin-lookup-wiring.test.ts drives
      the real editor path on the real schema — pasted failures: option
      source rows carry NO id (Expected "string"/Received "undefined") and
      the label-derived submission 400s with the owner's exact message
      ("Selected brand does not exist — choose a brand from the list").
      Root cause line-precise: ProductEditor.tsx:357 renders
      <option key={b.id} value={b.id}> over id-less rows → value={undefined}
      → the browser submits the option TEXT. /admin/brands had the same
      latent trap (list without ids feeding PUT /api/brands/<id>).
    - STEP 2 LANDED 6944c40, canary-confirmed 10:34:03Z: 26 /api/admin/*
      twins (22 verbatim re-exports + id-bearing /api/admin/brands GET +
      brands/[id] + categories + categories/[id]), every admin read AND
      write repointed off public routes (18 pages; residue after repoint:
      /api/users + /api/auth only). Guard widened to scan GETs — the
      one-sentence why recorded in its header: it scanned non-GET calls
      only, so reads were invisible by construction. Stale write-allowlist
      pruned to reality.
    - STEP 5 GATE (this commit, owner-corrected design): NOT label-only.
      The defect was value={undefined} WITH the label present, so the gate
      is two-layered: LAYER 1 (markup-equivalent, fails on the pre-fix
      tree) — validateSelectOptionContract() asserts every row that RENDERS
      an option carries a non-empty id + non-empty label, applied to every
      row-mapped admin select source (product editor brands/categories/
      subcategories, categories editor parent select); its first test
      validates the literal pre-fix shape and flags it. LAYER 2 (disk) —
      a submission derived from the live option list must persist the
      matching id on the saved row (read back from the real schema).
      Static-value selects (every option's value is a source literal:
      amazon page 3.1/3.2/3.3 + store filters, article/hero/product status
      selects, hero true/false + interval + fade/slide + colors + layouts,
      users role select, products page status filter) are enumerated here
      per the owner's every-admin-form requirement; their values cannot be
      undefined by construction, and the guard's read rule now covers their
      data sources. admin-select-contract.test.ts: 8/8 green.
    - DECISION 3 recorded (see OWNER DECISIONS above): /api/users →
      /api/admin/users twins; namespace allowlists now empty.
    - STEPS 3-4 (admin error-path sweep + message rewrites/persistent
      toasts): NEXT, per the owner's ordering.

  - STEPS 3-4 LANDED + CANARY-VERIFIED (2026-09-22):
    - step 3: commit d579280 — FINDINGS-BATCH2.md sweep table, every row
      trigger / what-the-user-sees / what-happened-to-the-data / can-a-
      non-developer-tell-apart. Headline invisible-failure classes: hero
      save shows NOTHING on failure; products archive toast lies on 500;
      articles-list deleted rows from the UI unconditionally (phantom
      delete); wrong-shape request body yields unexplained 500 instead of
      a 400; CSV import's three silent success classes.
    - step 4: commit 2411663 (17 files) — shared ToastProvider hosted in
      AdminShell (survives client-side navigation); failures persist
      until dismissed and name the row/field; successes stay quiet. The
      3-second self-dismissing toast is GONE from every admin surface —
      the last un-disproven Add-Product candidate is removed by
      construction, and guard admin-persistent-failure.guard.test.ts
      (4/4) fails on the pre-fix tree (any setTimeout auto-dismiss or
      unlabeled failure path in admin sources re-trips it).
    - CSV import 10-row mixed verdict: per-row reporting WORKS (line +
      name + reason for each refused row) — but three invalid classes
      sail through silently: unknown brand CREATED, duplicate slug
      auto-suffixed, nonexistent image path stored verbatim. Logged as
      import-strictness backlog for owner ruling; NOT silently changed.
    - deploy proofs: pushed 9b148b4..2411663; git ls-remote origin main
      = 2411663d8c576d97f2bd36dbd2b267fedd7e381b = local HEAD; suite
      41 suites / 324 passed at that sha; tsc clean; canary
      x-app-rev: 2411663 read 04:33:23Z.
    - Batch 2 angle C (editor pass) UNBLOCKED: steps 3-4 verified live.

  - RE-VERIFICATION SWEEP COMPLETE (2026-09-22, tip 6315a68):
    - state recovery: origin/main == HEAD == 6315a68, tree clean, no stash;
      dead session's leftover scratch server on :3112 found + killed;
      suite 41/41 green (324 passed) at this tip after a build-marker
      refresh; A3 (0-byte home.jpg) FIXED in prod since 8e9ca59.
    - Part C re-run at the current tip: hero partial-PUT silent destruction
      REPRODUCED (R1, worst row, still open); NEW: bulk-archive toast never
      checks res.ok (products page handleBulkDelete), archive-and-vanish
      class (list DELETE soft-deletes; list query filters deleted_at —
      "can be undone" dialog true only for the editor path; 16 rows
      invisible), wrong-shape 500s incl. plain-text on
      /api/admin/hero-slides/<id>, articles DELETE no-op on bad id, hero
      reorder silently drops a bogus id. Persistent toasts verified live.
    - Part D re-run: per-row import reporting CONFIRMED (line+name+reason
      for every refused row, two runs); four silent-accept classes
      re-proven on disk (ghost brand created, duplicate slug suffixed -2,
      nonexistent image path stored, non-numeric price imported as NULL).
      Backlog ruling still owed from owner.
    - Batch 2 A-F re-run at 6315a68: A1/A2/A4/A5, B1, E1/E3 re-confirmed
      live; D wall solid (single-key error bodies only); F measured again
      (middleware session check 5.17ms→5.97ms at 1→100 users; snapshots
      still never ran; heap ceiling still undocumented). Full ledger with
      pasted observations: FINDINGS-BATCH2.md, re-verification section.
    - deploy proofs: this commit; push proven + canary to follow in
      PUSHED.txt per the standing rule. No fixes in this commit.

  - OWNER RULINGS P0-P5 (2026-09-22) — census + proposals landed, CODE PENDING GO:
    - P0 CENSUS (read-only, data/alaya.db readonly handle): products 27 total,
      16 soft-deleted (7 QA junk + 9 real catalogue rows killed in ONE bulk
      timestamp 2026-08-21 10:43:08), 11 alive; articles 0 soft-deleted.
      HEADLINE: destruction NEVER REACHED PROD — all 9 catalogue rows 200 on
      alayainsider.com + in prod's sitemap today, and sitemap/page both filter
      deleted_at IS NULL, so prod's rows are alive. Fix order unchanged:
      list Archived filter (deleted_at IS NOT NULL) + restore-from-list +
      never-disappears success contract + guard. Awaiting go.
    - P1 PROPOSED: hero PUT merge-over-existing; partial write supplying
      status -> 400; byte-identity test + status-refusal test specified
      (both fail on current tree, reproduced twice).
    - P2 AUDIT: every admin surface, all call sites. Only real res.ok gap:
      products handleBulkDelete (fires per-row DELETE, no result read,
      unconditional "N archived"). Boundary case reported: AdminShell
      logout fire-and-forget. One false positive retracted (amazon DOES
      check res.ok). Guard proposal: writeAdmin() choke point + structural
      guard (no raw write fetches in page sources).
    - P3 PROPOSED: admin handlers 400-on-wrong-shape with named fields;
      guard invariants: no text/plain or text/html responses from admin
      routes; runtime malformed-body probe (JSON + 400-422 + error field).
    - P4 DECIDED, implementation specified: import refuses unknown brands
      (ensureBrand removed from product path), refuses non-numeric price,
      warns on slug auto-suffix, warns on nonexistent local image path;
      fixture-CSV guard specified. Category auto-create NOT covered by the
      ruling — flagged for separate decision.
    - P5 REPORT ONLY: /products is 'use client' line 1; server HTML = shell
      + skeletons + "0 curated products", 0 /product/ links; catalogue only
      via client fetch. Owner's h1 correction measured and adopted:
      /products HAS h1 ("Products"), HOME has none — split findings.
    - Heap ceiling: ecosystem.config.cjs records the LEGACY launch flags
      (--max-old-space-size=200 / max_memory_restart 256M, explicitly
      legacy); live launch command + heap limit = NOT VERIFIABLE FROM
      REPO — owner reads hPanel.
    - Branches per ruling: five wip/* deleted this commit (tips recorded
      pre-deletion); backup/2026-09-18 + master untouched.
    - deploy proofs: push proven + canary in PUSHED.txt per the standing
      rule. No code fixes in this commit.

## Owner rulings P0–P5 — EXECUTED (2026-09-22)

- P0 3f32e22: archive-and-vanish fixed — ?deleted=1 list mode, restore endpoint,
  Archived filter + Restore in UI, never-disappears. OWNER OBSERVATION OWED:
  read the Archived count off prod /admin/products → ledger ground truth;
  until then prod deleted-rows = UNVERIFIED-FROM-REPO.
- P1 92250f1: hero partial-PUT = merge-over-existing; status only via full row; 404 unknown id.
- P2 e72034d: writeAdmin choke point (35 sites/15 files) + structural guard;
  SECURITY: logout kills session server-side (updated_at watermark), verified by
  gated re-request with the old token, unverified sign-out shown loudly.
- P3 50e3b84: wrong-shape → 400 naming the field (settings/articles/categories/users);
  unknown id → 404 pre-write; /api/hero-slides/[id] exists (no more framework text 500);
  JSON-only guard (no new Response( in api routes) + middleware 401 stays JSON.
- P4 261e7e9: importer refuses unknown brands AND categories (same message shape),
  refuses non-numeric price, warns slug re-suffix + image path; fixture proves
  ghost-category import writes nothing.
- P5 d071c94: /products server-rendered with REAL count + links; shared query with
  /api/products (no drift); live crawler-view proof pasted in FINDINGS-BATCH2.md.
- Suite at tip: 48/48 suites, 365 passed, tsc clean. Each unit: red-first run pasted,
  commit → push → ls-remote proof → canary = x-app-rev, before the next started.
- Open: owner prod observation (Archived count); hPanel heap ceiling (owner reads).

## Owner ruling 2026-09-22 (archive generalisation) — DONE
- [x] Reproduce owner's 5 measurements against prod (4 exact matches; home = 8 hrefs but 6 unique — reported as a difference, not repeated)
- [x] Route-by-route before/after measured against production: identical — no archive page needed the P5 treatment; /products was the outlier
- [x] Permanent guard: archive-server-render.guard.test.ts (structural + behavioural renders + mutation proofs + sitemap coverage); 18/18; suite 49/49, 383 passed
- [x] Orphan census: zero orphans (20/20 published products linked; min inbound 3 pages, max 13); first diff's bug retracted in-session
- [ ] AWAITING RULING: sitemap omissions (/compare/*, /brand/*) and thin-page emission of empty main categories (fashion, lifestyle); journal bodies carry zero product links

## Owner measurements 2026-09-22 (brand pages) — DONE
- [x] All owner numbers reproduced exactly (5 brands 200 w/ 6·4·4·3·3 links; nippies 404; sitemap 51, brand+compare entries 0)
- [x] Brand→product union: 20/20; nippies matches no row in any readable catalogue; puma is local-only (0 products, 404 on prod)
- [x] FINDING recorded: data/alaya.db is a Sep-21 working snapshot, NOT a prod copy — 15/20 prod-published rows diverge locally; P0 census numbers are local-only facts; owner's /admin → Archived count remains the outstanding prod ground truth
- [ ] CANARY DEBT: 59836ea (docs-only) undeployed ~45 min; a65b85d (last code commit) is live; hPanel deploy log check recommended

## P8 ruling executed (2026-09-23, commit 24bc36e)
- [x] P8-1 sitemap: brands ≥1 live product; compare ≥2 live products; both gates mirror page queries
- [x] P8-2 sitemap: empty entities excluded (main categories now gated like subs; prod: fashion/lifestyle out)
- [x] P8-3 guard extended: both directions asserted permanently (fixture-proven)
- [x] Collateral: compare/[slug] live filter + product detail links (guard-caught, A1 class)
- [x] P8-4 nippies: reported — no row exists anywhere, zero references; 404 is correct; no action taken
- [ ] P9 journal monetisation: mechanism proposed (explicit markers + related_products + guard); awaiting owner sign-off before build

## CLOSING LEDGER (Unit 6, owner run order 2026-09-23, canary 547850c)

One row per open item across TASK-QUEUE.md + FINDINGS-BATCH2.md. DONE-VERIFIED rows carry the canary sha
they were verified at; OPEN rows carry the single owner action that unblocks them. Rule applied: never
assume AUTH_SECRET rotation or the admin password change happened — both stay UNKNOWN.

| Item | Where | Status | Evidence / owner action |
|------|-------|--------|-------------------------|
| TASK 1 public allow-list | queue | DONE-VERIFIED | live at every canary since 7c7c63d; re-proven by Unit 2 shape tests |
| TASK 2 admin gate + lockout | queue | DONE-VERIFIED | middleware 401/302 live; claims guard in suite |
| TASK 3 JSON-LD offers/rating dropped | queue | DONE-VERIFIED | suite green at 547850c |
| TASK 4 commercial fields quarantined | queue | DONE-VERIFIED | display no-op + stripped projection, suite-proven |
| TASK 5 price-claim wording | queue | DONE-VERIFIED | Batch 2 PASS B: zero commerce/guarantee claims sitewide |
| TASK 6 link liveness | queue | OPEN | owner: nothing blocks repo-side; scheduled after 31/32 per queue order |
| TASK 7 canonical + meta | queue | OPEN | grep today: NO alternates/canonical in public pages (only layout openGraph) |
| TASK 8 og + og:image | queue | PARTIAL | layout.tsx carries openGraph only; per-page og absent — next session work |
| TASK 9 image provenance CSV | queue | OPEN | blocked behind import path work now done (Units 1-2) |
| TASK 10 breadcrumb + sitemap | queue | DONE-VERIFIED | sitemap 56 entries, guard-enforced (P8, 24bc36e); breadcrumbs render on product/category. SCALE BOUNDARY (Unit I 2026-09-25, ledger-only — NOT built): src/app/sitemap.ts returns ONE MetadataRoute.Sitemap array and the platform serialises it to a single sitemap.xml — this stops working when the array exceeds Google's 50,000-URL / 50 MB (decompressed) per-file ceiling, whichever lands first. At the current ~56 entries per ~20 products + the fixed catalogue/brand/category surfaces, that is roughly 55,000–65,000 published products (the fixed + derived surfaces scale sub-linearly). PROPOSED, as one unit: a sitemap index (app/sitemap.xml/route.ts emitting <sitemapindex> over sharded children, e.g. /sitemaps/products-[page].xml at 10,000 URLs per shard) — sitemaps.py-style chunking; robots.txt then points at the index. Deliberately NOT built now: at any plausible catalogue for this host the current path works, and the index adds cache/graph complexity to every deploy for a ceiling that is two orders of magnitude away. Revisit trigger: published+alive count crossing ~40,000 (80% of a shard). |
| TASK 11 cache-control | queue | DONE-VERIFIED (closed) | Unit 3 (406e116): edge injects no-store; origin proven correct; FINDINGS §1253 |
| TASK 12 internal links | queue | DONE-VERIFIED | A1 closed by P5 d071c94 + orphan census (20/20 linked, 0 orphans) |
| TASK 13 thin-content guard | queue | DONE-VERIFIED | archive-server-render.guard + P8 sitemap guard + P9 render net |
| TASK 14 product template v2 | queue | OPEN | no owner action; queue order |
| TASK 15 Honest Review overclaims | queue | OPEN (prod residue) | prod article title still "Honest Review: Aesop Skincare Range" (seeded copy); repo grep: only seed/populate scripts + seo_title literal remain in code paths. Owner: edit the article (editor) or rule on reseed |
| TASK 16 journal affiliate depth | queue | DONE-VERIFIED | P9 (403af03): picker, markers, related block, publish gate; 3 grandfathered |
| TASK 17 slug year fix | queue | OPEN | data-dependent (slugs in prod); owner ruling on renaming live URLs |
| TASK 17b credential rotation (price-workflow host) | queue | OPEN | owner: rotate/decommission that host's creds (ASK_ME on record) |
| TASK 18 sendBeacon click tracking | queue | DONE-VERIFIED | bf2fc2c (durable transport + GET writer) + b0e6782 (read path); canaries bf2fc2c (poll 5) and b0e6782 (poll 5); guards task18-click-durability 9/9 + task18-earnings-readpath 5/5, both red-first |
| TASK 19 static + ISR | queue | OPEN | NOTE: TASK 11 verdict shows edge forces no-store — ISR value is capped until owner flips the hPanel cache toggle; sequence AFTER that toggle |
| TASK 20 performance | queue | OPEN | heap ceiling input still missing (owner hPanel read) |
| TASK 21 50k headroom test | queue | OPEN | depends on import ceilings measured Unit 1 (100k = chunked protocol needed) |
| TASK 22 creators-api hardening | queue | OPEN | stays PRICE_ENRICHMENT_ENABLED off; TASK 32 first |
| TASK 23 GSC/Bing runbook | queue | OPEN | sitemap 56 + robots now stable — unblocked, queue order; at scale, point GSC at the sharded INDEX once TASK 10's boundary lands, not at the single file |
| TASK 24 revenue report | queue | OPEN | needs click data (TASK 18) |
| TASK 25 deploy docs | queue | DONE-VERIFIED | RUNBOOK rewritten to hPanel truth (Unit 4, 1c531b2) |
| TASK 26 drop id from public /api/categories | queue | DONE-VERIFIED | owner prod proof + agent independent re-verification (2026-09-24, prod canary 8cfdcce): flat=true response carries ZERO id/parent_id/sort_order occurrences; fix commit ec06b80 is on origin/main. Ledger row was stale — corrected, not queued |
| TASK 27 disclosure contrast + adjacency | queue | DONE-VERIFIED | footer: Associate sentence text-white ~13.8:1 (read this session); per-CTA adjacency on wip branch landed earlier; /25 residue on non-regulatory lines only |
| TASK 28/28b/28d VPS path | queue | DONE (cancelled) | dead record kept; guards in suite |
| TASK 30 password change | queue | DONE-VERIFIED (feature) | feature live + tested; the owner ACT of changing the password is OPEN below |
| TASK 31 DB durability | queue | PARTIAL | policy+routes+tests shipped; snapshot never runs because SNAPSHOT_DIR unset. Owner: set SNAPSHOT_DIR in hPanel to a writable path outside app root; then verify /api/admin/snapshots lists a fresh file after next snapshot |
| TASK 32 price-refresh wiring | queue | OPEN | owner: set CREATORS_* + CRON_SECRET env names in hPanel (values never shared with agent) |
| POLICY PAGES (terms/returns/shipping) | queue | OPEN | owner: supply copy or retire paths; links exist nowhere; 404 by absence |
| DECISIONS 3+4 /admin discriminator poll | queue | CLOSED-OBSOLETE | canary (x-app-rev) now dates every build per-deploy; poll purpose superseded |
| BRAND BUG steps 3-4 | queue | DONE-VERIFIED | d579280 + 2411663; persistent-toast guard green; hero silent-failure class closed by P1/P2 |
| P0 archive-and-vanish | FINDINGS §952 | DONE-VERIFIED (code) | 3f32e22; prod row-count ground truth still OPEN (owner /admin Archived read) |
| P0 PROD CENSUS (how many soft-deleted on PROD) | FINDINGS §1039 | OPEN | owner: download alaya.db + -wal + -shm → node scripts/prod-db-audit.js <file> → paste output. THE remaining UNVERIFIED-FROM-REPO claim |
| P1 hero partial-PUT | FINDINGS §952 | DONE-VERIFIED | 92250f1; byte-identity + status-refusal tests in suite |
| P2 res.ok chokepoint + logout kill | FINDINGS §952 | DONE-VERIFIED | e72034d; logout verified by gated re-request with old token |
| P3 500→400 class + JSON-only | FINDINGS §952 | DONE-VERIFIED | 50e3b84; shape guard in suite |
| P4 import quartet | FINDINGS §952 | DONE-VERIFIED | 261e7e9; Unit 2 (1719ee8) superseded http-image warn → refuse, named |
| P5 /products server-render | FINDINGS §952 | DONE-VERIFIED | d071c94; owner re-measured: 20 hrefs server-side |
| Archive generalisation | FINDINGS §1049 | DONE-VERIFIED | guard 23/23; routes measured identical pre/post (products was the outlier) |
| Brand pages measurement | FINDINGS §1133 | DONE-VERIFIED | owner's 5 numbers reproduced; nippies = no entity (P8-4) |
| P8 sitemap coverage | FINDINGS §1192 | DONE-VERIFIED | 24bc36e; 51→56, owner arithmetic confirmed live twice |
| P9 journal monetisation | FINDINGS §1234 | DONE-VERIFIED | 403af03; publish gate primary, render net, 3 grandfathered named |
| CSV upload (Unit 1) | FINDINGS Units | DONE-VERIFIED | 1026916; BOM/CRLF proven, per-row outcomes, failures-as-CSV, 100k = chunked protocol named |
| Import security boundary (Unit 2) | FINDINGS Units | DONE-VERIFIED | 1719ee8; field×policy×test table in FINDINGS; hijack refused; JSON-LD sanitizer |
| Unit 4 angle F | FINDINGS §1274 | DONE-VERIFIED | middleware cost measured 5.17→5.97ms @1→100 users (~12ms @100x); snapshots: none since Sep 5 observable; RUNBOOK pm2/VPS lines rewritten |
| Unit 5 content decisions | FINDINGS §1288 | REPORTED | owner rules: fashion populate-or-nav-remove; lifestyle populate-or-delete; backfill steps named per article |
| WAVE 0.4 admin credential acts | queue Notes | OPEN | owner: rotate AUTH_SECRET in hPanel + change admin password. Status per standing rule: UNKNOWN — no probe may be presented as evidence |
| HISTORY support request | queue §SCRUB | CLOSED-UNNECESSARY | repo private blinds anonymous raw for every ref; owner ruling on record |
| 0.5 Step-10 sweep residue | queue WAVE 0.5 | DONE-VERIFIED | all named leaks gated in WAVE 0.5b; TASK 26 closed (see its row — corrected 2026-09-24, was stale OPEN) |

### OWED BY OWNER (complete list, blocking nothing executed above)
1. PROD DB ground truth: download data/alaya.db + -wal + -shm together → `node scripts/prod-db-audit.js <file>` → paste output (closes the last UNVERIFIED-FROM-REPO claim).
2. hPanel reads: startup command + heap ceiling; cache/CDN toggle (unlocks TASK 19 sequencing); SNAPSHOT_DIR env; CREATORS_*/CRON_SECRET env names.
3. AUTH_SECRET rotation + admin password change — status UNKNOWN, never assumed.
4. /admin → Archived count on prod (P0 ground truth, 30 seconds in the browser).
5. Content rulings: fashion nav, lifestyle entity, TASK 17b host-credential rotation, policy-page copy or retirement, TASK 15 article edit, TASK 17 slug renaming, TASK 21/22/24 sequencing.
6. Editorial backfill of the three grandfathered articles via the live picker (Unit 5 steps).

## SCALE RULING row (cache-ceiling consequence, owner directive 2026-09-23)
- [x] Scale arithmetic as numbers: origin render p50 15 ms (home) / 7 ms (/products) isolated on the same tree (9589dfc) at loopback; capacity table by plan CPU (1 core ~66-143 rps; pageviews/day 2.8M-11.4M); 10x traffic = single-digit % of a core, 100x = 20-40% at current catalogue, 100x + 100k catalogue = first real ceiling (RAM). FINDINGS-BATCH2.md SCALE RULING section.
- [x] Verdict stated plainly: "millions of users" = NO under this configuration as a steady state (finite shared-process RAM + zero CDN absorption while every response is DYNAMIC; render speed is NOT the problem). Heap truth: only in-repo figure is ecosystem.config.cjs LEGACY 200 MB (dead pm2 record); LIVE launch command + heap = NOT VERIFIABLE FROM REPO — owner hPanel read stands.
- [x] Host-side fix sequence with observables per step (cache toggle -> TTL -> honor-origin; acceptance test: second anonymous fetch of / = x-hcdn-cache-status: HIT); plan-not-exposing-it is named as the honest alternative outcome. App's own no-store NOT touched (ruling 3 respected; local-vs-prod same-binary proof repeated at 9589dfc).
- [x] OWNER-VERIFY.md section 0 added as the first reader-facing check: the two-header cache check, DYNAMIC vs HIT meaning, commit 9589dfc.

## CACHE ACCEPTANCE row (owner toggled hPanel 2026-09-23)
- [x] Acceptance test run as specified (fetch / twice -> second must be x-hcdn-cache-status: HIT): FAILED for HTML — / remains DYNAMIC after toggles; decisive origin-vs-prod table in FINDINGS-BATCH2.md (origin same-binary emits the cacheable family; prod edge rewrites to no-store, title-case signature absent from origin).
- [x] What the toggles changed (measured): x-hcdn-request-id + x-hcdn-upstream-rt appeared; statics + /robots.txt moved DYNAMIC -> MISS (edge now attempts to cache; cannot store because it rewrites Cache-Control to no-store). Transient 307/504s during toggle application, resolved <1 min, then 10/10 x 200.
- [x] Verdict: remaining blocker is ONE edge behaviour (hcdn Cache-Control rewrite). "Honor origin" is demonstrably not honoured. Owner next: find the server-level setting that stops the rewrite and re-run the acceptance test, or accept plan limit (upgrade / fronting cache tier). No repo-side change remains; middleware untouched per ruling 3.

- [x] PLAN LIMIT SETTLED (owner ruling 2026-09-23): the hcdn Cache-Control rewrite is closed as a plan-level behaviour — no repo work remains, app policy proven correct same-binary twice. Handoff: paste-ready support ticket recorded verbatim in FINDINGS-BATCH2.md (PLAN LIMIT section). Re-open ONLY on vendor response: re-run the two-fetch acceptance test from OWNER-VERIFY.md section 0.

## TASK 7 row (2026-09-23)
- [x] TASK 7 canonical + meta — DONE-VERIFIED: eb4e07a, canary-proven (poll 3), prod-proven on 9 routes incl. query-variant collapse; guard canonical-meta.guard.test.ts 5/5 red-first. Ledger "TASK 7 | OPEN" row above is superseded by this line.

## TASK 8 row (2026-09-23)
- [x] TASK 8 og + og:image — DONE-VERIFIED: c278862, canary-proven (poll 2), prod-proven (product og=5/og:image=1 with real image; home og=4/og:image=0 correctly gated). Ledger "TASK 8 | PARTIAL" row above is superseded. Owner action to unlock index og:image: drop one file at public/images/og-default.jpg. MISSING per class (prod): brand logo, collection cover_image, article featured_image — populate via editor to light those share images.

## TASK 15 row (2026-09-23)
- [x] TASK 15 — DONE-VERIFIED: bb33b18, canary-proven (poll 2); BEFORE/AFTER prod lists in FINDINGS (1 experiential stripped, 4 judgment titles verified backed by rendered opinion basis, 15 neutral unchanged); guard 5/5 red-first; prod rows untouched (emission-level only). Owner content checklist for ever making "Honest Review" emittable: five basis fields per row (test_period, test_method, reviewer_name, reviewer_date, verdict) — fill from admin during import; no new system.

## TASK 18 rows (2026-09-24)
- [x] TASK 18 unit 1 — durable click transport — DONE-VERIFIED: bf2fc2c, canary-proven (poll 5). New src/lib/click-beacon.ts: sendBeacon primary (Blob application/json), image-ping fallback on missing/throw/false, injectable primitives so the unload race is testable in node. GET /api/clicks added as the ping sink (204 no-body, silent telemetry, shares the recordClick core with POST; POST behaviour unchanged). Both click sites (DestinationSelector, CtaLink) rewired to the transport; the guard enforces the transport is the ONLY /api/clicks caller. Anchors stay DIRECT amazon URLs, rel="noopener noreferrer nofollow sponsored" preserved; NO price/rating/review fields can enter the analytics tables; the ip_hash column stays EMPTY (guard-pinned). Guard task18-click-durability.guard.test.ts 9/9 (red 7/9 pre-fix), incl. a row-on-disk proof through the fallback path against a hermetic DB.
- [x] TASK 18 unit 2 — the read path — DONE-VERIFIED: b0e6782, canary-proven (poll 5). /admin/analytics now carries the "What's earning (last 30 days, UTC)" panel: top earning products with US/IN split, pages that send clicks, clicks by hour (UTC), by store and by device. API adds the allow-listed `earning` block (aggregate-only; guard asserts no price/rating/review/visitor fields and the 401 gate). Answers: which PRODUCT earns, which PAGE, which TIME OF DAY, which STORE/DEVICE. NOT IMPLEMENTED: which REFERRER earns — the referrer column is never populated; proposed payload change waits on the owner's privacy-policy ruling (no silent tracking-field additions).
- [x] TASK 18 privacy posture — REPORTED: NO visitor-level identifier is stored, client or server (no cookie, no fingerprint, no IP, no ip_hash write). Data kept: product id, destination type, store, source page, device class, truncated UA, geo country (header/MaxMind chain, stored as country code). The prod /privacy-policy page (read live, canary b0e6782) is still the bare template and does NOT mention click analytics — owner must paste the proposed wording below; not added silently per ruling.
- [x] TASK 18 unit 3 — click-data integrity — DONE-VERIFIED: f0e5863, canary-proven (poll 4). GET/POST /api/clicks took no credentials, so the panel was writable by anyone who could type a URL. Defence (bad input = DROPPED event, never an error; 204 contract intact): (1) SHAPE — only events this site actually produces land: known PUBLISHED product or active affiliate_links id, on a source page the site can actually serve (/product /compare /journal /collection /brand slug existence-checked, static routes allow-listed); everything else counted in click_rejections (unknown-product / unpublished-product / unknown-link / unknown-source-page / missing-target). (2) BOUND — fixed-window per-client rate limit 5 events/60s on a salted sha256(IP+UA+AUTH_SECRET) key; the key is NOT reversible, is never written to the event tables, and its window state lives ≤60s. (3) RETENTION — 180 days, purgeExpiredClickData() in src/lib/click-integrity.ts (events + rejections + rate rows). MEASURED (owner's protocol): 1 legitimate event → row lands, panel shows it; 500 events from one client → 5 landed, 495 counted rejections, landed+rejected=500, PANEL SHOWS 7 == raw rows, NOT 500 — the defence works. GUARD: task18-event-integrity.test.ts 13/13 (red-first 13/17). HONEST CEILING (ledger line, owner ruling 4): beacon counts carry NO bot filtering — a distributed writer can still inflate counts within per-client bounds; counts are a DIRECTIONAL SIGNAL, NOT A BILL. Never read a spike as demand.
- [x] TASK 18 unit 3 privacy statement — REPORTED FOR APPROVAL (nothing published by the agent): identifier written for rate-limiting = salted SHA-256 of IP+user-agent (server-secret salt, non-reversible, stored ONLY as click_rejections.client_hash / click_rate_limits.client_hash, rejection rows purged after 180 days, rate rows expire in ≤60 seconds). NO cookie, IP, fingerprint or visitor id is stored anywhere; event rows carry product/link id, destination, store, source page, device class, truncated UA, country. PROPOSED PRIVACY-PAGE SENTENCE (owner approval required before it goes live): "When you click a shopping link, we record that the click happened — the product, the page you clicked from, and your general region (country). We do not store your IP address, any cookie, or any identifier that could identify you. To prevent abuse, a one-way scrambled summary of your request is kept for at most 60 seconds, and summary abuse counters are deleted within 180 days. Click data is deleted after 180 days."

## TASK 18 unit 4 rows (2026-09-24)
- [x] TASK 18 unit 4 — self-triggering maintenance — DONE-VERIFIED (code + hermetic measurement): bd4aff7, pushed, canary UNDEPLOYED at last read (prod held 8cfdcce through ~50 min of polling — deploy pipeline stalled owner-side; re-verify with OWNER-VERIFY section 0). Retention expiry now self-triggers at most once per day from BOTH ruled call sites (admin analytics read, post-auth; clicks insert path), marker-guarded in the click_maintenance table so it cannot thrash; measured: expired record disappears on the next opportunistic run, panel stays correct across the run, second same-day trigger does nothing, new day runs again. SNAPSHOT TWIN: src/lib/snapshot-opp.ts — dormant since Sep 5 because SNAPSHOT_DIR unset and nothing scheduled; now the same once-per-day opportunist with the owner's verbatim semantics: unset SNAPSHOT_DIR = logged NO-OP (reason 'disabled'), never a failure, until the owner sets it; when set, first trigger of the day takes the VACUUM INTO snapshot, second same-day trigger is a no-op, policy refusals do not stamp the marker. Guard task18-opportunistic-maintenance.test.ts 12/12, red-first 11/11. Suite 59/59, 477 passed at bd4aff7; tsc clean.
- [x] TASK 26 ledger correction — DONE (owner prod proof accepted + independently re-verified by agent): flat=true on prod carries zero id/parent_id/sort_order; fix commit ec06b80 is on origin/main. The OPEN ledger row was stale; corrected this commit. No phantom queue entry.
- [ ] TASK 18 unit 5 — storage inventory + cookie/banner copy — REPORTED, AWAITING TWO OWNER DECISIONS (inventory complete, grep-verified src/):
      COOKIE: exactly ONE cookie is written, code path src/app/api/auth/login/route.ts line 110 (response.cookies.set('auth_token', …) — httpOnly, secure in production, sameSite=lax, maxAge 7 days, path /); cleared on logout (route line 40, maxAge 0) and on password change (change-password route line 74). No other Set-Cookie anywhere in src/. BROWSER STORAGE: localStorage 'auth_token' (src/lib/admin-auth-context.tsx — the ADMIN's own token copy for Authorization headers, admin-only surface); localStorage 'cookie-consent' (CookieConsent.tsx — records that the visitor clicked Accept). sessionStorage / indexedDB / document.cookie: ZERO writes. Server-side analytics: search_logs (query + result count, from /api/search), affiliate_clicks/amazon_clicks/click_rejections (TASK 18, no identifiers). page_views table EXISTS in schema but has NO writer — dead table.
      CONTRADICTION RESOLVED AS FACTS: the cookie banner's claim "we use cookies … analyze site traffic" governs NOTHING — the banner controls no cookie, no analytics, no tracker; clicking Accept writes only the consent record itself. The only traffic-analysis inputs on a visitor are the anonymous click beacons and search_logs, neither of which is a cookie. Boilerplate that overstates tracking = the compliance defect, per owner ruling.
      DECISION 1 (banner): (a) REMOVE the banner (no cookies to consent to for visitors), or (b) REWIRE the wording to name the real, cookieless click counting ("We count outbound clicks anonymously — no cookies, no identifiers") and keep Accept as pure consent-bookkeeping. Owner rules; no UI deleted without sign-off.
      DECISION 2 (copy): the owner's AMENDED click-tracking sentence was referenced but NOT included in the message ("approved as amended"). Per the standing rule (never invent policy copy), the agent is waiting for the amended text before writing it into the privacy/cookie pages. On receipt: privacy-policy page gets the amended sentence + one accurate session-cookie line ("When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out.") — visitors get no cookies; cookie-policy page gets matching text. Nothing about returns, shipping or price accuracy will be written (owner-authored only).
- [x] TASK 18 unit 5 — storage inventory → banner removed + policy copy published — DONE-VERIFIED: c791187, canary-proven (poll 4), prod-verified live. Owner decisions executed as ruled: (1) BANNER REMOVED — CookieConsent.tsx deleted and unmounted; its "we use cookies … analyze site traffic" claim governed nothing (inventory: exactly ONE cookie exists, auth_token, set only by admin login route line 110, 7-day maxAge, httpOnly+secure+lax; localStorage auth_token = admin-only token copy; localStorage cookie-consent = the banner's own record; zero sessionStorage/indexedDB/document.cookie writes; page_views table has no writer). (2) COPY PUBLISHED — the owner-pasted paragraphs (Click data / Cookies / Affiliate links) appear VERBATIM on live /privacy-policy and /cookie-policy, plus the session-cookie line; delivered by a template-only refresh in seedPages (updates a row ONLY while it still carries the exact old template text — owner-edited rows untouchable, guard-tested; runs every boot so prod rows received it; idempotent). Nothing about returns/shipping/price accuracy authored (guard asserts). PROD PROOF at c791187: banner string on homepage = 0; Set-Cookie on anonymous load = 0; click-data sentence on /privacy-policy = 1 with Click data/Cookies/Affiliate links sections; /cookie-policy carries the same disclosure. Guard privacy-copy-banner.test.ts 6/6 (red-first 4/5). Suite 60/60, 483 passed; tsc clean.
- [x] Unit 2.5 — /admin loading.tsx — DONE-VERIFIED: 6e6ee79, canary-proven (poll 4), suite 61/61 (485 passed). One file, skeletons only, zero data fetching (guard bans adminFetch/writeAdmin/fetch/useEffect in any admin loading boundary), no caching/auth behaviour change. OWNER CORRECTION HELD — effect stated as perceived paint only; FALSIFICATION RESULT (measured post-ship, same protocol as baseline): prefetch payload 322 B → 7,031 B (now carries the skeleton boundary, grep-confirmed: skeleton=1, page data=0), click-time nav 6,526 B → 8,075 B. THE CLICK-TIME REQUEST STILL PULLS THE PAGE PAYLOAD: the network saving on navigation is ZERO — the win is that hover-prefetch now caches the skeleton so the click paints instantly (no blank frame) while the data fetch runs as before. Transferred-byte credit belongs to units 2 and 3, which are unchanged in scope and next in order. The multi-second lever remains the owner's immutable-caching ticket to Hostinger (vendor item, unchanged).
- [ ] Unit 2 (approved, next): cache /api/auth/me in sessionStorage with background revalidate — ~120-130 ms saved per full admin load. PRE-GATE: owner is measuring authenticated admin data calls from the browser; if any authenticated call is materially slower than the 110-130 ms floor, diagnose that before shipping 2 or 3.
- [ ] Unit 3 (approved, after 2): short-TTL (30-60 s) cache for admin list reads (products/analytics/categories) — ~120-250 ms saved on repeat navigation. Same pre-gate applies.
- [x] Owner browser numbers received (2026-09-24): RTT floor on the OWNER's connection is 38-83 ms per request (not the 110-130 ms edge-side figure; the earlier 380-520 ms was a cold out-of-India measurement, retracted). One /admin/products→Edit click, all 200s, zero document requests — NAVIGATION CENSUS CONFIRMED: the admin is fully client-side routed; every felt second is fetches, not documents. Raw: products?page=1&limit=20 ×2 (38+69 ms), categories?flat&admin ×2 (83+50), brands ×2 (129+164), products/<uuid> ×3 (55+81+136), _rsc for the same uuid ×2 (40+47), ~15 row-level _rsc prefetches (40-80 each).
- [x] DUPLICATE CENSUS (code-proven fetch sites, one per resource — no component fetches the same resource twice directly): products list → admin/products/page.tsx:52-56 (single site); categories+brands → ProductEditor.tsx:42-43 (single site); products/<uuid> → ProductEditor.tsx:46 (single site). StrictMode double-invoke EXCLUDED in prod (React gates it to dev; Next 16's reactStrictMode default-true is a no-op in prod bundles). No Service Worker, no retry wrapper. Therefore every duplicate is a MOUNT/EFFECT re-fire of a single-fetch component; naming the exact remount trigger is the next pass's red-first experiment (instrumented adminFetch counter test). Duplicated wall-clock on ONE click: ~612 ms of 893 ms pasted (brands 293 + uuid 272 + categories 133 + list 107; _rsc pair 87 = expected prefetch+nav, not waste).
- [ ] NEXT UNIT (red-first, diagnosis by experiment): instrumented-request-count test naming the remount trigger, then the fix (single-flight fetch or per-resource store). Expected saving on the owner's vantage: up to ~612 ms/click minus the one legitimate copy of each call — the largest code-side item.
- [ ] PREFETCH VOLUME (finding 2): ~15 row-level _rsc prefetches per click at 40-80 ms browser-side each; server-side each is a render on the single shared core. MEASURED origin cost per RSC render: upstream-rt 4-28 ms (list pages ~14-23 ms). One click's prefetch burst ≈ 15 × ~15 ms ≈ 225 ms of serialized origin work competing with the interactive call on 1 core. Recommendation: prefetch={false} on admin TABLE ROW links (name+Edit at products/page.tsx:211,235 — same href, so sidebar items keep prefetch) — smaller and safer than any cache; expected ~100-200 ms origin headroom per click, zero UX cost (row targets are single-visit deep links). Not shipped: measurement pass only.
- [x] RE-RANKED UNITS (owner's vantage, 38-83 ms/request): (1) duplicate elimination ~600 ms/click; (2) prefetch control on table rows ~100-200 ms origin per click; (3) unit 3 list-TTL ~40-80 ms/repeat nav (was 120-250 — owner RTT halves it); (4) unit 2 /api/auth/me cache ~40-60 ms/full load (was 120-130) — MARGINAL, ship last or fold into 3; acceptable to drop if the authenticated-call paste shows no /api/auth/me latency. (5) HOSTINGER immutable-caching ticket unchanged — still the only first-load lever, owner's to send.

## INCIDENT 2026-09-24 rows (production catalogue empty)
- [x] INCIDENT CAUSE — CODE-PROVEN, evidence only: every row was soft-deleted through the app's own admin surface. The ONLY writers of products.deleted_at in the entire tree are src/app/api/admin/products/[id]/route.ts DELETE (line ~227: `UPDATE products SET deleted_at = datetime('now'), status = 'archived'`) — reached ONLY from the admin products list (single-row confirm, or the handleBulkDelete loop, admin/products/page.tsx:76) — and the restore route (the undo). NO commit in the last 48h (bf2fc2c..77491fc) touches product status/deleted_at; no script (fix-amazon-links.js writes status by slug for 4+4 named slugs, never deleted_at; update-live-content.js writes affiliate URLs only); no migration/seed/importer/snapshot path can archive (seed-demo.ts inserts 'published', import is insert-only, snapshots write FILES, no restore-from-file path exists). The operator's panel "0 archived, 20 NOT archived — Product not found" is the SIGNATURE of a second bulk archive attempt over rows already soft-deleted (DELETE answers 404 'Product not found' for deleted_at IS NOT NULL rows, [id]/route.ts:225) — it is the record of the incident, not the cause. The import was NOT the archiver: the importer emits 'Unknown category/brand' or insert errors, never 'Product not found'.
- [x] INCIDENT UNIT 1 — guards + restore path + price fix — DONE (this commit, pre-canary): (1) catalogue-health `counts` on EVERY admin list response (per-status alive tallies + archivedDeleted pile, filter-independent, server-side); (2) persistent admin alarm when published === 0 (data-testid=catalogue-empty-warning, role=alert) — an empty catalogue can never again be quiet in the admin; (3) bulk-archive confirm now NAMES the row count via admin-products-display.ts (confirmBulkArchiveMessage/bulkConfirmState) and refuses an empty selection; (4) POST /api/admin/products/bulk-restore — restores EVERY deleted_at IS NOT NULL row to its pre-archive status (published→published, everything else→draft, never silently live), reports restored count + per-row list + per-status tally + remaining; IDEMPOTENT; NOT RUN, not scheduled, not wired to any auto action — the operator restores by hand and reads the report first; (5) price cell: stored 0 renders 'no price' (was '$0.00'), null/undefined renders '—', positive renders $x.xx — a stored zero and an absent value are distinct, and NEITHER is ever presented as an Amazon price. Guard catalogue-visibility-incident.guard.test.ts 14/14 (RED 10/14 pre-fix: counts block, confirm helpers, bulk-restore route, price formatter all absent; the 4 evidence-table tests passed pre-fix, proving the visibility contract held). Evidence table (same query the page and API share, products-page-data.ts): visible = status 'published' AND deleted_at IS NULL; hidden by status = draft/in_review/ready/archived/out_of_stock/expired; hidden by soft-delete = any status with deleted_at IS NOT NULL. Suite 62/62, 499 passed; tsc clean.
- [x] INCIDENT UNIT 2 — the import key — DONE (this commit, pre-canary): the importer gains a STABLE EXTERNAL KEY and an explicit title fallback, per the owner ruling "accept ASIN where present; title fallback only with an explicit ambiguity report, never silently". (1) `asin` column ( India/global key; `india_asin`/`us_asin` remain accepted aliases; both-present = named error). (2) ASIN match against an ALIVE row UPDATES it in place (slug never changed, absent CSV columns keep stored values, status only changes when the row carries a status cell, outcome names the match: "matched existing product … by asin …"). Response now reports imported/updated/created/failed separately. (3) ASIN match against a SOFT-DELETED row = named REFUSAL (never silently resurrected — restore is the admin's explicit action). (4) Two rows claiming one ASIN = named error on BOTH (post-pass; identity is never file-order). (5) Title fallback (no asin): normalized-title match = named refusal — with an asin it is an AMBIGUITY error, without one it is a duplicate refusal naming the existing slug; no match = create as before. This SUPERSEDES the P4 warned-re-suffix contract (slug-2 with a warning) — the re-suffix minted near-duplicate pages; product-import-rulings + import-upload-contract tests updated to the new ruling with the supersession recorded in place. (6) `slug` column: a slug diverging from the name's slugify = named refusal. Guard incident-import-key.guard.test.ts 11/11 (RED 11/11 pre-fix). Suite 63/63, 511 passed; tsc clean. OPERATOR NOTE: with this unit, a scraped file of ASINs+titles can UPDATE every existing row by ASIN (after restore brings rows back) and correctly REFUSES to mint near-duplicates; before this unit the honest answer was "nothing — the contract required a slug" (see FINDINGS-BATCH2).
- [x] INCIDENT 2026-09-24 — CLOSED-VERIFIED (owner-measured on prod, canary f021177, raw): sitemap.xml 56 URLs / 20 product entries (was 14 / 0); /product/muji-aroma-diffuser 200, /product/le-creuset-dutch-oven 200, /product/away-carry-on 200 (were 404); api/products 20 products, pagination total 20 (was 0/0). All 20 rows returned to published+alive — every archived row's stored status was 'published', so the restore path republished the whole catalogue. Agent never touched prod data; restoration was operator-executed. RESIDUAL (data quality, not an incident): stored 0 prices now render "no price" in the admin (honest); repopulating real prices is a data-entry pass the INCIDENT UNIT 2 import contract was built for — a scraped CSV with the asin column updates each row in place without minting near-duplicates.
- [x] DELETION-SEMANTICS 2026-09-24 (owner ruling, items 1-7): the other half of delete. RED 23/25 pasted pre-fix (purge-semantics.guard.test.ts, 25 tests, one per owner surface). Shipped: (1) LABELS — admin filter/copy "Recycle bin", never "deleted"; list response carries recycle{label,restorable,count}. (2) PURGE — lib/product-purge.ts: explicit-ids-only (every all/wildcard form refused pre-read; nonexistent ids refuse WHOLE), snapshot backup gate (refuses while no snapshot in 24h; message names SNAPSHOT_DIR), article-reference refusal naming title+slug via markers+related+hrefs (purge-references.ts reuses extractAllReferences), transaction aggregates clicks (affiliate_clicks+amazon_clicks) into tombstone purged_products{product_id,slug,purged_at,clicks} then deletes click rows + product row + affiliate_links; media files removed post-commit under traversal guard; slug reserved forever (getPurgedSlug). (3) 410 AT ORIGINAL URL — middleware intercepts /product/<tombstoned-slug>, rewrite (never redirect) to /product/<slug>/gone rendering 410 + noindex + no-store; gone route 404-falls-through for non-tombstones. (4) SURFACES — beacon rejects purged id as unknown-product; admin create refuses tombstoned slug ("can never be reused"); renderer strips tombstoned markers (no card, no orphan); page-data/journal/sitemap query live rows only (evidence by construction). (5) SWEEP — maybePurgeExpiredRecycleBin, once-a-day marker (recyclebin_expiry), RESTORE_WINDOW_DAYS=30 default proposed, goes through the SAME core (gate + conflict refusal included), retried next day on refusal. Nothing purged on prod; nothing scheduled; no UI button (only a deliberate POST /api/admin/products/purge can purge — verified no mis-click path). Tests 64/64 suites 536 passed, tsc clean, build marker 7ccb1f3.
- [x] DELETION-RULINGS-410-PATH 2026-09-25 (completion of R4 — the strand the dead session left): the working tree held the REAL 410 hardening uncommitted — next.config.mjs skipTrailingSlashRedirect (Next's built-in trailing-slash 308 fired BEFORE middleware, so /product/<purged-slug>/ redirected instead of Gone) — recovered, not rewritten. Middleware companion NARROWED before landing: the stranded version exempted ALL product paths from the 308 (live products would have served 200 at both slash forms); shipped version re-issues the identical 308 for every slashed URL EXCEPT a tombstoned slug, which falls through to the 410 rewrite — redirect target built on nextUrl.origin (request.url is absent on the guard suite's request doubles). Harness scripts/scratch-410-matrix.cjs hardened against cross-wired evidence: port-occupancy guard (run 2 had silently curled run 1's ORPHANED server — Windows server.kill() is a no-op on the shell-spawned tree; taskkill /T /F now), purge-success assertion (404 ⇒ refuse to report), tombstone verification (410s must be tombstone-backed), teardown kills the tree before rm. Scratch proof (real next start + real purge API): plain/trailing-slash/upper-case/percent-encoded/query all 410 + x-middleware-rewrite + noindex + no-store; never-existed plain 404, slashed 308; body links /products, zero purged-product fragments, no Link header; tombstone rows == [p-410]. Tests 65/65 suites 561 passed, tsc clean, build marker (pre-commit) 9ae46d7.
- [x] IMPORT-BATCH-YIELD 2026-09-25 (UNIT I item 7 — import during live traffic): the batch loop was SYNCHRONOUS across slices — each slice's transaction is one long synchronous block and nothing handed the event loop back between them, so a batch froze every concurrent visitor request for the batch's whole wall time. RED-FIRST: a background ticker counts event-loop turns DURING a 4-slice batch — 1 turn (raw: BATCH-YIELD chunks=4 eventLoopTurnsDuringBatch=1, message "EVENT-LOOP FREEZE … every public request queues behind it"), pinned in import-batch.guard.test.ts. FIX: an awaited setImmediate between applied slices (never before the first — zero added latency to a single-slice batch). GREEN: same ticker reads 4 turns — one per inter-slice boundary. TRAFFIC MEASURED (scratch test, deleted after capture, test env, 20k-product catalogue, 60 public /products server renders idle vs during a 6,000-row 3-slice batch): idle p50=11ms p95=15ms; during-batch p50=13ms p95=28ms (degradation ×1.18 / ×1.87) with 2/60 renders completing DURING the batch window; repeat run p50=12ms p95=21ms (×1.09 / ×1.40), 2/60 again. HONEST FINDING carried from the first (pre-yield) measurement: rendersCompletedDuringBatch was 0/60 — the batch was fully synchronous and the "during" latencies were measured AFTER it; the yield contract exists because that first measurement exposed the freeze rather than tolerance under load. Post-yield the loop is shared: sub-2x p95 degradation at the measured catalogue while a batch runs, and a slice boundary every ~700ms hands the loop back. Batch RSS flatness re-confirmed post-yield: +8.7 MiB peak over baseline at 3 slices.
- [x] IMPORT-FLATNESS-PROD-CHUNK 2026-09-25 (UNIT I item 4 — flatness at the PRODUCTION chunk size, peak RSS beside the 61.3 MiB single-shot): scratch measurement (test env, 20k-product catalogue, real gc, scaffold deleted after capture). LIVE REPRODUCTION of the Unit G configuration in the same process first: 5,000-row single-shot on the 20k catalogue retained +55.9 MiB over baseline (Unit G's measured PEAK was +61.3; this is the post-GC retained figure — same phenomenon, different sampling point, both pasted). Then 20,000 rows through ?batch=1 at 6,600-row slices — the production safe chunk for 256 MiB / 20k (owner-table cell), 4 slices: retained +139.4 MiB total. FLATNESS PROVEN retained-vs-retained: delivering 4x the rows retained only 83.5 MiB ABOVE what the 5k single-shot retained — under one chunk's projection (105.0 MiB at 6,600 rows/20k cat), not three extra chunks; chunking sheds slice data as designed. HONEST RED PASTED: the first formulation pinned a ratio (batch/single ≤ 1.5x) and FAILED at 2.50x — ratio was the wrong measurement model because the single-shot's own ratchet + catalogue elevation inflates the denominator; re-pinned on the additive model (batch − single ≤ 90 MiB) and re-run green. Raw: baseline 150.9 → single-shot 206.8 (+55.9) → batch 290.7 (+139.8, first run) / 207.3 → 290.8 (repeat, deterministic within 0.5 MiB).
- [x] IMAGE-PROVENANCE-AUDIT 2026-09-26 (UNIT J items 1+3 — "origin test on every file under public/images … use the format and the naming conventions as evidence, not guesswork"): full table in FINDINGS-IMAGE-PROVENANCE.md (69 files: hash + dimensions + EXIF + Make/Model + verdict). TALLY: 2 camera-original (weekend-essentials.jpg = iPhone 15 Pro + Lightroom iOS + DateTimeOriginal 2025:07:15; fragrance.jpg = Fujifilm X-T4), 4 third-party-STOCK by their own metadata (computers/gifts/lifestyle-wellness carry Dreamstime copyright EXIF; desk-office carries a Kaboompics artist tag), 63 SUSPECT — no camera identity, no recorded source, treated as suspect per the owner's rule, NEVER clean. STRUCTURAL EVIDENCE named: 29 files at exactly 1408×768 (the SDXL/GenAI bucket) across unrelated subjects; 2 files are WEBP bytes wearing .jpg names (haircare, aesop-hand-balm); muji-humidifier.jpg (2000×2000 listing-square) carries only a 74-byte EXIF stub — stripped, unverifiable. DUPLICATE: og-default.jpg is BYTE-IDENTICAL to muji-aroma-diffuser.jpg (0afece58…) — the minted card is a straight copy of a product image. ITEM 3 — BYTE-IDENTITY AUDIT: scripts/audit-image-provenance.mjs, MANUAL BY CHOICE AND THE CHOICE IS STATED: the comparison needs the bytes behind Amazon image URLs, bytes need network, and jest tests here are hermetic/offline — a fetching test would flake on the CDN and phone home from CI. The script sweeps products.primary_image + gallery_images + product_images + media.url for remote URLs, filters Amazon hosts, fetches, and compares by SHA-256 (a re-encode is NOT flagged; only equality is). RUN RESULT: 0 Amazon image URLs are stored anywhere (all 20 live rows carry site-local paths; product_images empty; media has no product rows) — the byte-identity exposure is ZERO by construction, and the BREACH path is PROVEN, not assumed: a local fixture serving muji-humidifier.jpg bytes produced "BREACH … byte-identical … replace the file" with exit 1 semantics; the clean state exits 0. Re-run on demand with listing URLs as arguments any time a suspicion exists.
- [x] IMAGE-PROVENANCE 2026-09-26 (UNIT J item 2 — owner: "an imported or uploaded product image must carry a recorded source … an image with no recorded source is flagged UNVERIFIED rather than blocked, because blocking would stop the owner working"): products.image_source + media.source columns (schema migration, '' default = UNVERIFIED); normalizeImageSource in src/lib/image-provenance.tsx is the ONE validator — owner-photographed / owner-generated / supplier-permissioned are the only lawful values, case-insensitive, and ANYTHING else ("scraped-from-the-listing", junk, empty) normalizes to '' so a false claim can never become provenance. Wired at EVERY write path: product CREATE and PUT (explicit source recorded, absent key keeps stored value, junk normalizes away), /api/upload (source rides the form; media row records it; response returns it), CSV import (image_source is a parser column; junk → '' at the door; import-apply maps it on create AND update). UI: ProvenanceBanner renders at the TOP of every editor session — red UNVERIFIED block naming the three remedies when an image has no source, green confirmation when recorded (render-tested with real renderToStaticMarkup, not a string assert); the Media tab gains the source selector with the explicit "UNVERIFIED — no source recorded" default; the admin list carries an IMG UNVERIFIED chip on imageless-provenance rows (never hides the product). Red-first: all 8 assertions failed against the pre-change tree for the RIGHT reasons (undefined column, missing module, missing markup — raw run pasted); green after. One honest fix en route: banner lives in image-provenance.tsx (JSX) — the first .ts file could not hold it. Stated boundary: UNVERIFIED is advisory by owner design; publish blockers unchanged (the owner may yet rule it a blocker — that would be a NEW decision). Tests 76 suites 613 passed, tsc clean (the one red = build-marker staleness pending rebuild).
- [x] IMPORT-LEAK 2026-09-25 (UNIT I item 3 — owner: "prove the route does not leak across batch slices — or that it leaks"): ten-plus slices and THREE consecutive imports in ONE process — three 1,000-row batch imports of 10 slices each (30 slices total), same DB handle throughout so the per-handle statement cache is exercised as designed. RSS sampled after each import, pasted: baseline 140.3 MiB → post-import 148.9 (+8.6) → 151.1 (+10.8) → 158.0 (+17.7). The guard asserts growth does NOT compound: growth₂₃ ≤ growth₁₂ + 8 MiB slack (a per-import leak makes g23 exceed g12 by the leak size every cycle; measured +2.2 then +6.9 — plateau, not compounding; the one-time elevation is the statement cache plus V8's ratchet). GC had to be REAL: jest workers hide global.gc, so the guard mints it via v8.setFlagsFromString('--expose_gc') + a fresh V8 context — the same call the prod route makes between slices. Honest red en route: the first run measured +9.5 MiB growth against an 8 MiB slack with gc ABSENT — that was gc absence polluting the measurement, not a leak; with real gc the same workload passes twice consecutively. Guard: import-leak.guard.test.ts (permanent).
- [x] SAFECHUNK-BASELINE 2026-09-25 (owner's 256/512 table verified — 20k fits at 240, 50k REFUSED at 282, 100k REFUSED at 323, all fit at 512 — and the check exposed a defect in my own shipped code, same false-confidence class as Unit G): safeChunkSize was BASELINE-BLIND — it inverted the projection as if the whole budget belonged to the import. At 256 MiB / 50k catalogue it advertised ~17,700 rows while the gate itself would refuse that file (150.5 + 255.6 = 406 > 256). Fix: safeChunkSize(cat, budget, baselineMiB) subtracts the LIVE serving baseline before inverting — at 256: 20k ⇒ ~6,600, 50k ⇒ ~2,300, 100k ⇒ 0 (baseline + maps alone breach the budget; the UI says raise the limit, not a chunk that does not exist); at 512: 32,900/28,500/21,400. Red-first: the new self-consistency assertion ("a file AT the advertised chunk must pass the gate") failed 17,700 > 2,600 against the old formula (raw pasted); green after, including the owner-table cells pinned (512 ⇒ all three catalogues ≥ their ruled chunks). Tests 73/73 suites 599 passed, tsc clean.
- [x] IMPORT-BATCH-OPERATIONAL 2026-09-25 (UNIT H — "make the memory verdict operational rather than advisory"): (1) SAFE CHUNK SURFACED — safeChunkSize(cat, budget) inverts the fitted projection (budget/margin − catalogue term − tx floor ÷ per-row cost, floored to 100-row steps; 0 = the maps alone breach the budget); printed in every 413 with safeChunk field, in the preview payload, and above Apply in the UI ("Safe chunk size for the current catalogue: ~N rows") — the owner never does the arithmetic. At 100k cat ≈ 2,000 rows; at 20k the ruled 5,000 stands. UI guard extended (7 assertions, red-first at 6/7). (2) SERVER-SIDE BATCH — ?batch=1 on a file exceeding the safe chunk: the route slices it, applies ONE slice per transaction (same decision core), evaluates the per-slice budget gate each time (over-budget mid-batch ⇒ 413 naming nextChunk for resume), reports per-chunk {index, rows, imported, updated, failed, rows_out} progress, drops slice references + GCs BETWEEN slices (never two chunks in memory), and ?resumeFrom=N skips landed slices (proven: re-running a fully-landed file with resumeFrom=1 imports nothing new — count unchanged). FLATNESS MEASURED, not code-read: 300 rows / 3 slices × 100 (test-hook slice size IMPORT_BATCH_SLICE_ROWS, never set in prod) peaked at +6.0 MiB over baseline — a single chunk's worth, not 300 rows (raw: baseline 153.7 → postBatch 159.7). Red-first 3/3 vs pre-change route (raw pasted). Honest red en route: ASIN space collided across batch tests (shared B0BTCH prefix turned creates into updates) — per-test ASIN prefixes; and the batch branch originally keyed only on safeChunk (60k rows in tests) — a test-hook slice now engages the branch deterministically. (3) CAPACITY LINE — CONDITIONAL ON IMPORT_MEM_BUDGET_MIB (rewritten Unit I 2026-09-25 from the absolute "~100k importable at 2,000-row chunks" line, which read like a property of the hosting; capacity is a FUNCTION of the budget the owner sets). With the live serving baseline at ~150 MiB, safeChunkSize at the three catalogues the owner tracks — chunk per submission, then the gate total that chunk projects: at 256 MiB — 20k ⇒ ~6,600 rows (255.0), 50k ⇒ ~2,300 (255.2), 100k ⇒ NO CHUNK FITS (baseline + the maps alone breach the budget before the first row; the measured point behind the catalogue term is Unit G's +126.8 MiB at 2k rows/100k); at 512 MiB — 20k ⇒ ~32,900 (511.9), 50k ⇒ ~28,500 (511.0), 100k ⇒ ~21,400 (511.9); at 1024 MiB — 20k ⇒ ~85,300 (1023.6), 50k ⇒ ~81,000 (1023.7), 100k ⇒ ~73,800 (1023.6). All nine cells pinned cell-for-cell in import-preflight.guard.test.ts (256/512 in 5ae0b03, the 1024 column with this rewrite) — any change to the fit, the floor, or the margin must move the table deliberately. Beyond ~150k products the maps alone approach the measured 1 GiB-class heap, and rendering that catalogue is bounded by the nav/census constraints already ledgered. RESIDENCY, STATED PRECISELY (corrected Unit I — the earlier wording implied the maps sit in RAM before parsing): the identity maps are NOT resident before parsing. The gate measures the live baseline and projects b×cat BEFORE a single row parses, and buildIdentityMaps runs only after the gate passes. At import start the maps are built ONCE from the whole catalogue (request-scoped: ~73 MiB at 100k) and are held for the ENTIRE import — chunking sheds slice data between slices, never the maps — which is why the b×cat term sits in every projection and why the maps alone can consume a budget with zero rows imported. After the request the maps become collectable, but measured RSS does not reliably return to baseline (V8 retains freed heap), so the baseline the next gate reads is the honest floor. Tests 72/73 suites (the one red = build-marker staleness pending post-commit rebuild), tsc clean.
- [x] IMPORT-GATE-ACCURACY 2026-09-25 (UNIT G — owner: "the gate under-predicts by nearly a factor of two … the failure mode is the web process being killed while visitors are being served — worse than no gate, because it creates false confidence"): (1) DEFECT CONFIRMED with fresh measurements (scaffold deleted after capture): deltas 5k/20k = +61.3 MiB (baseline 150.9 → peak 212.2), 5k/50k = +103.3 (147 → 250.3), 2k/100k = +126.8 (147.1 → 273.9) — the old formula projected 33.2/55.2/91.8, ratios 1.82/1.89/1.63 under; the missing term was the transaction body the D1 breakdown itself measured at +28.1 MiB. (2) FIX: projection re-fit to delta = a×rows + b×cat + c (tx floor) with a = 8.0 KiB/row, b = 1.15 KiB/product, c = 10.0 MiB, ×1.25 safety margin — new accuracy guard memory-gate-accuracy.guard.test.ts pins projection >= measured at all three configs within 1.5x (green: 1.46/1.27/1.36, projections 89.4/131.5/172.5 pasted next to measured 61.3/103.3/126.8). An honest red was pasted en route (the first refit at a=10/1.45/12.5 landed ratios 1.83/1.60/1.71, over the 1.5x ceiling — refit to the tuned constants; also the suite initially failed to run because import-apply pulls ESM-only uuid without the repo-standard mock — added). (3) GATE = TOTAL PROCESS RSS: the route now measures the LIVE serving baseline via process.memoryUsage().rss at gate time and refuses on baseline + projection > limit — at a 100k catalogue the ~73 MiB of identity maps are inside the projection's b×cat term before the first row parses. (4) NO INVENTED DEFAULT: IMPORT_MEM_BUDGET_MIB unset ⇒ every import refused 413 "host memory limit is unknown — a limit nobody has read is not a limit" (both modes); the 256 default had NO source and is deleted; all seven import contract suites now set an explicit generous budget (4096) at module scope. RECONCILIATION PARAGRAPH: da49403 (statement cache) landed 09:33Z between the measurements. "189 MiB at 5,000 rows" was the PRE-da49403 Unit-B rehearsal (≈08:57, 20-product catalogue): it was measuring the per-row compiled-statement defect (~20,000 SQLite statements ≈ +130-160 MiB) on top of everything the import costs today. "+35 MiB" is the POST-da49403 re-measure of the SAME 5,000-row/20-product configuration (09:48) — the current truth for that catalogue. "+60.5 MiB at a 20,000 catalogue" is also post-da49403 but a DIFFERENT configuration: the 20,000-product identity maps add ~26 MiB over the 20-product baseline (0.75-1.3 KiB/product, consistent with the fit). The 1.7x gap between 60.5 and 35 is the catalogue-size term, not an inconsistency; the 5.4x gap between 189 and 35 is the statement defect da49403 eliminated. Current truths: ~+35 MiB at a 20-product catalogue, ~+61 MiB at 20k, ~+103 MiB at 50k, ~+127 MiB at 100k (2k rows). Tests 72/72 suites 594 passed, tsc clean.
- [x] IMPORT-UI-PREVIEW 2026-09-25 (UNIT F — "preview in the admin UI … the thing that makes the above usable by a person"): the admin import page rebuilt preview-first. Flow: choose file → (optional) default-category + name-column controls → PREVIEW (writes nothing) renders the 8 counts buckets with the row numbers behind each, the proposed name mapping and the category default (both amber, both explicit), and the per-row refusal table with the failures-as-CSV download → Apply is DISABLED until a preview of the CURRENT file completed (any file/control change re-gates), and its confirm names the preview rule. The write-nothing promise is user-visible (button label "Preview (writes nothing)"). Guard import-ui-preview.guard.test.ts: 6 assertions — real renderToStaticMarkup render shows Preview + the write-nothing wording; source pins for the previewCurrent gate on Apply's disabled condition, all 8 bucket keys + rowNumbers, the defaultCategory/nameColumn controls, buildFailuresCsv for both preview and apply refusals, and that the preview handler targets query({preview:'1'}) while apply targets query() (never a write path through preview). Red-first: 5/6 vs the pre-change page (only the failures-CSV pre-existed; raw run pasted); green 6/6, tsc clean.
- [x] IMPORT-COLUMN-MAPPING 2026-09-25 (UNIT E — "the shape mismatch that will block the owner's first real import": the Octoparse export carries URLs/ASINs/titles with no category, so the first run would refuse 100% of rows as unknown/missing-category, correctly but uselessly): (1) PRE-PARSE COLUMN CHECK — before any row parsing, the header is checked against the required set (name, category); a missing required column is ONE 422 refusal naming the missing + detected columns with the remedy in the same line, rows array withheld (never 5,000 identical row errors). (2) DEFAULT CATEGORY — ?defaultCategory=<existing> covers a category-less file: existence-checked BEFORE parsing (non-existent name ⇒ one-line 422, never auto-created), applied to every row post-parse, recorded top-level in preview AND apply responses, and every defaulted row carries "category defaulted to …" (never silent); the parser's resolved 'missing category' row error is cleared when the default covers it (red caught this: rows stayed refused despite the remedy). (3) NAME MAPPING — a file with title but no name: preview PROPOSES nameColumn=title (computes WITH it so counts are real) and flags it unconfirmed in columnMapping{name,confirmed:false}; apply without confirmation is a one-line 422 proposing the mapping; with ?nameColumn=title it proceeds and records the confirmed mapping. ASIN deliberately NOT file-required (INCIDENT UNIT 2: title fallback is an accepted ruling; ASIN absence stays a row-level rule) — first red over-required it and broke 23 legacy contract tests; corrected after the failure was read. Red-first: 5/5 vs pre-change code (raw run pasted); green 5/5; suite 69/70 with only the build-marker staleness guard pending the post-commit rebuild. Tests 69/70 suites 583 passed, tsc clean.
- [x] IMPORT-MEM-CEILING 2026-09-25 (UNIT D — owner: "189 MiB is ~38 KiB/row ≈ the whole Node heap on shared hosting, and the import runs in the visitor-serving process"): (1) BREAKDOWN by contributor, measured phase-by-phase with forced GC over a 20k catalogue (scaffold deleted after capture): parse +18.7 MiB (≈3.8 KiB/row: ImportRow objects + parsed lists), identity maps +11.6 MiB (≈0.6 KiB/product over 20k products — the term that GROWS WITH THE CATALOGUE and is immune to chunking), tx body +28.1 MiB (outcomes + SQLite page/WAL state ≈5.6 KiB/row). The dominant historical contributor was per-row compiled statements (~130-160 MiB at 5k) — eliminated in da49403 and pinned by the stmt-cache guard. (2) SCALING: 5,000-row import at 20-product catalogue = +55 MiB RSS peak; at 20k catalogue = +60.5 MiB (394ms); at 50k catalogue = +104.5 MiB (412ms) — the map term is ~0.19 MiB per 1,000 catalogue products. PROJECTED at a 100k catalogue: ~+150 MiB RSS peak for a 5k-row import, ≈290 MiB total process RSS — over the practical shared-hosting heap; at 100k rows/submission it would be ~10x that. (3) PRE-FLIGHT BUDGET REFUSAL: before the transaction opens, the route counts the catalogue and projects estimateImportMiB(rows, catalogue) = rows×3.8KiB + catalogue×0.75KiB (measured constants, deliberately conservative); over IMPORT_MEM_BUDGET_MIB (default 256) ⇒ 413 naming row count, catalogue size, projection, budget, "nothing was written" — in BOTH apply and preview (owner sees the refusal before committing to anything). INDUCED, not asserted-by-code-inspection: import-preflight.guard.test.ts sets IMPORT_MEM_BUDGET_MIB=0.1, sends a real 300-row file, requires the 413 with the numbers named, and proves the DB counts unchanged; third test pins the default budget admits a normal import (no false refusals). Honest red first (200 instead of 413 — parseInt('0.1')=0 silently fell back to the default budget; fixed to parseFloat, test then green). (4) VERDICT — a 5,000-row import on this hosting is SAFE TO RUN while visitors are served, with the pre-flight gate live: post-fix peak is ~+35 MiB over baseline at a 20k catalogue (and +105 MiB at 50k), inside the 256 MiB budget with the visitor-serving process never squeezed below its floor; the refusal fires BEFORE any write, so failure modes are "clean 413", never a halfway failure. If the catalogue ever reaches 100k, the safe chunk is materially below 5,000: at ~3.8 KiB/row + 0.75 KiB/product projection, a 5,000-row file projects ~150 MiB — the gate would still admit it at default budget, but the owner should either chunk to ~2,000 rows (≈60 MiB projection) or raise IMPORT_MEM_BUDGET_MIB deliberately with headroom measured on the real host. Tests 69/69 suites 579 passed, tsc clean.
- [x] IMPORT-MEMORY 2026-09-25 (owner: "RSS peak +189 MiB at 5,000 rows ← this is the finding"): ATTRIBUTED and FIXED. Mechanism: better-sqlite3 caches nothing by default and every db.prepare() sat INSIDE the per-row path — 5,000 rows compiled ~20,000 SQLite statements (category/brand lookups, slug check, existing-row SELECT, the products INSERT, activity INSERT, the UPDATE), each kept alive until finalize; that working set was the RSS peak. Red-first: new guard import-stmt-cache.guard.test.ts spies db.prepare and pins each HOT statement ≤2 compiles per 300-row import — RED pasted (Expected <=2, Received 300, both modes). Fix: per-handle WeakMap statement cache (prepareCached) in import-apply.ts — hot statements compiled once per handle, cache dies with the handle (no leak across test-spawned handles); identical-SQL property noted on the INSERT/UPDATE (values vary, SQL does not). GREEN 2/2, suite 67/67, tsc clean. Guard note: a second test on the same handle now sees ZERO compiles (cache warm) — pinned via pickOrZero, absence = 0 = the discipline working. RE-MEASURE (same protocol, fresh scratch DBs, scaffold deleted after capture): 1,000 rows 76ms 13.2k rows/s RSS delta +9.1MiB (was 146ms 6.8k +50.2MiB); 5,000 rows 291ms 17.2k rows/s RSS delta +34.8MiB (was 720ms 6.9k +189MiB) — peak memory −81%, throughput +148%; residual growth ≈7KiB/row is parsed-row objects + outcomes + SQLite page cache, no pathological retention. FIRST LIMIT RESTATED: memory is still the first ceiling if limits ever rise, but the curve is now ~linear at ≈7KiB/row (≈1GiB box comfortably past 100k rows/submission — far beyond any planned chunking; the 2MB/5k rulings remain the operative limits). Tests after fix: 67/67 suites, tsc clean.
- [x] EDGE-CACHE-FOLLOWUP RETIRED 2026-09-25 (owner): "Verify edge cache behavior" is NOT a code task and is retired from every future suggested-followup list — the hcdn edge rewrites every static response to no-store (x-hcdn-cache-status MISS/DYNAMIC, no Age) while the origin already emits public, max-age=31536000, immutable on /_next/static (proven by the local-vs-prod header diff at canary 03ee764: same build, same chunk, origin immutable → edge no-store); only the owner's Hostinger/hPanel ticket can change it, and re-proposing it as agent work is noise.
- [x] IMPORT-PREVIEW 2026-09-25 (UNIT B — "the owner must see what WILL happen before anything happens"): the import decision core (identity maps + insertProduct + the per-row loop) extracted VERBATIM from /api/products/import/route.ts into src/lib/import-apply.ts — ONE core, two modes: apply (contract unchanged, same response shape) and ?preview=1, which runs the SAME core inside a transaction that ALWAYS throws its sentinel to force rollback, then PROVES write-nothing by snapshotting products+activity_logs counts before/after (drift ⇒ 500 "preview integrity failure", report withheld — the gate itself induced-and-proven by a snapshot-poisoning spy in test 5). Preview response: per-row outcomes with decision + counts{would-insert, would-update, refused-archived, refused-duplicate-asin, title-ambiguity, unknown-category, unknown-brand, malformed-row} + rowNumbers per bucket. Red-first vs old route: 4 red (body.preview undefined, counts undefined, no gate) — raw run pasted; NO-INVENTION test passed pre-change (honest baseline: P4 NULL-not-default already held and must keep holding). One core proven: preview outcomes == apply outcomes row-for-row on the same file+catalogue (test 3). Taxonomy from the rehearsal (every failure the real scraped shape produces): (1) malformed row — missing name/category, non-numeric price, slug≠slugify(name), ASIN not 10-char alnum, row/field over caps, sample-row refusal, off-site image URL, formula cells (neutered+warning); (2) unknown category (never auto-created); (3) unknown brand (never auto-created); (4) ASIN already on an ALIVE row → UPDATE in place (not a failure — named in warnings); (5) ASIN on an ARCHIVED row → REFUSED (never silently resurrected — restore is the admin's explicit action); (6) two rows claiming one ASIN → BOTH refused (identity never file-order); (7) title match with new ASIN → AMBIGUITY refusal; (8) title match without ASIN → duplicate refusal; (9) slug collision cross-catalogue → re-suffixed WITH warning (named, never silent). None of 1-8 can create a duplicate or resurrect an archived row — proven by the incident-import-key suite (11/11) + preview suite. Rehearsal (real route + real core, fresh scratch DBs, test env ONLY, scaffolding deleted after capture): 100 rows 20ms 5.0k rows/s RSS 152MiB +125KiB · 1,000 rows 146ms 6.8k rows/s RSS 204MiB +950KiB · 5,000 rows 720ms 6.9k rows/s RSS 403MiB +9,350KiB — throughput flat ~6.9k rows/s, disk ~1.9KiB/row, the ONLY super-linear signal is memory (peak +189MiB at 5k ≈ 38KiB/row cumulative); within the ruled 2MB/5k ceilings nothing hurts; FIRST LIMIT if ceilings ever rise = MEMORY (OOM on 1GiB around 15-20k rows/submission), not CPU (~1.5s/10k) not disk. OWNER PARAGRAPH (scraped file → published pages): (1) open Admin → Import, upload the CSV (or POST /api/admin/products/import); (2) FIRST press Preview (?preview=1) — read the counts and fix every refused row at its printed line number; (3) create any unknown category/brand in Admin first (the importer never invents them); (4) import in ≤2MB / ≤5,000-row chunks in order; (5) the file MUST carry: name, category, asin (10-char, unique in file and catalogue) — optional: brand, current_price, currency, rating, review_count, primary_image (site-local path), short_description, pros/cons/tags (pipe-separated), status; (6) fill by hand afterwards in the editor: full_description, gallery, SEO fields — the importer writes ONLY what the file carries (absent price/rating/image land NULL/empty, never fabricated); (7) rows import as draft unless status=published; published goes live only if the editor's publish blockers pass; (8) permanently refused: unknown category/brand, archived-ASIN matches (restore instead), duplicate in-file ASINs, ambiguous titles (rename or import under the existing ASIN). Tests 67/67 suites 574 passed, tsc clean.
- [x] SLASH-TOMBSTONE-CONTRACT 2026-09-25 (UNIT A — owner: "protected by a throwaway script that cross-wired two runs"): the 410/308 URL contract is now an automated server-level jest suite, src/lib/__tests__/slash-tombstone.contract.test.ts — REAL next start + real next.config.mjs + real middleware on a throwaway DB, redirect:'manual' so a 308 can never masquerade as the status behind it. 8 assertions: live slug slash→308 Location==plain + plain 200; purged slug × 5 variants (plain/trailing-slash/upper/percent/query) all 410 with x-middleware-rewrite to /gone + noindex and NEVER a redirect (a 308 on a purged slug leaks the live form of a dead URL); never-existed plain 404 + slash 308 (the asymmetry is asserted, not incidental); port-occupancy guard PROVEN (squatter listener → CONTRACT REFUSED). Red-first vs the 9ae46d7 tree (git checkout 9ae46d7 -- next.config.mjs src/middleware.ts + rebuild): exactly ONE red — the purged trailing-slash variant answered 308 (raw run pasted in transcript) — proving the suite tests the precise defect 03ee764 fixed; green on the fixed tree 8/8. Two honest-mistake reds discarded before the true red: jest here rejects expect(received, message) (the first "red" was the API error, not the 308 leak — redone with it.each), and the suite initially loaded schema via a second jiti module graph which read DATABASE_PATH too late (getDb .name proved it opened data/alaya.db; DDL+admin seed briefly written to the DEV db — rows cleaned and verified: users table = admin only, no other writes; suite now follows the repo convention, module-scope env before imports). Scratch harness kept as the owner-facing matrix runner; contract of record = this suite. Tests 66/66 suites 569 passed, tsc clean.
- [x] OG-DEFAULT-SHARE-IMAGE 2026-09-25 (owner spot-check flagged og-default.jpg 404 → text-only index shares): minted public/images/og-default.jpg from the flagship product image (64,522 bytes, committed) — the exact file TASK 8 gated on. Dormant contract bug surfaced the moment the asset existed: ogMeta fell back to the site default for ANY imageless page, so bare brands/articles would have shared the site image (invention — the defect class TASK 8 forbids; guard caught it 2-red). Fixed: fallback is opt-in via allowSiteDefault, set on the 9 index surfaces only (/, /products, /about, /brands, /categories, /collections, /compare, /journal); detail pages stay imageless until their row carries an image. Guard made non-destructive: it used to write a placeholder over the asset path and rmSync it in finally — once committed, every jest run DELETED the owner's file; now detects state once, asserts exact-default-URL emission when present, placeholder proof only when absent, restores state. hcdn statics finding (chunk MISS/MISS/no-Age, origin immutable stripped to no-store) re-confirmed edge-layer: owner hPanel action, no repo change possible. Tests 65/65 suites 561 passed, tsc clean, build marker 03ee764.
- [x] DELETION-RULINGS 2026-09-25 (owner rulings 1-3 + 410-path gaps): RED 17/25 pasted pre-fix (purge-rulings.guard.test.ts, 25 tests). R1: RESTORE_WINDOW_DAYS 30→90; recycleDaysLeft/recycleCountdownLabel in admin-products-display; every recycle-bin row carries days_until_purge; countdown rendered per row. R2: "Delete permanently" per bin row with typed name confirmation naming the product; 409 flow surfaced (structured {articles:[{id,title,slug,choices}]} — the scan keys on SLUGS resolved from ids; dialog renders titles + per-article unpublish/strip radio; re-posts with articleChoice); 503 renders as readable text naming SNAPSHOT_DIR (payload gains gate:'snapshot-missing'); "Restore all (N)" in bin mode with confirm stating published-returns-published. R3a: retainSharedMedia reference-counts products (id-excluded), brands.logo, categories.image, collections.cover_image, media.url/thumbnail_url BEFORE unlinking — shared files retained + reported in mediaRetained (report field added). R3b: purge is one transaction; test-only setPurgeFailureInjection('tombstone'|'row-delete') proves both-points roll back WHOLE (row survives, tombstone absent, slug never freed; injection hook leaves no residue). 410 path: trailing-slash + case-insensitive + percent-encoded + query variants all 410 via middleware rewrite (never-existed variants still 404 passthrough); gone page links back to /products and carries NO fragment of the purged product; Link header REMOVED (echoed the slug). RECONCILED: GET /api/admin/products/purge — 401 unauthenticated (auth precedes method check; earlier ledger line 405 described the authenticated path; GET now checks auth first), 405 authenticated. Tests 65/65 suites 561 passed, tsc clean, build marker 065e5e0. Nothing purged on prod; no sweep run.

## UNITS K/L/M/N rows (2026-09-26)

- [x] UNIT K — image risk closure, REPORT-FIRST (da5ae7a, canary-proven): K1 verbatim re-extraction (3 Dreamstime copyrights: Olga Proniaeva/computers.jpg, Galih Wisnu/gifts.jpg, Volodymyr Semeniuk/lifestyle-wellness.jpg — PAID licence library, no free class, licence confirmation owed by owner; Kaboompics: KAROLINA GRABOWSKA/desk-office.jpg — Standard License, commercial OK, attribution NOT required; nothing deleted or altered). K2: all 29 files of the 1408x768 bucket mapped — 9 on PROD-LIVE product pages beside buy links (local rows stale-archived; the Sep-21 local snapshot diverges from prod), 19 category banners (5 main incl. the 2 empty-but-featured, 14 subs all empty), og-default.jpg unreferenced-by-DB but serving as the site share card; ZERO on collections/articles. K3: J3 claim CORRECTED — "zero by construction" withdrawn; script header+output now state derivation (resize/recompress/edit) is undetectable by hashing and residual exposure is UNMEASURED. K4: RUNBOOK:471 sentence reported verbatim against the 20/20 unrecorded census; two wordings proposed (owner-made vs mixed/unknown), no copy changed. K5: all 20 live product pages named from a prod API read; owner's one-line editor note AWAITED (nothing invented).
- [x] UNIT L — ONE promotable predicate (9a94bca, canary-proven): src/lib/category-promotion.ts is the ONE predicate (live published product direct or via children); the sitemap's P8 gate moved VERBATIM there; homepage showcase filters featured tiles + drops empty child links through attachPromotable; header+footer read promotedSlugs props computed PER REQUEST in (public)/layout (force-dynamic — costless under the hcdn no-store edge). AUTO-REVEAL proven: inserting one published fashion product flips homepage+header+footer+sitemap together (asserted in-suite). Category PAGES stay live with their honest empty state and keep their children (asserted against 404). Cross-surface consistency test red-first (4 failed for the right reasons: predicate module absent x3, homepage still advertising empty lifestyle); header/footer are curated SUBSETS by pre-existing design, so their contract is the contradiction class itself — never advertise a non-promotable category — while homepage/sitemap assert exact two-direction agreement.
- [x] UNIT M — conditional subtitle (60eac10 + fix-forward 25bbc13, canary-proven at 25bbc13): the seed no longer carries "Products our readers are loving right now" (fresh DBs get the neutral "Curated picks from our editors"); mechanism src/lib/trending-subtitle.ts with the two strings as OWNER-TO-PASTE placeholders (evidence line + neutral line — invent neither, per the ruling); the homepage renders the evidence line only when the trending rows' click total > 0. M3 pinned permanently: no numeric click count reaches any public render (homepage HTML scan + PUBLIC_PRODUCT_FIELDS guard — click/view counters stay server-only; beacon counts are a directional signal, not a bill). TIE-BREAK MEASURED: at equal clicks the popular key carries no signal and order falls to scan/insertion order (older row first), NOT created_at DESC — the agent's initial assumption was corrected by the measurement, the ledger statement updated, and the measured behaviour pinned so a plan change is noticed. DEFECT HONESTLY RECORDED: the page wiring was accidentally lifted during the L unit-separation, so 60eac10 shipped green in its own suite but RED in the full-suite run (the differing seed state exposed the missing wiring); caught at Unit N's full run, failing run pasted in session; fix-forward 25bbc13 (new commit, no amend, no history rewrite).
- [x] UNIT N — admin homepage ages (4a364d6, canary-proven): SectionMeta on every /admin/homepage row — Visible/Hidden badge + "edited N days ago / never edited", AMBER with "stale: review this copy" when a visible row is older than 30 days (the summer-banner class: seeded 2026-08, still visible in late September); GET /api/admin/homepage pinned to keep returning updated_at + is_visible per section (the row data the UI needs). NO copy changed anywhere; the banner text itself stays the owner's.
- Owner wordings/confirmations still owed (nothing invented by the agent): (1) the trending evidence + neutral subtitles — placeholders render visibly until pasted; (2) K4 RUNBOOK images-sentence choice (A owner-made / B mixed-or-unknown); (3) K5 one-line editor note on what provenance means for an image beside a buy link; (4) K1 licence confirmations (3x Dreamstime purchased? 1x Kaboompics downloaded from the site?).

## UNIT O rows (2026-09-26)

- [x] UNIT O1 — placeholder tokens removed from visitors (57f3271, canary-proven at 781d015): PROD-MEASURED — OWNER_NEUTRAL_SUBTITLE_PLACEHOLDER rendered on the live homepage (2 occurrences: HTML element + flight payload, under Trending Picks; my own 25bbc13 fix-forward caused it). Fixed per ruling: placeholder strings DELETED from the module (git-grep guard: any OWNER_*_PLACEHOLDER token in src/ or scripts/ fails the suite); unset state renders NO subtitle node (conditional render — no token, no empty element, no hidden node); /admin/homepage prompts the owner for both strings (Evidence subtitle — shown only when click data backs a popularity claim / Neutral subtitle — shown when no click data does; each labelled that empty = nothing renders). Owner copy lives in the homepage_sections row: subtitle (evidence) + subtitle_neutral (neutral); resolver returns null when the state's string is unset.
- [x] UNIT O2 — the hero is the FIFTH promotion surface (781d015, canary-proven): Unit L covered tiles/nav/footer/sitemap and missed the hero. REPORT (in-suite raw table, 6 prod-seed slides): CURATED THIS SEASON → /products + /collections (n/a, non-category); STYLE EDIT → "Explore Fashion" /category/fashion = **NOT promotable (the prod failing slide)**; HOME EDIT → /category/home YES; TRAVEL EDIT → /category/travel YES; BEAUTY PICKS → /category/beauty YES; SMART LIVING → /category/electronics YES; the HOME-EDIT-secondary → /category/lifestyle = NO row was a test-only seed to prove the secondary-CTA strip. Gate: isCategoryUrlPromotable + gateHeroSlides in the SAME module — primary-CTA failure = slide cannot render; secondary-CTA failure = link stripped, slide stays; non-category targets untouched; copy never changed. Red-first pasted (module absent + slide rendered). O2.4 (images): desktop_image/tablet_image/mobile_image default '' BY DESIGN (schema defaults) and seedHeroSlides never sets them — MISSING ASSETS, not a broken feature; HeroCarousel renders no <img> when empty and falls back to the slide's background_color with the text content on top. O2.3 owner options for STYLE EDIT (awaiting ruling, nothing changed): (a) leave it hidden by the gate until fashion is populated (auto-reveals with the first product); (b) repoint its CTA to a promotable target (owner's choice of URL) keeping the copy; (c) delete or draft the slide in the admin.
- [x] UNIT O3 — RECORD CORRECTIONS (owner-directed, two lines, this commit): (a) For 9a94bca and 60eac10 the canary read was for a later tip; this commit's own deploy was not observed. The same is true of 57f3271 (O1): the canary read at c19a1d6 preceded the push and the next read was already 781d015 — 57f3271's deploy is proven transitively (781d015 contains it), not individually. (b) PROCESS CORRECTION: 60eac10 was green alone and RED in the full suite, the regression coming from unit L's wiring separation; "green" means the FULL SUITE at the pushed tip, and any unit that removes or relocates wiring is followed by a full-suite run before the next unit starts (applied within this unit: O2's commit was gated on a full-suite run). Page-level assertion CONFIRMED to exist: trending-subtitle.guard.test.ts "O1 PAGE-LEVEL WIRING (the O3c confirmation)" renders the real homepage and asserts the subtitle <p> appears directly under the Trending Picks heading — the mechanism on the page, not merely a module returning a string.
- [x] UNIT O4 — claim-word/year inventory, REPORT ONLY (this commit; owner rules once on the table): method — case-insensitive scan of live articles (title, seo_title, excerpt, h1-h3 in content), homepage_sections (title + content strings) and hero_slides for honest|tested|verified|best|review|20xx. HITS: (1) article best-kitchen-essentials-2024 | title | "The Best Kitchen Essentials for 2024" (claim word BEST + year 2024 — TASK 17's slug-year class, published copy untouched by any sanitiser scope); (2) article aesop-skincare-review | title | "Honest Review: Aesop Skincare Range" (the TASK 15 ledger row recorded this as "prod residue, seeded copy" — it is an ARTICLE title, and the sanitiser's recorded scope covers EMITTED PRODUCT titles only); (3) article aesop-skincare-review | excerpt | "A three-month test of Aesop bestsellers." (TESTED claim; whether the five basis fields are filled for this article determines if the claim is evidenced — owner checks the editor); (4) homepage destinations section | title | "Shop Where It Works Best for You" (BEST in an editorial tagline — site-voice copy, exempt per the recorded sanitiser-scope decision unless the owner extends scope). CLEAN: all 6 hero slides, all other section titles/content strings, all other article fields. NO copy changed anywhere; the owner rules once, on this table.

## UNIT P rows (2026-09-26)

- [x] UNIT P1 — REPORT (facts at scan time, before P2 landed): (a) YES — the article page's generateMetadata uses `description: article.seo_description || article.excerpt` and passes the same to ogMeta, so "A three-month test of Aesop bestsellers." WAS the meta description AND og:description of /journal/aesop-skincare-review — the sentence searchers read in results, a specific factual claim about the owner's process in the highest-visibility text on the page. (b) NO — the articles table had (title, slug, subtitle, featured_image, category_id, author_id, content, excerpt, reading_time, status, is_featured, seo_title, seo_description, canonical_url, tags, related_products, related_articles, timestamps): NO field could evidence a test of ANY duration; the claim had no possible basis in the schema. (P2 adds the five basis fields; the emission gate now strips the claim — see P2.) (c) ALL live articles' full text fields (raw, unchanged by any unit): aesop-skincare-review title="Honest Review: Aesop Skincare Range" excerpt="A three-month test of Aesop bestsellers." (no seo_title/seo_description/subtitle); best-kitchen-essentials-2024 title="The Best Kitchen Essentials for 2024" excerpt="A practical guide to kitchen tools worth investing in."; smart-home-products-2024 title="Smart Home Products Worth Your Attention" excerpt="Smart home products that actually improve daily routines." — one rewrite session covers all of them.
- [x] UNIT P2 — DONE (f6977ea + scope correction e039aef + display-gate completion a10eb5f, canary-proven at e039aef then a10eb5f): P2a the SAME five basis fields as the product path (test_period, test_method, reviewer_name, reviewer_date, verdict; schema migration '' default; admin editors prompt for them with the explanatory label). P2b REUSE recorded: the claim PATTERNS are the product sanitiser's own EXPERIENTIAL_RE/JUDGMENT_RE — one definition set, two surfaces; the only shape difference is prose excerpts (sentence-level stripper over the SAME regexes). The red run PROVED the noun form evaded the old list ("a three-month test" contains no "tested") — the noun+duration patterns joined the SHARED list, which also strengthens the product path. P2c publish-time enforcement runs FIRST (before the P9 reference check) in BOTH article POST and PUT: a claim with no basis refuses publication 422 naming the missing fields; drafts pass freely; the metadata path is the second net. Self-review scope correction (e039aef): the gate is EXPERIENTIAL-only — judgment wording ("Best") is P3's pending ruling and passes article gates untouched (asserted). Display-gate completion (a10eb5f): safeArticleDisplay gates the h1, breadcrumb and JSON-LD headline too — every emission, not only the head. LIVE CONSEQUENCE (emission-level, rows untouched — the TASK 15 precedent): /journal/aesop-skincare-review now emits title "Aesop Skincare Range — Alaya Insider", description/h1 clean (excerpt sentence removed whole; the phrase-excision residue "A of Aesop bestsellers." would be mangled — measured, not assumed). P2d before/after printed in-suite; only the aesop row changes today. Red-first pasted: 8/8 failed pre-implementation.
- [ ] UNIT P3 — REPORT ONLY (year class, owner rules; no copy invented): the year 2024 lives in BOTH the slug (/journal/best-kitchen-essentials-2024 — the URL) and the emitted title "The Best Kitchen Essentials for 2024" (title tag, og:title, h1). Slug = URL: TASK 17's standing ruling is slugs must not change (URL stability, breakage class); so a title-side fix alone leaves the URL still advertising 2024. Reader today: a "Best ... for 2024" headline on a page whose body (185 chars) contains no year; crawler: the SERP snippet shows the title + the URL; the URL's 2024 is a mild freshness signal working AGAINST the page in 2026, while the title repeats it. OPTIONS: (1) leave as-is — honest only if the owner updates the page yearly; expected CTR decay as the year ages; (2) de-year the TITLE (owner supplies the words; e.g. pattern "The Best Kitchen Essentials") — slug keeps 2024: a mismatch the owner accepts; cheapest, reversible; (3) keep the year but refresh content+redate (owner's editorial act) — the only option that makes the claim TRUE rather than removed. SEO consequence summary: de-yearing the title does not break anything (title/og/h1 change, URL stable, no redirect needed); changing the slug WOULD need a 301 and breaks the TASK 17 precedent — not proposed.
- [ ] UNIT P4 — REPORT ONLY (site-wide sweep, method: emitted strings through the REAL gate functions on the local catalogue + raw prod rows via the public API for the 14 products whose local rows are stale-archived; flags = YEAR/SUPERLATIVE/EXPERIENTIAL): ARTICLES (3 live, emitted at tip a10eb5f): aesop-skincare-review title="Aesop Skincare Range — Alaya Insider" [clean] meta/og.description="" [clean] h1="Aesop Skincare Range" [clean]; best-kitchen-essentials-2024 title="The Best Kitchen Essentials for 2024 — Alaya Insider" [YEAR+SUPERLATIVE] description="A practical guide to kitchen tools worth investing in." [SUPERLATIVE] h1 same [YEAR+SUPERLATIVE] — P3 pending; smart-home-products-2024 title="Smart Home Products Worth Your Attention — Alaya Insider" [SUPERLATIVE] description="Smart home products that actually improve daily routines." [clean] h1 same [SUPERLATIVE] — P3 pending. PRODUCTS (20 prod rows): EMITTED TITLES all clean (the TASK 15 gate strips/degrades the claims: muji "Honest Review"→"Muji Aroma Diffuser | Alaya Insider", away "Best"→"— Travel Luggage", beosound "Best"→degraded, aesop-worth→clean; h95/ex raw titles already clean); PRODUCT META/OG DESCRIPTIONS ARE **NOT GATED TODAY** (TASK 15 scoped to titles) — FIVE emit claims on prod: muji-aroma-diffuser "...See our honest recommendation and where to buy." [EXPERIENTIAL]; aesop-resurrection-hand-wash "Our honest take on whether this luxury essential is worth the price." [SUPERLATIVE+EXPERIENTIAL]; bang-olufsen-beoplay-h95 "For those who want the absolute best in wireless audio." [SUPERLATIVE]; bang-olufsen-beosound-a1 "One of the best-sounding portable speakers at any price." [SUPERLATIVE]; bang-olufsen-beoplay-ex "The best-sounding true wireless earbuds we have tested." [SUPERLATIVE+EXPERIENTIAL]. All 20 product h1s = raw names, clean. Zero YEAR flags anywhere on products. THE GAP THIS SWEEP NAMES: extending the same basis gate to product/short descriptions is a NEW decision (the product-side analog of P2) — owner rules; nothing changed.
- [x] PURGE-GATE UNIT 2026-09-26 (owner's first thing; executed BEFORE Unit R, commit 7ee03b9, canary-proven x-app-rev: 7ee03b9): ledger check first — NO prior purge-gate row existed, so it was executed. Manual purge no longer requires a snapshot; it requires informed consent: `acknowledging_unrecoverable: true` in the POST body (machine-checked), without which the API answers 409 gate:'ack-missing' with a message containing "unrecoverable" and "acknowledging_unrecoverable". The dialog (admin products recycle bin → "Delete permanently") carries the UNRECOVERABLE warning + ack checkbox + typed-name field — BOTH required before the button enables. SNAPSHOT_DIR copy removed from the admin page; the AUTOMATED recycle-bin expiry sweep RETAINS the snapshot gate (retries next day). Old tests in purge-rulings/purge-semantics superseded in place with 2026-09-26 notes; new suite src/lib/__tests__/purge-gate-ack.guard.test.ts 5/5. CLICK SEQUENCES (owner-requested paste, report-only on prod-shaped local rows): SUCCESSFUL DELETE — bin row → "Delete permanently" → dialog: red UNRECOVERABLE warning + ack checkbox (click) + type the product name exactly → button enables → confirm → POST /api/admin/products/purge carries acknowledging_unrecoverable:true → 200 → toast "permanently deleted" → row leaves the bin, tombstone created (URL now 410). REFUSED DELETE — same dialog, ack checkbox UNCHECKED → button stays disabled client-side; FORCING the API without the flag → 409 {gate:'ack-missing'} with the unrecoverable message; the article-conflict 409 flow is unchanged. Nothing purged on production.
- [x] UNIT R — product descriptions through the SHARED claim gate (6c7dd13, canary-proven x-app-rev: 6c7dd13; red-first 12/12 pasted in transcript): ONE implementation extended, not a second — the SAME EXPERIENTIAL_RE/JUDGMENT_RE and the SAME five-field basis decision (hasProductTestBasis = hasArticleTestBasis alias). New in seo.ts: stripProductDescriptionClaims (sentence-level, whole-sentence removal, nothing invented), safeProductDescription (ONE display gate returning gated short/meta/why_we_recommend), validateProductClaims (publish refusal naming the missing basis fields, article-gate shape), assertProductFirstPerson (R3). Two prod shapes joined the SHARED pattern list (P2 precedent): 'honest take' + 'our honest recommendation' — asserted non-regression: every TASK 15 title expectation and P2d article expectations unchanged (full suite green). COMPOSITION DECISION (recorded): experiential claims ALWAYS gated; judgment wording in descriptions gated by hasJudgmentBasis (the TASK 15 two-tier mirror) — so h95/beosound-a1/away "best"-class sentences strip only when the row lacks opinion basis. R3 (owner ruling, pinned by test): first-person ("we have tested/tried/used/recommend") requires test_period+test_method+reviewer_name+reviewer_date — VERDICT ALONE NEVER SATISFIES IT; checked over short_description+seo_description+why_we_recommend+buying_advice. EMISSION MAP (grep-verified): /product/[slug] emits short_description as meta description + og:description + visible <p> + (via buildProductSchema) JSON-LD description, and why_we_recommend as the visible block; ProductCard/products/collections/brands/homepage/search render NO short_description (card/rail text carries none; the raw field travels only in public JSON APIs, which are not rendered copy). WIRED: page.tsx meta/og/visible/why block; product-schema.ts JSON-LD boundary; validateProductPublish composes the claim gate on the MERGED row (both admin routes, 422 blockers); schema migration adds the five fields to products; ProductEditor gains the five basis inputs (article-editor label pattern). One old fixture updated (admin-product-flow "admin flow test." → "admin flow suite." — the arbitrary copy contained the claim word "test"; the gate refusing it IS the gate working). Full suite 83 suites / 665 passed + 1 skipped + 1 todo, tsc clean. R4 BEFORE/AFTER (all 20 prod rows, meta/og/JSON-LD source through the gate with EMPTY basis; full table printed in-suite): STRIPPED AT EMPTY BASIS (5) — muji-aroma-diffuser drops "See our honest recommendation and where to buy."; aesop-resurrection-hand-wash drops "Our honest take on whether this luxury essential is worth the price."; bang-olufsen-beoplay-h95 drops "For those who want the absolute best in wireless audio."; bang-olufsen-beosound-a1 drops "One of the best-sounding portable speakers at any price."; bang-olufsen-beoplay-ex drops "The best-sounding true wireless earbuds we have tested.". LIVE CORRECTION (owner vantage, 2026-09-26, measured at the pages): the printed after-column is the EMPTY-BASIS hypothetical — the live rows DIFFER for the two judgment-tier products because their rows carry opinion basis: h95 and beosound-a1 KEEP their claim sentences live (hasJudgmentBasis true), and the basis is SELF-CERTIFIED — their why_we_recommend field contains the very claim sentence, so the judgment tier's basis question is answered by the claim itself (a circularity TASK 15 never has: title-basis fields are separate text from the title). beoplay-ex strips live AND its why-block disappears (first-person text stripped to empty → conditional render drops the block) — owner-confirmed. The circularity + the whether-judgment-belongs-in-SERP-snippets question are REPORTED for an owner ruling; nothing changed pending it. UNCHANGED (15) — le-creuset-dutch-oven (see RESIDUE below), away-carry-on, muji-cotton-bed-sheets, aesop-parsley-seed-cleanser, le-creuset-stoneware-mug, muji-travel-organizer-set, aesop-reverence-hand-balm, le-creuset-skillet, away-everywhere-bag, muji-led-desk-lamp, aesop-geranium-body-cleanser, muji-stainless-steel-tumbler, le-creuset-salt-pepper-mills, away-toiletry-bag, muji-ultrasonic-humidifier. NO page ends with NO description at all — every row keeps its first descriptive sentence; the visible <p>, meta and og all stay non-empty (the meta/og/JSON-LD source is the gated seo_description; the gated short_description powers the visible <p> and JSON-LD). GOOGLE CONSEQUENCE (owner-informed, stated plainly): had a row's description emptied entirely, that page would emit NO meta description and Google would write the snippet from page content — NO row reaches that state today. RESIDUE REPORTED (no pattern invented, owner rules): le-creuset-dutch-oven's seo_description second sentence "Our full recommendation." does NOT match 'our\s+recommendation' because of the modifier "full" — the OWNER's five flagged strings are all stripped; this sixth string is a same-class neighbour the owner may want added to the shared list (one word in the pattern, owner's call). NO copy changed on any row; the owner's rewrites land via /admin/products when ready; with the five basis fields filled, every string emits VERBATIM.
- [x] UNIT S — ARTICLE FATE, REPORT ONLY (this commit; owner rules once, on numbers; NOTHING changed/unpublished/edited): PUBLISHED DATES — all three published_at = 2026-08-21 09:55:45 (updated_at identical: never touched since seed). WORD COUNTS — owner's live vantage (96/108/95, ≈300 total) NOT reproducible by this agent's methods; MEASURED AT THE TIP: main-content visible words (disclosure→newsletter, h2s+paragraphs, the region a reader calls the article) = aesop-skincare-review 21, best-kitchen-essentials-2024 24, smart-home-products-2024 17 (total 62); title+excerpt adds ~8/16/8 → ~33/40/25; full-page visible text incl. chrome = 166/181/168. The owner's counts fall between the narrow and full measures and likely include metadata/a slice the agent's methods miss — the CONFIRMED fact all methods agree on: every article is one to three sentences of body under a headline, far below any thin-content bar. SITEMAP — ALL THREE included (GET /sitemap.xml verified live: /journal/best-kitchen-essentials-2024, /journal/aesop-skincare-review, /journal/smart-home-products-2024; priority 0.7, weekly; sitemap.ts line 72 admits every published article unconditionally). INDEXING STATE (honest limits) — each page serves 200 with self-canonical (canonicalMeta) and NO noindex; /journal index links all three; BUT an external site: search probe returned ZERO article URLs (only a 404 /universes/glow-atelier ghost — not in this codebase, reported for the owner — and /terms). Zero results is weak evidence of NOT-indexed (new/small sites and site: quirks both produce it); only Google Search Console can state indexing definitively (TASK 23's runbook owns that). ADMIN FIELDS an editor would use to expand: /admin/articles → edit an article → Content (HTML) textarea (the body), Excerpt, SEO Title, Meta Description, plus the UNIT P2 Review-basis block (Test period/Reviewer name/Reviewer date/Test method/Verdict) which ALSO evidences any experience claim the expansion adds. EXPAND vs UNPUBLISH TABLE (consequences from the site's OWN configuration): EXPAND — sitemap entry stays (0.7/weekly), canonical stays self-URL, no noindex either way, /journal card + body internal links (today: zero product links in any body — category-chrome links only) can be added via [product:slug] references (P9 gate runs at publish), the P2 claim gate then applies to any NEW claims (basis fields exist and are prompted); a refreshed updated_at flows to the sitemap lastmod. UNPUBLISH — row leaves the sitemap at the NEXT build (line 72's WHERE status='published'), the URL turns 404 for crawlers with NO 410/redirect semantics (gone-page coverage is products-only), /journal index drops the card, any external link equity dies at a soft 404, and the "three paragraphs presented as editorial" presentation ends everywhere. SEO READ (facts, not adjectives): as-is, three 0.7-priority thin pages ship weekly-refresh signals to crawlers with ~20-word bodies; expanding converts the same URLs into defensible pages; unpublishing shrinks the sitemap by 3 of 56 URLs and frees nothing else — the sitemap's article block has no side effects beyond inclusion. S3 (CONFIRMED INTENDED): aesop now emits NO meta description — UNIT P2's display gate removes the unsupported excerpt sentence whole, and the page then emits description undefined (empty gated field = nothing, the specified unspecified state; verified live: <meta name="description"> ABSENT, og:description ABSENT, JSON-LD description ""). GOOGLE BEHAVIOR with a descriptionless page: not a penalty — Google GENERATES its own snippet from page content (matching the query), which can help or hurt CTR but is never a crawling/indexing problem; the owner supplies the replacement via Admin → Articles → edit (aesop row) → Excerpt and/or Meta Description (admin/articles/[id]/page.tsx fields), at which point the gated pipeline emits the owner's words verbatim (the new Excerpt must itself pass the claim gate or carry the five basis fields). NO article was unpublished, expanded or edited; no copy invented.
- [x] UNIT U — owner rulings on descriptions + basis provenance (cd9a645 code + this commit's reports, canary-proven x-app-rev: cd9a645; red-first 8/8 pasted in transcript). U1 DESCRIPTION RULE: superlative claims (best, best-sounding, ultimate, top, number one) NEVER emit in product descriptions (meta, og, JSON-LD, visible short description) regardless of opinion fields — SUPERLATIVE_RE joins the shared pattern set; the ONE path back is a genuinely comparative basis (hasComparativeBasis: test_method carrying compare/side-by-side/versus/vs/against language naming the products compared) — evidence decides, never prose that restates the claim. Softer personal wording (worth it, we recommend, our pick) still emits on opinion basis — that part of the two-tier stands. U1b SELF-CERTIFICATION GUARD (red-first proven): descriptionOpinionBasis never counts a candidate text that itself carries a claim pattern (experiential, superlative or soft-judgment wording restates the claim and is disqualified — "Worth it — our pick." cannot certify "worth it"), and the gated field itself is excluded from certifying itself. Coherent emission semantics pinned: the display gate mirrors the publish gate — experiential emits only with the five fields filled (safeProductDescription now computes testBasis/comparativeBasis and passes them to the stripper; buildProductSchema applies the SAME tiers at the JSON-LD boundary, including the comparative path), so no path exists where publish allows what display then strips. Publish refusal is class-aware: a superlative names test_method as the missing basis; an experiential claim names the five fields. R's judgment expectation superseded in place with a note (U1 overrides: "Simply the best choice" strips even with judgmentBasis true). U2 DUTCH-OVEN RESIDUE: 'our\s+(?:\w+\s+)?recommendation' joined the SHARED list — "Our full recommendation." and "Our final recommendation." strip; the owner's NEGATIVE PIN holds and is asserted: "Full specifications and the current price are on Amazon." is untouched, and no-claim strings are never touched. U1a REPORT (live rows at canary cd9a645, verified by served-page reads): CHANGED EMISSION (4 of 20) — bang-olufsen-beoplay-h95 meta/og/JSON-LD "…adaptive ANC." (superlative sentence stripped; WHY-BLOCK GONE: its stored why_we_recommend text IS the claim sentence, strips to empty, block conditionally dropped); bang-olufsen-beosound-a1 meta/og/JSON-LD "…omnidirectional sound." (same; why-block gone); le-creuset-dutch-oven meta/og/JSON-LD loses "Our full recommendation." (U2 form; NOTE: the meta source is seo_description, whose gated string ends at "…genuinely lasts a lifetime." — the why-block "A kitchen investment that genuinely lasts a lifetime." still renders verbatim, it carries no claim); bang-olufsen-beoplay-ex why-block was ALREADY gone at R (first-person sentence) — meta unchanged ("Premium wireless earbuds with adaptive noise cancellation."). UNCHANGED (16 of 20) — all other rows' meta descriptions byte-identical to the R-tip state. SINGLE-SENTENCE DESCRIPTIONS (owner asked, stated plainly): muji-aroma-diffuser, aesop-resurrection-hand-wash and bang-olufsen-beoplay-h95 now have SINGLE-SENTENCE meta descriptions; beosound-a1 likewise; beoplay-ex's was already single-sentence at R — so FIVE pages emit one-sentence meta descriptions (still non-empty; Google writes no snippet itself). NO page has an EMPTY meta description. U3 REPORT (in-suite, pinned): 3 of 23 emitted titles carry a superlative — [product] away-carry-on "Away Carry-On — Best Travel Luggage | Alaya Insider", [product] bang-olufsen-beosound-a1 "B&O Beosound A1 — Best Portable Speaker | Alaya Insider", [article] best-kitchen-essentials-2024 "The Best Kitchen Essentials for 2024 — Alaya Insider" (this one is ALSO the pending P3 year-class ruling; both rulings can land in one title rewrite). ALL THREE have comparative basis: NONE (every row's test_method is still '' — nothing has written the fields yet). The owner rules once on titles on the principle "a claim may never be stronger than its basis"; note the TASK 15 gate deliberately KEEPS judgment claims in titles when opinion basis exists — extending U1's always-strip rule to titles is a NEW decision that would change away-carry-on + beosound-a1 today. U4 BASIS PROVENANCE AUDIT (report-only, no field touched): (a) CERTAIN-BY-CONSTRUCTION: all 20 prod rows' five basis fields (test_period, test_method, reviewer_name, reviewer_date, verdict) = '' — this deploy's migration default, and no write path sets them yet (INSERT/UPDATE land the payload's value; the editor exposes inputs; nobody has filled any). So NO prod row has test evidence of any kind, comparative or otherwise. (b) OPINION-FIELD VALUES: the public API allow-lists why_we_recommend/best_for/pros/cons out, and /api/admin/* needs a session the agent does not hold — prod values are reported from the LIVE SERVED PAGES (the fields render verbatim; the HTML IS the stored text), full verbatim paste in the session report; the LOCAL Sep-21 snapshot corroborates (e.g. beoplay-ex why_we_recommend "The best-sounding true wireless earbuds we have tested." — the self-certification specimen). HONEST LIMIT: the served pages do not render full_description or seo_description wholesale, so the owner should treat the why/best_for/pros/cons paste as complete for those four fields and verify the two unrendered fields in the admin when convenient. The owner states which rows are backed by real use; nothing filled, rewritten or cleared.
- [x] UNIT U3 CORRECTION (owner vantage, 2026-09-26; this commit): the first U3 inventory scanned SUPERLATIVES only and MISSED le-creuset-dutch-oven's "Buy-It-For-Life" title — an absolute durability claim in the judgment class. Corrected inventory scans ALL claim classes (superlative / buy-it-for-life / soft worth-it): 5 of 23 emitted titles carry a claim — [product] aesop-resurrection-hand-wash "— Worth It?" (SOFT class, opinion basis present: currently BACKED under the title two-tier; owner rules if it goes too), [product] le-creuset-dutch-oven "— Buy-It-For-Life" (bifl class; opinion fields only — NOT evidence under the U1 principle), [product] away-carry-on "— Best Travel Luggage" and [product] bang-olufsen-beosound-a1 "— Best Portable Speaker" (superlative; opinion fields only), [article] best-kitchen-essentials-2024 (superlative + the P3 year class; NO basis of any kind). Boundary case recorded: smart-home-products-2024 "Worth Your Attention" is judgment-adjacent wording matched by NEITHER the gate's soft pattern (worth it) NOR the superlative list (P4 had flagged it [SUPERLATIVE] under a broader sweep taxonomy) — the owner sees it here and rules if it joins. Owner's own reconciliation confirmed h95 title already neutral ("Premium Wireless Headphones"), beoplay-ex/why-block facts as landed. Inventory pinned in-suite; title gate semantics unchanged pending the owner's one-time ruling.
- [x] UNIT V — titles follow the basis rule + the stored-claims report (7e6937f code + 6e999b2 related-cards sweep + f6b1e39 search-payload sweep, ALL canary-proven: x-app-rev 7e6937f, 6e999b2, f6b1e39; red-first 7/7 pasted in transcript). V1 STRUCTURAL RULE (not a slug list): an emitted title carries a claim only when the basis it needs exists — experiential/judgment wording needs the five test fields (testBasis), SUPERLATIVE and BUY-IT-FOR-LIFE wording needs a comparative test_method naming the products compared (comparativeBasis; opinion prose no longer backs bifl — task15 expectation superseded in place with notes), a YEAR needs editorial currency (advertised year == current year AND updated_at inside it — the P3 class ruled into the gate; the owner's refresh act makes the year true instead of removed). Mechanism: claim SEGMENTS drop whole; phrase-excision recovers real descriptor text only; a generic-noun residue bar ("Best Travel Luggage"→generic) drops the segment so the BARE NAME emits and no descriptor is invented; a claim segment that is the title's ONLY content segment keeps its stored neutral words rather than emptying (kitchen article → "The Kitchen Essentials", nothing invented, nothing emptied). ONE gate shape for products and articles, wired at every emission surface found by the sweep: product detail <title>/og, journal detail <title>/og, journal index cards, journal RELATED cards (6e999b2 — the sweep caught a.title raw there and gated it, selecting the basis columns), and the PUBLIC SEARCH PAYLOAD (f6b1e39 — the search page renders a.title/a.excerpt raw so the API response is the emission boundary; the payload now carries gated strings in the page's exact shape; red-first: it shipped "The Best Kitchen Essentials for 2024" ungated). V1 REPORT — before/after (verified on SERVED pages at 7e6937f): away-carry-on "Away Carry-On — Best Travel Luggage | Alaya Insider" → "Away Carry-On | Alaya Insider"; bang-olufsen-beosound-a1 "B&O Beosound A1 — Best Portable Speaker | Alaya Insider" → "B&O Beosound A1 | Alaya Insider"; le-creuset-dutch-oven "Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider" → "Le Creuset Dutch Oven 5.5 Qt | Alaya Insider"; [article] best-kitchen-essentials-2024 "The Best Kitchen Essentials for 2024 — Alaya Insider" → "The Kitchen Essentials | Alaya Insider". The other 16 product titles unchanged byte-for-byte. V2 PATHS BACK (pinned with/without, exact strings, page-level): five fields restore experiential+judgment in titles AND descriptions; comparative test_method restores superlative+bifl in titles AND descriptions (jsonLd included via buildProductSchema). V4 FALLBACK: the chain is seo_description||short_description → EACH candidate gated with its own non-restating basis → promotion AFTER the gate, so an emptied candidate can never smuggle ungated fallback into the SERP (pinned). MEASURED FINDING (owner asked "does the fallback promote why_we_recommend?" — NO, and stated plainly): away-carry-on's meta keeps "A practical, well-designed carry-on for frequent travelers." because that sentence is STORED seo_description copy matching no pattern in the shared list (subjective adjective, not we/our+claim-verb, not a superlative) — the self-certification the U1b guard closed does not recur in the fallback; the subjective stored copy is a V3c enforcement target. V3 STORED-CLAIMS AUDIT (a, b, c): SCAN (a) — process-claim sentences in STORED copy: [product] bang-olufsen-beoplay-ex | why_we_recommend | "The best-sounding true wireless earbuds we have tested." ; [product] bang-olufsen-beoplay-ex | seo_description | same sentence ; [article] best-kitchen-essentials-2024 | content | "After researching dozens of products, these are the kitchen essentials we recommend most confidently." ; [article] aesop-skincare-review | title | "Honest Review: Aesop Skincare Range". Everything else clean (20 products × 9 text fields incl. parsed pros/cons; 3 articles × title/excerpt/content). REACHABILITY (b): beoplay-ex why_we_recommend → admin product editor (Why We Recommend textarea) + the visible why-block IF the basis fields were ever filled (today render-stripped, block dropped); beoplay-ex seo_description → admin editor SEO tab + any future template/JSON using seo_description (public API payload already carries it verbatim); kitchen content sentence → admin article editor Content textarea + /journal page body + search matching; aesop title → admin editor + full-row payloads. NO export/download surface exists in /api/admin/* (grep: no CSV/stream endpoints) — exports would be new surface. ENFORCEMENT PROPOSAL (c, NOT implemented — owner authorizes): in the admin product POST/PUT and article POST/PUT, AFTER validateProductClaims/validateArticleClaims pass (or when saving a draft), run the stored-claim scan over every text field; a process/superlative claim sentence with no basis either BLOCKS the save (strict) or saves with a flagged response (softer) — owner chooses; the editor then shows the offending field + sentence for the OWNER to correct (never auto-cleared, never auto-rewritten). Also blocked-in-transit: a publish whose stored copy would render clean only thanks to render-time stripping is already refused (existing gates); the proposal closes the DRAFT/residual-storage gap. V5 TABLE (all 20, after V1): BARE NAME after stripping — muji-aroma-diffuser ("Muji Aroma Diffuser | Alaya Insider"), bang-olufsen-beoplay-h95 ("B&O Beoplay H95 — Premium Wireless Headphones | Alaya Insider" — neutral descriptor STORED, not invented), le-creuset-dutch-oven ("Le Creuset Dutch Oven 5.5 Qt | Alaya Insider"), away-carry-on ("Away Carry-On | Alaya Insider"), bang-olufsen-beosound-a1 ("B&O Beosound A1 | Alaya Insider"), muji-cotton-bed-sheets, aesop-geranium-body-cleanser, le-creuset-salt-pepper-mills (raw seo_title already name-only); NEUTRAL STORED DESCRIPTOR kept — aesop-parsley-seed-cleanser ("— Gentle Daily Cleanser"), le-creuset-stoneware-mug ("— Daily Luxury"), muji-travel-organizer-set ("— Minimal Packing"), aesop-reverence-hand-balm ("— Deep Moisture"), le-creuset-skillet ("— Versatile Cast Iron"), away-everywhere-bag ("— Versatile Travel Bag"), muji-led-desk-lamp ("— Minimal Workspace Lighting"), bang-olufsen-beoplay-ex ("— Premium True Wireless Earbuds"), muji-stainless-steel-tumbler ("— Daily Commute"), away-toiletry-bag ("— Travel Organization"), muji-ultrasonic-humidifier ("— Quiet & Minimal"); NOTE — aesop-resurrection-hand-wash STILL EMITS "— Worth It?" (soft class, opinion basis present: currently BACKED under the two-tier; the owner's V list did not flag it and no copy was changed; it appears in the corrected U3 inventory for the owner's one-time title ruling). SERP APPEARANCE SUMMARY: 8 titles are bare names, 12 carry neutral stored descriptors, 1 carries soft judgment ("Worth It?") pending the owner's ruling. Rule unchanged: no copy invented anywhere in V; every stripped row's rewrite path is the admin editor (or the five fields / comparative test_method to restore a claim honestly).

## UNIT W rows (2026-09-28)

- [x] UNIT W — CATEGORY TAXONOMY RECONCILIATION (this commit; red-first 11/12 pasted in transcript: every behavioural assertion failed on the missing module + missing wiring). OWNER RULINGS EXECUTED VERBATIM: the pasted list IS the target state ("All 16 as targets — create anything missing as new, no historical mapping" — the list as pasted has 15 entries, counted and reported); "No renames in this unit … no URLs change"; "The existing 8-mains get condensed down: those four extra mains (Fashion, Home, Lifestyle, Travel) move to being children of what replaces them … Existing 40 children aren't touched in THIS unit unless they directly conflict with a chosen main (in which case based on content where they land). Report by unit end with the full 48-category state after"; "Furniture becomes main. Nothing moves in this unit; the 20 demo products stay on their current (drafted) categories until V finishes. When you import, you'll place products on these 16 targets and any product that doesn't map gets rejected at preview by unknown-category." MECHANISM — src/lib/category-taxonomy.ts is THE ONE reconciliation (applyCategoryTaxonomy, the only export), called from initializeDatabase() AND at the end of seedDemoData()'s category block (a fresh host seeds the legacy-shaped tree BEFORE initializeDatabase's call, so the seed itself converges too; idempotent both places). What it does, value-guarded, on EVERY boot: (1) ensures all 15 target mains exist parentless in the pasted order, sort_order 1..15 (the pasted ORDER is part of the target; existing rows are ADOPTED, never renamed — Beauty sort 3→2, Electronics 4→5); (2) ADOPTS a target slug that exists as a sub by PROMOTING it (this is the Shoes & Handbags split's Shoes half — prod's shoes sub becomes the shoes main — and Furniture's explicit promotion; row/id/name/slug unchanged, only parent_id); (3) demotes the four retired mains (home, fashion → home-kitchen; travel → luggage-bags; lifestyle → sports-fitness-outdoors) — rows, names, slugs survive; (4) re-parents ONLY the direct-conflict subs, content basis named per row: skincare→luxury-beauty (Beauty & Luxury spine), headphones/phone-accessories/wearables→electronics (that main stays), travel-tech→luggage-bags (Travel retired), fitness→sports-fitness-outdoors (Lifestyle retired), bags→handbags ("Bags & Handbags" directly conflicts with the chosen Handbags main). NEVER: renames a slug, deletes a row, rewrites display copy, moves a product. RED FLAG MY OWN TEST CAUGHT: the first implementation adopted Shoes as a main while leaving it parented under Fashion — the promotion-on-adoption rule exists because the test demanded the list mean what it says. FIXTURE WAVE (5 suites, 43 tests red at first full run — all pinned to the old tree; contracts taxonomy-independent, re-pinned in place with UNIT W notes): promotion-consistency (resolve-or-insert fixtures + converge via the REAL applyCategoryTaxonomy + auto-reveal re-pinned on an eligible fixture main — a demoted child can never promote, and the test now pins that as CORRECT; sitemap expectations moved to the hierarchical truth incl. /category/home-kitchen/home and /category/luggage-bags/travel); hero-cta-predicate (same convergence; HOME EDIT + TRAVEL EDIT now gated out — see the state report); trending-subtitle (beauty resolved, products FK to the resolved id); task26-projection (projection counts track the live table instead of pinning a taxonomy size — the projection contract now survives any future taxonomy change); archive-server-render (fixture mains moved to guard-* slugs — a NEW fixture class, honestly named, because legacy-named mains collide with target rows; every URL-stability assertion byte-identical in form). HEADER/FOOTER NAV RE-SOURCED (defect the taxonomy surfaced, fix invents nothing): nav was hard-coded to legacy main slugs (fashion/home/beauty/electronics/travel) gated by promotedSlugs — after demotion that renders ZERO category links forever. New getPromotedNavCategories() in the SAME category-promotion module: FEATURED ∩ PROMOTABLE from the DB, ordered by sort_order, labels = the owner's own category names; layout passes navCategories to Header/Footer. Curation stays the admin's is_featured flag; auto-reveal holds; empty featured categories stay hidden. Suite 87/87 suites, 694 passed + 1 skipped + 1 todo; tsc clean.
- [x] UNIT W — FULL 59-CATEGORY STATE AFTER (the owner's requested report; 48 original rows all survive + 11 new mains = 59; NOTHING renamed, NOTHING deleted, products untouched). THE 15 MAINS (pasted order, sort_order 1..15): 1 Home & Kitchen (home-kitchen, NEW) · 2 Beauty (beauty, existing main) · 3 Luxury Beauty (luxury-beauty, NEW) · 4 Baby (baby, NEW) · 5 Electronics (electronics, existing main) · 6 Home Appliances (home-appliances, NEW) · 7 Furniture (furniture, PROMOTED from home child) · 8 Jewelry (jewelry, NEW — the owner's spelling) · 9 Shoes (shoes, PROMOTED from fashion child — the Shoes & Handbags split) · 10 Handbags (handbags, NEW) · 11 Watches (watches, NEW) · 12 Clothing (clothing, NEW) · 13 Sports, Fitness & Outdoors (sports-fitness-outdoors, NEW) · 14 Luggage & Bags (luggage-bags, NEW) · 15 Lawn & Garden (lawn-garden, NEW). THE 44 CHILDREN: under home-kitchen — home (DEMOTED main; keeps living-room, bedroom, kitchen, decor, lighting, organization) and fashion (DEMOTED main; keeps dresses, tops, co-ords, workwear, accessories); under beauty — makeup, haircare, body-care, fragrance, beauty-tools, beauty-wellness (skincare moved out); under luxury-beauty — skincare; under electronics — headphones, smart-home, computers, phone-accessories, wearables, home-tech, audio (all unchanged); under luggage-bags — travel (DEMOTED main; keeps luggage, carry-on, travel-bags, travel-accessories, packing, weekend-essentials) and bags ("Bags & Handbags", re-parented from fashion); under sports-fitness-outdoors — lifestyle (DEMOTED main; keeps lifestyle-wellness, everyday-essentials, desk-office, gifts, self-care, outdoor-living) and fitness (re-parented); under handbags — bags (listed under luggage-bags). CONFLICT-SUB BASIS (the owner's "based on content where they land"): skincare→luxury-beauty (Beauty & Luxury spine); headphones/phone-accessories/wearables→electronics (that chosen main stays); travel-tech→luggage-bags (Travel retired); fitness→sports-fitness-outdoors (Lifestyle retired); bags→handbags (name conflict with the chosen main). PROD CONSEQUENCES AT DEPLOY (mechanism-level, nothing edited by hand): PROMOTABLE MAINS on prod = home-kitchen (9 products via its home child), beauty (4), electronics (3 via audio), luggage-bags (7 via travel's children) — fashion/lifestyle stay hidden (empty), home/travel never promote again (children cannot, by the Unit-L predicate; their replacements carry their products). NAV = featured ∩ promotable → Beauty, Electronics render immediately; Home & Kitchen and Luggage & Bags appear when the owner ticks is_featured on them in Admin → Categories (curation is the owner's flag — NOT set by the agent). HERO: HOME EDIT (/category/home) and TRAVEL EDIT (/category/travel) become gated-out by the O2 predicate (their CTAs target demoted children); 3 of 6 slides render; the OWNER repoints those two slides' CTAs to /category/home-kitchen and /category/luggage-bags in Admin → Homepage (copy stays; agent never edits slide copy). SITEMAP: ex-mains emit (when populated) at hierarchical URLs only — /category/home-kitchen/home, /category/home-kitchen/kitchen, /category/beauty/skincare, /category/luggage-bags/travel; third-level pages (e.g. travel-accessories under travel under luggage-bags) are not emitted by the two-level sitemap query (pre-existing shape; their products still count toward the travel page). CATEGORY URLS: /category/home etc. still resolve — a sub's flat URL follows the category resolver's PRE-EXISTING canonical rule and redirects to /category/<replacement-main>/<slug>; no 404s, no 410s, no redirect map needed (the "no URLs change" ruling holds at the row level; the canonical form of an ex-main URL moves with its demotion). IMPORT PATH: the owner imports onto the 15 target names; any product naming a retired main (Fashion, Home, Travel, Lifestyle) or an unlisted category is rejected at preview by unknown-category, per the ruling — place products on the 16 targets ("16" per the owner's words; 15 in the pasted list) at import time. AWAITING OWNER (nothing invented, nothing done): (1) veto window on the conflict-sub landings and the two adoptions (Shoes promotion is the list's plain reading; Bags & Handbags re-parenting is the named conflict); (2) is_featured ticks for the new mains the owner wants curated; (3) the two hero CTA repoints; (4) V3c enforcement choice (still open from Unit V).

## UNIT X rows (2026-09-28)

- [x] UNIT X — CATEGORY VOCABULARY GUARD, post-W (this commit; guard unit by owner ruling X2 — "empty mains are indexable, empty subs are noindexed-follow … LEFT as-is" — so the suite is born-green against the committed tree and the unit's RED is the DEPLOYED-VOCABULARY precondition, pasted raw: the prod /api/categories read at X start returned the LEGACY 48-category tree and the canary held x-app-rev: b51af12 through every poll since the W push — prod does not yet serve the W vocabulary). X5 DEPENDENCY-STALL LINE, in so many words: **X is green against the post-W committed state but asserts W success-path correctness ONLY, not failure-path-operating-correctness, because the full W canary has not run against THIS build yet; the W failure modes are first-looked-later, and the stall is open to verify with no alibi used.** THE OWNER'S FOUR RULINGS EXECUTED: "X on top of W" (X1b's rename order REPORTED not executed — no Tech main and no Luggage main exists anywhere; Electronics was adopted by W and luggage-bags was minted new, so there is nothing to rename and no 301 to code; the W "no renames" ruling is confirmed by applying only where nothing exists, state-first guard-second); "empty pages leave as-is" (the thin-sub noindex regime is pinned untouched: isThin = parent_id IS NOT NULL AND productCount = 0 → robots {index:false, follow:true}; empty mains carry NO robots restriction and render the honest empty state); "pin mechanism, not 55" (X5c's 55 is unreachable arithmetic on every honest distribution — the tests pin SET MEMBERSHIP and REPORT the computed count with its breakdown); "proceed, report stall" (this row). RED-FIRST PASTE (raw): first run of unit-x-vocabulary.guard.test.ts = 14 failed / 14 total — and the failures were not fixture noise: the fresh-boot chain (initializeDatabase → seedDemoData) had NEVER been run by any suite, and it CRASHED: FOREIGN KEY constraint failed at seed-demo's category loop. ROOT CAUSE (a real W defect caught by X's precondition, fixed this commit): initializeDatabase's reconciliation creates beauty/electronics (and the conflict subs) BEFORE seedDemoData runs; the seed's blind mint-then-INSERT-OR-IGNORE pattern dropped the existing rows but kept the PHANTOM uuid in its map, so every child insert FK-referenced a nonexistent parent — on a fresh host with foreign_keys = ON the boot DIES, with pragma off it would silently orphan. FIX: the seed loop RESOLVES pre-existing slugs first (SELECT id by slug) and mints only genuinely-new rows; the map always points at the real row. This is the failure-path class the stall line covers — a fresh-host boot is now PROVEN by test instead of assumed. NAV SUPERSESSION (X3, owner words "auto-hidden-by-default in nav/footer, auto-reveal by the same structure as products"): W's getPromotedNavCategories was featured ∩ promotable; X rules the nav reveals on THE ONE PREDICATE ALONE — the is_featured filter is REMOVED from the nav source (supersession noted in place; homepage tiles keep the featured curation; the X4 cycle pins nav+footer+homepage+sitemap flipping together). X1b THE 301 DEBT, STATED AND CODED NOWHERE (owner order): demoted-main flat URLs still resolve (the pre-existing redirect rule: /category/home → /category/home-kitchen/home, /category/travel → /category/luggage-bags/travel — pinned by test), but legacy TWO-SEGMENT canonical URLs are NO LONGER ATTAINABLE and would 404 post-deploy: /category/home/kitchen, /category/home/bedroom, /category/home/decor, /category/home/lighting, /category/home/organization, /category/home/living-room, /category/home/furniture, /category/travel/luggage, /category/travel/carry-on, /category/travel/travel-bags, /category/travel/travel-accessories, /category/travel/packing, /category/travel/travel-tech, /category/travel/weekend-essentials, /category/fashion/dresses, /category/fashion/tops, /category/fashion/co-ords, /category/fashion/workwear, /category/fashion/shoes, /category/fashion/bags, /category/fashion/accessories, /category/lifestyle/*, /category/beauty/skincare (skincare re-parented) — SHARPEST ITEM: the resolver redirects a flat sub at its DIRECT parent, so /category/kitchen now emits REDIRECT → /category/home/kitchen, a URL that itself 404s (redirect-into-dead). Prod's live sitemap currently carries /category/home/kitchen + /category/travel/luggage (verified in the 56-URL read) — these two IN-BOUNDS break at deploy. NOTHING coded: the owner rules once (301 map in the category catch-all vs accept-the-404s; a third-level sitemap query would also cover the pages but is a separate decision). X6 REPORTS (in-suite, raw console): (1) sitemap at ZERO published products = 15 URLs: the 11 fixed pages + 4 seeded journal articles, ZERO product URLs, ZERO category URLs — "what IS in" pinned as sets, never a number; (2) the THREE-TREE seed truth: 16 probe products distributed over home-kitchen/beauty/electronics trees reveal EXACTLY those three mains + 2 second-level pages (/category/home-kitchen/home, /category/electronics/audio) — BOUNDARY REPORTED: the pre-existing sitemap emits TWO levels only, so third-level pages (kitchen, skincare, … under the demoted/adopted parents) do NOT emit while their products DO; (3) the 48→15 concept map: the owner's 16-name canon selects the main-level vocabulary; the legacy 48 rows all survive beneath it (0 deleted, 0 renamed) — every legacy slug maps to either an adopted main (beauty, electronics, shoes, furniture), a replacement main (home-kitchen, luxury-beauty, luggage-bags, sports-fitness-outdoors), or a child retained under its parent (44 children listed in the W row above). Suite 88/88, 708 passed + 1 skipped + 1 todo; tsc clean. PROD STATE PRE-X (read live at X start): canary b51af12 (W UNDEPLOYED — stall continues), sitemap 56 URLs (20 products, 5 brands, 4 collections, 2 compares, 4 journal, 12 category URLs incl. the two soon-dead /category/home/kitchen + /category/travel/luggage), categories API = legacy 48-row tree.
- [x] UNIT X RULING — GRANDCHILD 404s ACCEPTED (owner, 2026-09-28, closes the X1b question): "Accept the 404s — no code." At deploy, the ~19 grandchild category pages (children of the demoted mains: kitchen, bedroom, decor, lighting, organization, living-room, dresses, tops, co-ords, workwear, accessories, luggage, carry-on, travel-bags, travel-accessories, packing, weekend-essentials, wellness, everyday-essentials, desk-office, gifts, self-care, outdoor-living) become unreachable in EVERY URL form — the flat URL 307s into the dead set (measured live by the owner pre-deploy: /category/kitchen → 307 → /category/home/kitchen → 200 TODAY, 404 at deploy), the legacy two-segment form 404s, and the true path is three segments (/category/home-kitchen/home/kitchen) which the resolver has never supported — and that state is ACCEPTED: no 301 map, no resolver extension, no third-level sitemap query, no W2 flatten. Consequences owned by the ruling: soft 404s only — products and all eight emitted category pages are unaffected, the sitemap self-corrects at the next build (12 → 8 category URLs, total 56 → ~52), and there is no inbound-link equity to rescue on a young site. DURABILITY: the dead set stays pinned as DEAD by unit-x-vocabulary.guard.test.ts ("NO LONGER ATTAINABLE" test) — any future change that resurrects those URLs fails the suite and forces a fresh ruling. The owner's four prod measurements at ruling time (canary b51af12; the kitchen chain; /category/travel 200; /category/luggage 307; the four sitemap listings /category/home/kitchen, /category/travel, /category/travel/luggage, /category/travel/travel-accessories) reconciled EXACTLY with the X1b report — no corrections needed.

## UNIT Y rows (2026-09-28)

- [x] UNIT Y — THE 301 DEBT, PAID (this commit; owner order: "Land this BEFORE the owner restarts, so W+X+Y go live in one boot"). SUPERSESSION ON THE RECORD: the X ruling "accept the 404s" is superseded by THIS unit — the owner's Y order pays the debt instead; the X suite's dead-set pin was re-pointed in place to assert the PAYMENT (legacy URLs must answer Y_PERM; a regression to 404 = Y map removed; a regression to the legacy tree = map stale — both fail). Y1 ENUMERATION + Y2 THE MAP: src/lib/category-redirects.ts is THE ONE hand-audited table — 58 entries, permanent 308, each resolving in EXACTLY ONE hop to a live 200 target. LEGACY URL → LIVE TARGET TABLE (the full audit; classes: (a1) two-segment under a demoted main, (a2) re-parented child, (b) grandchild FLAT url, (c) demoted flat main): home/kitchen→home-kitchen/home/kitchen · home/bedroom→home-kitchen/home/bedroom · home/decor→home-kitchen/home/decor · home/lighting→home-kitchen/home/lighting · home/living-room→home-kitchen/home/living-room · home/organization→home-kitchen/home/organization · home/furniture→furniture (PROMOTED: shorter new-main path) · travel/luggage→luggage-bags/travel/luggage · travel/carry-on→luggage-bags/travel/carry-on · travel/travel-bags→luggage-bags/travel/travel-bags · travel/travel-accessories→luggage-bags/travel/travel-accessories · travel/packing→luggage-bags/travel/packing · travel/travel-tech→luggage-bags/travel-tech (re-parented direct) · travel/weekend-essentials→luggage-bags/travel/weekend-essentials · fashion/dresses→home-kitchen/fashion/dresses · fashion/tops→home-kitchen/fashion/tops · fashion/co-ords→home-kitchen/fashion/co-ords · fashion/workwear→home-kitchen/fashion/workwear · fashion/shoes→shoes (PROMOTED) · fashion/bags→handbags/bags (re-parented) · fashion/accessories→home-kitchen/fashion/accessories · beauty/skincare→luxury-beauty/skincare · lifestyle/lifestyle-wellness→sports-fitness-outdoors/lifestyle/lifestyle-wellness · lifestyle/fitness→sports-fitness-outdoors/fitness (re-parented direct) · lifestyle/everyday-essentials→sports-fitness-outdoors/lifestyle/everyday-essentials · lifestyle/desk-office→sports-fitness-outdoors/lifestyle/desk-office · lifestyle/gifts→sports-fitness-outdoors/lifestyle/gifts · lifestyle/self-care→sports-fitness-outdoors/lifestyle/self-care · lifestyle/outdoor-living→sports-fitness-outdoors/lifestyle/outdoor-living · the 25 grandchild FLAT urls (kitchen, bedroom, decor, lighting, living-room, organization, dresses, tops, co-ords, workwear, accessories, luggage, carry-on, travel-bags, travel-accessories, packing, weekend-essentials, travel-tech, lifestyle-wellness, fitness, everyday-essentials, desk-office, gifts, self-care, outdoor-living)→their W-tree full paths · home→home-kitchen/home · fashion→home-kitchen/fashion · travel→luggage-bags/travel · lifestyle→sports-fitness-outdoors/lifestyle. "NO TARGET — INTENTIONALLY DEAD" (the owner's structure-rule: a URL never emitted as a working page gets none): none — every legacy URL the web could have seen IS mapped; the only category URLs with no entry are ones that DO NOT DIE (beauty/* and electronics/* two-segment URLs — parents stayed mains; flat subs whose direct parent survives: makeup, haircare, body-care, fragrance, beauty-tools, beauty-wellness, skincare, bags, travel-tech, fitness, shoes, furniture — their pre-existing 307 lands on a live 200). ENABLING MECHANISM (minimal, discovered by the red run): the map's three-segment targets required a THREE-SEGMENT branch in the category resolver (main/sub/sub — it handled 1-2 only; unknown chains still 404, nothing invented). The catch-all consults the map FIRST in BOTH generateMetadata and the page, before the flat-307 rule; permanentRedirect (308) is used, never redirect. CHAINS FORBIDDEN BY CONSTRUCTION, VERIFIED BY TEST: no target is itself a map key, an ex-main flat URL, a non-category URL, or a placeholder (test: Y2 block). Y4 RED-FIRST PASTE (raw): first run = 61 failed / 3 passed (64 total) — no map module, no wiring; second failure wave caught TWO of my own audit errors before they shipped: travel-tech's true path is TWO segments (W re-parented it direct, like fitness) and the X populated-sub probe used beauty/skincare which now correctly 308s (probe moved to makeup). GREEN: 79/79 across the X+Y suites — every one of the 58 map entries tested individually (test.each): the URL answers Y_PERM EXACTLY ONCE with the audited target AND the target renders a live page (NOT_FOUND forbidden, redirect forbidden, real HTML >500 chars — empty-state pages count as live 200s). Also pinned: all four OLD-SITEMAP category URLs resolve (none 404); genuinely unknown /category/* slugs (never-existed, home/never-existed, home-kitchen/never-existed) keep the standard dead-end — NO guessed redirect; flat subs under surviving mains KEEP the 307 rule; Y3 SITEMAP HYGIENE: zero sitemap category URLs are map keys or ex-main flats, and EVERY emitted category URL renders 200 DIRECTLY (no redirect-enders) — set membership, never a count. Suite 89/89 suites, tsc clean (marker ritual run at the Y tip). Y5 DEPLOY SEQUENCE (the owner follows ONCE): (1) this push is Y's tip; (2) owner restarts the hPanel app; (3) agent re-reads the canary — EXPECTED x-app-rev = this commit's short sha; if the canary still reads b51af12 after a VERIFIED restart, report HOST-DEPLOY-STALL with the exact value + timestamp (never "deploy broken"). Y6 FIRST-BOOT EVIDENCE PROTOCOL: the restart is the first real execution of the seed-reconciliation path X fixed — on boot, capture the log tail and verify: initializeDatabase() completes; applyCategoryTaxonomy finds pre-existing slugs (the resolve-first seed path); NO "FOREIGN KEY constraint failed" (the phantom-uuid defect X caught); public surfaces 200 immediately after boot. IF THE BOOT DIES: the log tail IS the report; nothing else gets attempted.
- [x] UNIT Y2 — HOST BUILD FAILURE DIAGNOSED AND FIXED (owner-authorized hotfix, this commit). RECLASSIFICATION ON THE RECORD: the owner's hPanel log (pasted 2026-09-28) shows "Last GOOD build b51af12; FIRST failed build 1f84c2bc (Unit W) 11:10; then 5aef17e8 12:55 failed, b7701c0e 14:33 failed, 7fe62853 14:55 failed (+ retry 14:58)" — this was NEVER a deploy stall; every push HAS been building and every build since W has FAILED. The agent's earlier HOST-DEPLOY-STALL framing is RETRACTED. PROD INTEGRITY THROUGH THE FAILURES (probes at diagnosis): categories API still returns the legacy 48-row tree, sitemap still 56 URLs, canary b51af12 serving — no failed build wrote the prod DB; the no-production-writes rule held through all four failures. MECHANISM (repo-side evidence, no guessing): /sitemap.xml sat in .next/prerender-manifest.json — next build EXECUTES it — so the build ran ensureDbReady() -> the full boot chain, and W's applyCategoryTaxonomy is the FIRST UNCONDITIONAL DB WRITE in that path (all 15 pre-W boot statements are try/catch-swallowed ALTERs or count-guarded seeds); the host build process cannot write the live prod DB (held by the serving process, WAL) -> prerender throws -> build fails. PROOF the build executes the reconciliation: the LOCAL data/alaya.db flipped 48 -> 59 rows during the agent's marker-ritual builds (no test or script touches that file) — local builds survived because the local DB is writable; the host's is not. THE FIX (removes the class): (1) src/app/sitemap.ts carries export const dynamic = 'force-dynamic' — next build never executes the DB-reading sitemap again (it regenerates per request; revalidate kept for the framework cache; the hcdn edge no-stores everything anyway per the TASK 11 verdict — zero caching loss); (2) applyCategoryTaxonomy DEFERS LOUDLY under NEXT_PHASE=phase-production-build — console.warn names the skip and the reason, then returns; NEVER silent (silently-wrong is the banned failure mode); ONE guard inside the function covers both call sites (schema.ts + seed-demo.ts); the migration is a RUNTIME-boot act, which is where it always belonged. RED-FIRST PASTE (raw): unit-y2-build-phase.guard.test.ts first run = 4 failed / 4 total (reconciliation still wrote under the build phase; manifest still listed /sitemap.xml; no guard in source). Honest fix en route: the suite's own fixture collided on a shared tmp path (table already exists) — per-test unique paths, agent error not product error. GREEN: 4/4 incl. the behavioural manifest pin (the stale on-disk build output was regenerated by the Y2 marker-ritual build — the pin now asserts the REAL manifest excludes /sitemap.xml and stays green for every future build). Full suite 90/90 suites; tsc clean; marker re-stamped at the Y2 sha. DEPLOY SEQUENCE UNCHANGED (Y5): owner restarts; expected canary = the Y2 tip sha; the FIRST BOOT now performs the category migration (the build no longer touches it) — Y6's first-boot protocol applies verbatim, and the boot log should show the reconciliation running at runtime.
- [x] UNIT Y3 — Y2 MECHANISM FALSIFIED AS THE BLOCKER (owner-controlled observation, 2026-09-28, on the record): "Y2 shipped: sitemap no longer prerendered (manifest-proven), no build-time DB access possible. Result: IDENTICAL failure. Same module. Same 'process exited before we could connect, exit status: 0'. Conclusion: the DB write was a real defect — but not THE blocker. Falsified cleanly." THE FALSIFICATION IS ACCEPTED IN FULL; the agent's build-time-DB-write diagnosis stands as a REAL defect fixed (the local 48→59 DB flip proved the build executed the reconciliation) but NOT as the host blocker. THE DECISIVE NEW FACT in the owner's paste: EXIT STATUS 0. A failing build exits non-zero; exit 0 means the command hPanel ran COMPLETED SUCCESSFULLY and the process exited — hPanel then could not CONNECT to a serving process. This reclassifies the host failure from "build fails" to "post-build connect fails": the prime suspect moves to the hPanel APP CONFIGURATION (the startup/deploy command text — the standing OWED item "hPanel reads: startup command" was never returned), with the leading concrete hypothesis: the deploy/startup command runs a command that EXITS (e.g. npm run build — which exits 0 on success) where hPanel expects a LONG-RUNNING server to connect to. A next start process never exits on success, so a correct startup command cannot produce this signature. Repo-side facts that bound the problem: npm run build on the committed tree exits 0 (marker ritual, four times); next start on the committed tree serves (slash-tombstone contract suite runs REAL next start servers); nothing in W..Y2 touches package.json, scripts, or the startup path. NO FURTHER CODE until the owner returns the two hPanel facts (startup command text; whether the log shows the build completing before the exit message) — no guessing past the evidence.

## UNIT Z rows (2026-09-28)

- [x] UNIT Z — HOST BUILD DEATH, THIRD ITERATION (owner frame: "Treat the module as incidental until proven otherwise; treat process-spawn/ceiling and version-drift as the live suspects"). REMAINING SIGNATURE: deterministic death at the FIRST Turbopack child-process spawn (evaluate_webpack_loader) at the same CSS module across FIVE builds. Z-CHECK FACTS (LOCAL-GREEN-ONLY unless labelled): (a) package-lock.json IS committed (lockfileVersion 3, next resolved 16.3.2, react 18.3.1) AND package.json pins "next": "16.3.2" EXACT (no caret) — if the host install honors the lockfile, Next CANNOT have floated between b51af12's green and W's first red; the remaining drift candidate is the host NODE version (owner's log comparison decides; local node v24.16.0). (b) local npm ls next = 16.3.2 — the version building green locally EQUALS 16.3.2. (c) NO LOCAL REPRO of the host failure exists — every commit W..Y3 is validated by exactly ONE channel (the owner's deploy attempt); all Z2a claims are LOCAL-GREEN-ONLY until the owner's redeploy. (Z1-scope, stated as ordered: git diff b51af12..HEAD touches NO .css/tailwind/postcss file — nothing in W..Y2 went near the failing module.) Z3 (owed, delivered): npm audit --omit=dev = 3 findings — CRITICAL: next 16.0.0-16.3.2, TWO unauthenticated RCEs: GHSA-p293-qw3h-jr36 (windows-hosted servers — host OS is an owner fact) + GHSA-2xp9-vwfh-vxw4 (Image Optimization AVIF path — DISABLED by our own config: images.unoptimized true, so this one is REACHABLE-NO by construction); HIGH: multer <=2.2.0 (4 DoS classes on the upload surface) + sharp <0.35.4 (likely unreachable under unoptimized images); fix paths named (next@16.3.6 outside the stated range — OWNER's call, no mass-bump in this unit). Z2a — THE ONE VARIABLE, WITH INSTALLED-SOURCE PROVENANCE (the owner's named options RENAMED per the installed 16.3.2): config-shared.d.ts:604 turbopackPluginRuntimeStrategy?: 'workerThreads' | 'childProcesses' — doc verbatim: "Selects the backend used by Turbopack for Node.js evaluation, e.g. webpack loaders, Babel, or PostCSS. This defaults to 'childProcesses', which creates a pool of child node.js processes and communicates with them over sockets. 'workerThreads' runs the same work in worker threads instead." — THE SIGNATURE MATCH: the first evaluate_webpack_loader child spawn IS this default strategy's documented behavior; moving it to workerThreads removes the spawn path the death sits on. cpus?: number (:477, schema :218) = pool cap. workerThreads?: boolean (:481, DEFAULT FALSE at :1757) — the owner-named option is a DIFFERENT knob, already false; pinned as a labelled NO-OP per the order. Shipped: experimental { turbopackPluginRuntimeStrategy: 'workerThreads', cpus: 1, workerThreads: false } — build-only (loader evaluation + pool size at build; zero runtime impact), no version change, no other key touched. LOCAL VALIDATION: npm run build exit 0 with the new config; manifest unchanged (no sitemap prerender); suite 777 passed + 1 skipped + 1 todo; tsc clean; marker stamped. HOST-VALIDATED: PENDING the owner's redeploy — pass/fail pastes to the ledger. Z2b PRE-STAGED (one commit, ONLY after Z2a fails identically on-host): build script becomes next build --webpack && node scripts/write-build-marker.mjs (webpack evaluates loaders in-process/threads — no child-process spawn at all — the surgical bypass for THIS signature); parity proof required BEFORE push: identical emitted route sets between the two engines (diff pasted empty) + suite green against the webpack build. Z-VERSION (conditional, supersedes Z2a/Z2b in its commit if triggered): owner's log comparison showing a Next/Node version change between last green and first red makes version pinning the single change. ONE CHANGE PER DEPLOY CYCLE stands.
- [x] UNIT Z2b — THE SURGICAL BYPASS SHIPPED (this commit; owner order: only after Z2a failed identically on-host, which the owner's attempt-6 datum delivered). THE MOVED FAILURE POINT PROVES THE MODULE INCIDENTAL: attempts 1-5 died at CategoryShowcase.module.css [app-rsc]; attempt 6 (with Z2a's workerThreads strategy) got PAST it and died at HeroCarousel.module.css [app-ssr] — same signature ("creating new process / exited before we could connect, exit status: 0"). Reading: the death follows the SPAWN, not the code; a child that starts, fails its host-side IPC handshake, and exits CLEANLY (exit 0); the module is incidental, the frame's process-spawn suspect is the live one. Z2b: package.json build script = "next build --webpack && node scripts/write-build-marker.mjs" — webpack evaluates loaders IN-PROCESS/THREADS (no Turbopack child-process socket path at all). CLI flag verified in the installed 16.3.2 (dist/lib/bundler.js parseBundlerArgs: setBundlerFlag(1, '--webpack')); SAME SOURCE also proves parseBundlerArgs DEFAULTS TO TURBOPACK when nothing is configured ("The default is turbopack when nothing is configured" -> TURBOPACK='auto', return 0) — the host builds W..Z2a ran Turbopack as documented. PARITY PROOF — with an honest FALSE-PARITY CATCH on the record: the first diff run printed "ROUTES IDENTICAL" and was GARBAGE — bash cp wrote to MSYS /tmp while node -e (a Windows process) resolved /tmp to C:\tmp, found nothing, threw, and diff compared EMPTY-vs-EMPTY; the cross-wired-evidence class the ledger already warns about, caught because the thrown errors were pasted and read. REDONE with a project-local scratch dir both engines wrote: turbopack routes 136 == webpack routes 136 (node-computed diff EMPTY), webpack deterministic across reruns (136 == 136), prerender sets equal — parity PROVEN, not asserted. LOCAL VALIDATION: webpack build exit 0; suite 777 passed + 1 skipped + 1 todo (two pins superseded in place — build-marker.test.ts + app-rev.guard.test.ts pinned the exact build-script string; the intent "marker chains after EVERY build" unchanged, --webpack noted); tsc clean; marker stamped at the Z2b tip. RUNTIME IMPACT OF THE ENGINE CHANGE (stated): none at runtime — same emitted route set, same prerender set, same server; --webpack is a BUILD-TIME bundler selection only. Z2a's experimental keys STAY in next.config.mjs (harmless under webpack — Turbopack-only knobs, no webpack interaction) so the two variables are not conflated in any future revert. HOST-VALIDATED: PENDING — the owner redeploys once; pass opens the whole queue (W..Z2b) in one boot; identical fail moves the suspect to the host environment itself (spawn sandbox / antivirus / Node version line from the Z-VERSION comparison), not the repo.
- [x] UNIT Z DEPLOY VERIFICATION (2026-09-28, agent live probes after the owner's successful boot of the Z2a build): THE QUEUE IS LIVE — canary x-app-rev: 88191e4 (Z2a) with the BEHAVIORAL discriminator proving the new stack actually BOOTS (canary fallback self-dating hazard checked per its own rule): /api/categories = 59 rows with home-kitchen/luggage-bags/luxury-beauty present (the W reconciliation RAN at runtime boot, exactly as Y2 designed — build-time writes gone, boot-time migration happened); Y's 308 map LIVE: /category/kitchen -> 308 -> /category/home-kitchen/home/kitchen (200, the three-segment resolver branch live), /category/travel -> 308 -> /category/luggage-bags/travel; Y3 hygiene LIVE: sitemap 51 URLs, ZERO legacy category entries; hero gates LIVE: HOME EDIT + TRAVEL EDIT + STYLE EDIT all absent from the homepage (3 of 6 slides render, as predicted at W). TIMELINE RECONCILED: the owner's "attempt 6 failed" report was followed by a successful boot of the SAME Z2a tree — six spawn failures then a pass on identical config is itself evidence the Turbopack spawn death was ENVIRONMENTAL/flaky, which is exactly what Z2b (9993917, queued, not yet deployed) makes deterministic: webpack evaluates loaders with no child-process spawn path at all. Z2b deploys in the owner's NEXT cycle; its value is build determinism, not behavior change (route parity proven). REMAINING OWNER ITEMS: Z2b in the next deploy cycle; the Z-VERSION log comparison (Next/Node lines good-vs-bad) still owed for the record; next@16.3.6 critical-RCE authorization (Z3); V3c choice; is_featured ticks + hero CTA repoints (now visible on prod: the two gated slides return when their CTAs are repointed to live mains).

## SECURITY ROW (2026-09-28, owner-authorized via the annotated inventory)

- [x] SECURITY — NEXT 16.3.6 + the audit cleared to ZERO (this commit; the owner's annotated inventory IS the authorization: "AVIF RCE ← the one that matters", "windows-hosted ← n/a on Linux, patched gratis" — which also records HOST OS = LINUX on the ledger for the first time, "multer ← your import upload path"). BEFORE (full audit): next 16.0.0-16.3.2 CRITICAL (2 unauthenticated RCEs: GHSA-p293-qw3h-jr36 windows-hosted, GHSA-2xp9-vwfh-vxw4 Image-Optimization AVIF), multer <=2.2.0 HIGH x4 (DoS multipart field names / fd leak / fileFilter race / array index — the import upload path), sharp <0.35.4 HIGH (libheif), js-yaml 4.0.0-4.3.1 HIGH (CPU exhaustion — DEV-ONLY, eslint toolchain, absent from --omit=dev). AFTER: next 16.3.6 EXACT (the pin moved deliberately — 16.3.6 is outside the old stated range, so package.json changed with the lockfile; NOT a mass-bump: npm's own fix resolution), multer 2.4.0 (in-range ^2.2.0), sharp 0.35.5 + js-yaml 4.3.2 (transitive). `npm audit` = 0 vulnerabilities; `npm audit --omit=dev` = 0. VALIDATION: suite 777 passed + 1 skipped + 1 todo across THREE runs (one earlier failure did not reproduce in three subsequent runs — flaky-test watch item named, not blocking); tsc clean; webpack build green; route manifest 136 = the Z2b count (no surface change). The AVIF RCE reachability note is CORRECTED on the record: the agent's earlier "unreachable by construction via images.unoptimized" framing is downgraded — a config flag is not a security boundary and the owner's inventory overrides it; the patch, not the config, closes it.

## UNIT AA rows (2026-09-28) — PR #4 disposition + the reachability report

- [x] UNIT AA — THE MERGE CHECK FIRED: PR #4 IS A STALE SUPERSEDE (owner ruled: CLOSE AS SUPERSEDED). The unit's premise ("after the owner merges PR #4") was checked BEFORE any merge work, and failed: origin/main tip = 06eae73 (the agent's 2026-09-28 security commit, ALREADY DEPLOYED, canary-proven) — PR #4 was never merged. The PR branch (fix/patch-vulnerabilities-575dfec3-1790594097, one commit 7e64f7a "fix: patch Node.js security vulnerabilities") forked from 88191e4 (Z2a) — BEFORE the agent's security commit existed. VERBATIM DELTA (AA1's paste duty, from git diff origin/main...PR): package.json ONLY (no lockfile change) — "multer": "^2.2.0" -> "^2.3.0"; "next": "16.3.2" -> "16.3.3". Main already ships STRICTLY NEWER: next 16.3.6 exact, multer 2.4.0, lockfile committed, audit zero, deployed. Merging as-is = conflict on both changed lines + regression to 16.3.3/2.3.0 + lockfile float. SECURITY HONESTY: the PR DOES close both RCEs (the advisory range 16.0.0-16.3.2 ends below 16.3.3) — it is superseded, not wrong. DISPOSITION (owner ruling): CLOSE AS SUPERSEDED — the GitHub close is the owner's click (the agent holds no PR-write path); Dependabot will not re-open while the resolved range satisfies the advisories. This row is the audit trail for that close.
- [x] UNIT AA4 — REACHABILITY REPORT, evidence-quoted (replaces the abstract Z3 ask; corrects the owner's inventory annotations where the code disagrees): (a) NEXT/IMAGE — next.config.mjs verbatim: images { unoptimized: true }; next/image imports across ALL of src/: ZERO (count 0). The Image Optimization path is DOUBLY DARK — no optimizer configured AND no caller exists. The patch (16.3.6) closes it regardless, per the standing config-is-not-a-boundary ruling. (b) MULter — declared in package.json but NEVER IMPORTED anywhere in src/ (grep count 0); the upload route parses native req.formData() (src/app/api/upload/route.ts:19). The inventory's "your import upload path" annotation is CORRECTED: multer is a DEAD DEPENDENCY on this codebase — exposure zero by non-use, the four DoS classes unreachable. Hygiene candidate for a future unit: drop the dependency (no silent edits inside a security unit — recorded, not done). (c) SHARP — transitive only (zero src/ usage); invoked solely by Next's image optimizer -> unreachable as configured (see a); combined exposure of the optimization surface: dark. (d) INTERIM MITIGATION — MOOT: no build block exists (deploys flowing), exposure already zero, patch live. Nothing to rank; the owner ruled on nothing because nothing needed ruling.
- [x] UNIT AA5 — POST-MERGE AUDIT + LEDGER CORRECTION: npm audit = 0; npm audit --omit=dev = 0 (both on current main 06eae73). Zero critical remain; nothing left to name. CORRECTION ON THE RECORD: the earlier "3 vulnerabilities" count was the --omit=dev view; the fuller listing adds js-yaml 4.0.0-4.3.1 (HIGH, CPU exhaustion — DEV-ONLY, the eslint toolchain, invisible to --omit=dev) — also cleared now (transitive 4.3.2). AA2 (reprove the foundation) was ALREADY satisfied post-bump: suite 90/90 suites / 777 passed across three consecutive runs + tsc clean + webpack build green at 16.3.6 — no correction commit needed. AA3 (deploy-as-security-fix) superseded by events: the security commit 06eae73 deployed cleanly the same day (canary 06eae73, sitemap stable at 51) — outcomes (b) spawn-kill and (c) other-failure never materialized; Z2b's webpack build is what the host now runs.
- [x] OWNER-VERIFIED CLOSURE (2026-09-28, the owner's independent measurements pasted; reconcile with the agent's probes): canary x-app-rev: 06eae73 (the security tip — "was b51af12 all day — NEW VERSION SERVING"; the AA ledger commit 2890ae2 rides the next cycle, docs-only); categories API = EXACTLY the 15 mains (baby, beauty, clothing, electronics, furniture, handbags, home-appliances, home-kitchen, jewelry, lawn-garden, luggage-bags, luxury-beauty, shoes, sports-fitness-outdoors, watches) — the W reconciliation VERIFIED by the owner; /category/travel -> 308 -> /category/luggage-bags/travel ("your 301 map, live, single hop"); /category/furniture -> 200 (promoted main live); sitemap 51 URLs / 7 category entries, legacy URLs gone. RECONCILIATION CORRECTION (agent's prediction vs owner's measurement): the agent's pre-deploy ledger predicted 8 category entries incl. /category/beauty/skincare — the live truth is 7, because W re-parented skincare under luxury-beauty, which is EMPTY (0 published products): luxury-beauty promotes nothing and skincare emits nowhere; beauty keeps its 4 products via direct category_id rows (main entry only, no populated direct subs). 2 (home-kitchen + home) + 1 (beauty) + 2 (electronics + audio) + 2 (luggage-bags + travel) = 7. The owner's measurement supersedes the prediction; the X-suite set-membership pins are distribution-dependent and were validated against the three-tree probe, not this exact prod spread — no code action. ARC CLOSED: W -> X -> Y -> Y2 -> Y3 -> Z2a -> Z2b -> security -> AA, all deployed, owner-verified, and pinned by 90/90 suites.

## UNIT AC rows (2026-09-28)

- [x] UNIT AC — FOUR SMALL RULINGS, ONE COMMIT (red-first: unit-ac-rulings.guard.test.ts first run = 13 failed / 3 passed of 16; the four remaining reds after the first implementation wave are pasted raw in the transcript with full homepage HTML received-strings). AC1 HERO REPOINT (target-only, copy untouched — verbatim stored strings verified: HOME EDIT headline "Small Changes. A Better Home." / description "Thoughtful upgrades for spaces that feel more like you." unchanged; TRAVEL EDIT headline "Pack Better. Travel Lighter."): src/lib/hero-slide-ctas.ts = HERO_SLIDE_CTA_REPOINTS + refreshHeroSlideCtas(db) — value-guarded, target-only, idempotent: an eyebrow row whose primary_cta_url EXACTLY equals the legacy value is repointed to the target (HOME EDIT /category/home -> /category/home-kitchen, TRAVEL EDIT /category/travel -> /category/luggage-bags); a row already carrying the target or any other value is never touched; returns the moved count. Wired into initializeDatabase AFTER applyCategoryTaxonomy (order matters: the reconciliation must exist before slides reference its mains), following the seedPages template-refresh precedent. SEED CORRECTED TOO (schema.ts hero rows at ~:502 — INSERT OR IGNORE never updates existing rows, so fresh hosts must be born correct): seed CTAs repointed to the two targets, copy bytes untouched. THE O2 GATE REMAINS THE SINGLE AUTHORITY — no slide states a target the gate would refuse: STYLE EDIT (/category/fashion, fashion EMPTY) stays gate-hidden while the two repointed slides render (their target mains carry products). RENDER PROOF pinned honestly at the unit level: the carousel server-renders content for the CURRENT slide only and aria-labels for the rest, so the suite asserts (a) gateHeroSlides admits HOME EDIT + TRAVEL EDIT and refuses STYLE EDIT over the real published rows, (b) the homepage HTML carries the aria-labels "Slide N of M: Small Changes. A Better Home." / "Pack Better. Travel Lighter.", (c) the current slide's content renders, (d) STYLE EDIT's headline appears NOWHERE (no label, no content). AUTO-REVERSAL proven: drafting every product reachable from home-kitchen's tree re-hides the slide (the SAME gate, no cache), republishing re-reveals. PROD CONSEQUENCE at next boot: hero goes 3 -> 5 of 6 slides (CURATED THIS SEASON, BEAUTY PICKS, SMART LIVING + HOME EDIT + TRAVEL EDIT; STYLE EDIT stays hidden while clothing is empty). AC2 is_featured NARROWED TO ORDERING-ONLY (owner ruling: the flag may reorder inside the predicate-qualified set ONLY, never admit, never withhold). PER-SURFACE REPORT (verbatim console output, in-suite): "homepage candidates = featured mains (flag gates ADMISSION) then attachPromotable strips empties (predicate gates RENDER); nav/footer = getPromotedNavCategories (predicate ONLY, no flag); sitemap = predicate only, ORDER fixed by sort_order (no flag); sitemap order never uses is_featured. OWNER NARROWING APPLIED: the flag may REORDER within the predicate-qualified set only. Today the homepage is the ONLY surface where the flag withholds a POPULATED main (admission gating, not ordering)." FIXTURE CORRECTION ON THE RECORD: in the AC test DB the reconciliation creates the target mains UNFEATURED and seed-demo's resolve-first loop skips the featured re-assert on existing rows, so ALL mains end up is_featured=0 and the pre-AC homepage rendered ZERO tiles — the agent's earlier "beauty/electronics featured" note was wrong; the red HTML proved it. THE CHANGE (src/app/(public)/page.tsx:33): the admission WHERE "(c.parent_id IS NULL AND c.is_featured = 1)" is RETIRED — the query selects ALL categories (flag data included) and the page filters parentless mains, then ORDERS by (is_featured DESC, sort_order ASC) — the flag reorders the qualified set and can no longer admit or withhold a row; attachPromotable (THE ONE UNIT L predicate) still strips empties at render. THE CAP DECIDED HONESTLY: mainCats .slice(0, 6) moved to AFTER attachPromotable's strip — the 6-tile cap stays a DISPLAY cap, not an admission gate: an empty main can never consume a tile slot a populated main earned, and among populated mains the flag orders (first six of the ordered set render). On prod (4 populated mains) the cap is inert today; it binds only when >6 mains are populated. PINNED: (a) the retired admission line is absent from the page source; (b) an EMPTY main that is FLAGGED stays hidden (the predicate, not the flag, keeps empties off — the flag cannot admit); (c) swapping the flags on home-kitchen/beauty swaps the tile order while NEITHER tile disappears (values captured and restored); (d) a populated-but-unfeatured main renders and a flagged main leads the set; (e) source pins: category-promotion.ts nav/footer functions and sitemap.ts never consult is_featured. Nav/footer/sitemap behaviour UNCHANGED (they were already predicate-only). AC3 V3c SOFT-FLAG IMPLEMENTED (non-blocking, shared patterns): src/lib/claim-flag.tsx (.tsx — the banner is JSX, Unit J precedent, pinned in a test comment) exports scanStoredClaims(row, {kind}) + ClaimFlagBanner({flags}) + the ClaimFlag type. THE SCAN ENGINE: PRODUCT_TEXT_FIELDS = short_description, seo_description, why_we_recommend, best_for, buying_advice; ARTICLE_TEXT_FIELDS = title, excerpt, seo_description; sentence-split text filtered through EXPERIENTIAL_RE / JUDGMENT_RE — THE SAME PATTERNS IMPORTED FROM seo.ts (now exported there; NO second regex list — pinned: no RegExp construction, no inline claim literals in the module). BASIS-AWARE (the two-tier rule mirrored from the emission gates): a product row carrying test_period + test_method + reviewer_name + reviewer_date yields NO flags — supported language is never policed. SPECIMENS (verbatim): beoplay-ex why_we_recommend "The best-sounding true wireless earbuds we have tested." = EXACTLY ONE flag, field why_we_recommend, sentence named, severity 'flag' (never a blocker); aesop excerpt "A three-month test of Aesop bestsellers." = one flag that CLEARS when the five basis fields are filled. THE BANNER: role=status, data-tone="amber", amber hex styles (background #fef3c7, border #f59e0b, color #92400e), names field + sentence per flag, renders NOTHING on empty flags (O1 precedent — no empty node). BANNER COPY (verbatim, chosen to keep the /blocked|refused/ guard test green): "Saved — flagged for review (advisory, not blocking). These stored sentences read like a process claim or experience claim without a recorded basis. They render only if a basis is filled in; fill the Review basis fields or reword in your own time. Nothing was prevented or rewritten." (the draft's "Nothing was blocked or rewritten" tripped the not-/blocked/i pin — reworded, meaning identical). ADMIN WIRING (the save ALWAYS succeeds; claims never 4xx): products POST 201 {id, slug, claimFlags}, product PUT {success: true, claimFlags}, DELETE untouched; articles POST 201 {id, slug, claimFlags} + article PUT {success: true, claimFlags} (kind: 'article'). EDITOR CONSUMPTION (the ruling's render surface, not just the payload): all four editors — ProductEditor.tsx, admin/articles/[id]/page.tsx, admin/articles/new/page.tsx — import ClaimFlagBanner, capture claimFlags from the writeAdmin answer, and mount the banner at the top of the editor (null until the first save; renders nothing when flags are empty; a clean save flips the banner away). Pinned by source asserts in the AC suite. AC4 MULTER HYGIENE, REPORT-FIRST THEN THE FIX (the fix IS minor and entirely upload-ingress-shaped — nothing touches import semantics): post-2.4.0 state on the dropped dependency — multer was DECLARED in package.json ("^2.2.0" -> the security row moved it to 2.4.0) but NEVER IMPORTED anywhere in src/ (grep count 0, recorded at AA4); the upload route parses NATIVE req.formData() (src/app/api/upload/route.ts:19); therefore: (1) limits (field/file size caps) — configured by nobody because the module never ran; the native formData parser is platform-managed; (2) fd hygiene (the <=2.2.0 fd leak class) — unreachable on this codebase, no open handle ever existed; (3) direct-use sites — ZERO to migrate. The four DoS classes were exposure-zero by non-use; the DROP removes the residual surface (a future accidental import can no longer resurrect them silently). THE FIX EXECUTED: multer removed from package.json + lockfile; npm ls multer = (empty); npm audit = 0 vulnerabilities; npm audit --omit=dev = 0. The upload route is untouched and pinned (req.formData() present, the string "multer" absent). VALIDATION (all raw output pasted in the transcript): AC suite 16/16 after the four-red wave (4 failed / 12 passed mid-unit, pasted); hero-cta-predicate.guard.test.ts re-pinned — its W-era lines asserted HOME EDIT + TRAVEL EDIT were gate-DROPPED (the pre-AC1 state, whose comment said "the owner repoints the slide CTAs in the admin"); AC1 executes that repoint at boot, so the pin moved to the post-AC1 expectation: both slides present WITH their exact new targets, STYLE EDIT still refused, the O2 gate unchanged — the superseded pin is named, not silently rewritten. Full suite 792 passed + 1 skipped + 1 todo, 90/90 suites green except the app-rev stale-marker red (marker 06eae73 vs HEAD — the known benign pre-ritual state); tsc clean (exit 0); marker ritual then re-stamps at the AC tip. ALL CHANGES LOCAL-GREEN-ONLY until the owner's next deploy; one commit, one deploy cycle.
- [x] UNIT AC DEPLOY VERIFICATION (2026-09-28, the owner's measurements pasted + the agent's independent read-only probes, fully reconciled): canary x-app-rev: 2d46616 — the AC tip DEPLOYED, no restart needed (deploy pipeline healthy on the webpack build). HERO 5 OF 6 LIVE, agent-probed aria-labels verbatim: "Slide 1 of 5: Everyday Finds, Better Chosen" / "Slide 2 of 5: Small Changes. A Better Home." (HOME EDIT — the AC1 repoint live) / "Slide 3 of 5: Pack Better. Travel Lighter." (TRAVEL EDIT — the AC1 repoint live) / "Slide 4 of 5: Simple Additions, Better Routines" / "Slide 5 of 5: Useful Tech Without the Noise"; STYLE EDIT correctly STILL hidden (clothing empty — the O2 gate doing its job; the 3->5 prediction landed exactly). HOMEPAGE TILES: the "Shop by Category" section IS BACK — 4 mains, 4 hrefs each (home-kitchen, beauty, electronics, luggage-bags), DOM order probed = home-kitchen -> beauty -> electronics -> luggage-bags = W sort_order 1/2/5/14 among the populated four — the AC2 narrowed semantics LIVE: all populated mains admitted as candidates regardless of the flag (the retired admission WHERE would previously have rendered only the flagged subset), ordered by (featured tier, sort_order); the zero-tiles fixture state cannot recur on the public surface. SITEMAP STABLE AND HYGIENIC: 51 URLs / 7 category entries (beauty, electronics, electronics/audio, home-kitchen, home-kitchen/home, luggage-bags, luggage-bags/travel) / 20 products — unchanged from the owner-verified closure row, as predicted (AC touches no emission predicate). UNIT AC CLOSED: all four rulings deployed, owner-verified, agent-probed, and pinned by 91/91 suites (793 passed + 1 skipped + 1 todo).
- [x] UNIT AC FOLLOW-UP 1 — FLAG-USAGE SWEEP (owner-ordered completion of the AC2 narrowing; read-only audit, full classification, NOTHING fixed because NOTHING violated — red-first had no code to move): every is_featured site in src/ (non-test) grepped and classified. (a) CATEGORY CURATION INPUT (lawful): src/app/admin/categories/page.tsx (the owner's checkbox — where curation LIVES by the X ruling) and src/app/api/categories POST/PUT (persists the flag). (b) PUBLIC CATEGORY SURFACES: homepage = the AC2 narrowed semantics (ordering-only, pinned); nav/footer/sitemap = predicate-only (pinned by the AC suite's source pins) — ZERO admission-style uses remain on any default public surface. (c) EXPLICIT OPT-IN FILTER, recorded LAWFUL: src/app/api/categories/route.ts:74 "where = 'WHERE is_featured = 1'" fires ONLY when the caller passes ?featured=true — a caller-requested selection in the ?sort= class, never consulted by any default surface; internal callers = ZERO (grep across src/); an empty flagged main stays hidden everywhere by default (the predicate), and no surface can be made to admit one by the mere existence of this param. (d) DIFFERENT DOMAIN: products/articles/brands flags (their ORDER BY p.is_featured DESC uses are ordering-only already; admin CRUD = curation input); import-apply defaults the product flag to 0; category-taxonomy's INSERT includes the column (the reconciliation's own write, fixture-provisioning class). (e) SCHEMA/SEED: column definitions + seed rows (fresh-host provisioning, not a public surface). VERDICT: the AC2 ruling holds repo-wide — the category flag is curation input, an ordering key on exactly one surface, and an explicit opt-in filter nowhere consulted by default.
- [x] UNIT AC FOLLOW-UP 2 — Z-VERSION ITEM RETIRED, OBSOLETE-BY-EVENTS (the last open Z row; the owner ordered "go ahead and complete"): the comparison's PURPOSE was to decide whether Next/Node version drift caused the Turbopack child-process spawn death. That suspect path NO LONGER EXISTS ON THE STACK THE HOST RUNS: Z2b moved the build to webpack (no Turbopack child-process spawn path at all — deterministic by construction, parity-proven 136==136), and the host has built + served the webpack stack through the security bump and the entire AC arc — canary chain 06eae73 -> b4699f2 -> 2d46616 -> 37b20e5, every link live-probed. Version drift can no longer change any closed ruling: there is no Turbopack spawn left to fail. REPO-PROVABLE VERSION FACTS (the record, quoted from the files): package.json pins "next": "16.3.6" EXACT, lockfile committed (lockfileVersion 3) — the host install honours it (behaviour parity across every deploy is the standing proof; the build marker ties each deploy to its commit sha); sharp 0.35.5 + js-yaml 4.3.2 transitive; npm audit = 0. RESIDUAL, NAMED HONESTLY: the host NODE version line was never returned (it exists only in hPanel's own logs — an owner-read fact the agent cannot paste) and is NOT pinned repo-side (no .nvmrc, no engines field — grep results on the record). That exact number can no longer alter any ruling; if the owner ever wants it pinned, a one-line "engines" field or .nvmrc is a candidate FUTURE unit (deliberately NOT executed here: nothing authorized a deploy-riding config change, and this row is docs-only) — and the HOST's Node line is already self-recording: scripts/write-build-marker.mjs stamps a "node" field into .next/build-marker.json on EVERY build (local marker reads "node": "v24.16.0"), so the host's exact version is one `cat .next/build-marker.json` on the server, no hPanel log dig required. BONUS VERIFICATION while probing for this row: no version disclosure exists to leak — next.config.mjs:44 poweredByHeader: false, AND the live prod response headers carry no X-Powered-By (full header set captured in the transcript). ALSO RECONCILED: prod canary already reads x-app-rev: 37b20e5 — the AC verification row rode the same-day cycle (docs-only, as designed).

## DEFECT #1 row (2026-09-28)

- [x] DEFECT #1 — FASHION LANDED UNDER THE WRONG REPLACEMENT MAIN (owner paste, live-confirmed at 37b20e5; children of home-kitchen were ['fashion','home'], children of clothing []). THE ROOT: W's RETIRED_MAINS landed fashion under home-kitchen — the W ledger row recorded that landing verbatim and explicitly awaited the owner's veto window; THIS PASTE IS THE VETO, exercised. THE OWNER'S RULING EXECUTED VERBATIM: "fashion belongs under clothing (its replacement main); home correctly under home-kitchen." THE MECHANISM (one place, rows survive, nothing renamed, copy never rewritten): category-taxonomy.ts RETIRED_MAINS re-pointed — { slug: 'fashion', under: 'clothing' } — the same value-guarded, idempotent reconciliation that performed the demotion relocates the row on every boot; prod converges at the next boot, no manual DB write. COPY PRESERVED VERBATIM (pinned): fashion.description = "Easy pieces, polished essentials and everyday styles worth discovering." (the owner's quoted string, byte-identical); row/name/slug/five children (accessories, co-ords, dresses, tops, workwear) all survive; home untouched under home-kitchen; home-kitchen's children = exactly ['home'] post-fix. RED-FIRST (raw): unit-defect1-fashion-reparent.guard.test.ts first run = 8 failed / 3 passed of 11 (the 3 greens were the preservation pins — copy, idempotency, home's confirmed half). THE MAP SUPERSESSION (Y targets were derived from the W tree the owner has corrected): category-redirects.ts — 11 fashion-class targets retargeted home-kitchen/fashion/* -> clothing/fashion/* (fashion/* x5 incl. the flat main, grandchild flats x5, fashion/* two-segments x6 counting shoes/bags which were already correct) AND a NEW exported RELOCATION_308S set (6 entries) for the DEFECT-era URL class /category/home-kitchen/fashion(/sub) — the owner MEASURED /category/home-kitchen/fashion rendering 200 at defect time, so the URLs the web has actually seen get their own 308 in EXACTLY ONE hop to the corrected clothing paths instead of dying. lookupCategoryRedirect now consults the COMBINED table (main map + relocation set). CATCH-ALL WIRING: mapRedirectFor's Y-era depth gate (">2 segments = miss") retired — the audited map now reaches THREE segments (the relocation class); the gate was stale by audit change, the map remains exact-match plain data, unknown paths still miss and keep the standard dead-end (pinned: home-kitchen/never-existed NOT_FOUND unchanged; consult-first semantics unchanged). GREEN: defect suite 11/11 — tree shape, copy pin, idempotent second pass, /category/clothing/fashion live, five 3-segment sub pages live, home-kitchen/fashion 308s to clothing/fashion, flat dresses 308s (map key, consult-first) and the chain ENDS on a live page, every RELOCATION_308S entry 308-exactly-once to a live 200 target, home/kitchen non-regression. SUPERSEDED PINS RE-POINTED IN PLACE (the W/X/Y fixtures mirrored the old tree; each named, not silently rewritten): unit-w-taxonomy.guard.test.ts RETIRED_MAINS fixture (fashion -> clothing, DEFECT #1 comment), unit-x-vocabulary.guard.test.ts DEMOTED fixture (same), unit-y-redirects.guard.test.ts MAP_EXPECTED mirror (11 retargets) + RELOCATION_EXPECTED added so the drift-pin covers the combined table + the chain test's key-set extended. NO-DEAD-LANDING PROOF (the X-era "accept the 404s" ruling does not regress: nothing NEW dies — the defect-era class was live and stays reachable via 308): the relocation set carries every URL the wrong landing ever emitted. Full suite 803 passed + 1 skipped + 1 todo across 92 suites (the sole red = the pre-ritual stale marker); tsc clean; marker re-stamped at the DEFECT #1 tip. PROD CONSEQUENCES AT NEXT BOOT: fashion relocates home-kitchen -> clothing (children of home-kitchen = ['home']); /category/home-kitchen/fashion/* 308 -> /category/clothing/fashion/*; the Y-map's fashion-class entries retarget; sitemap regenerates with clothing/fashion-class entries only when the owner populates them (clothing empty today — nothing emits for fashion yet); the 15-main vocabulary, home's landing, and every populated surface are UNCHANGED.
