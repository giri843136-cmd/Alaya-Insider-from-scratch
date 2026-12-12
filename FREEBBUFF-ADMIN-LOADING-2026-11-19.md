# FREEBUFF BRIEF — Admin panel "sometimes doesn't load" (browser-only defect)

**Date:** 2026-11-19
**Owner report (verbatim):** "there are some technical glitches in admin pannel. some times its not loading properly. after entering login details i need to click on dashboard then ony admin pannel loads, without clicking on dashboard if i select other menue it wont load. please fix this issue."

**Status:** The *deterministic* half is already fixed in this repo (see §1). What
remains is an **intermittent, browser-only** fault that needs a real browser +
real network trace to find. Do not guess — reproduce first.

---

## 1. Already fixed — do not re-do

| Defect | Cause proven | Fix already committed |
|---|---|---|
| After login, panel is blank until "Dashboard" is clicked | `AdminShell.onLoginSuccess` used `window.history.pushState('/admin')`. The App Router never sees a pushState, so the rendered tree stayed the login route's (empty) children while the URL said `/admin`. Clicking Dashboard forced a real navigation, which is why it "fixed" itself. | Sign-in now does `window.location.replace('/admin')` — a genuine document load, cookie already set by the login response. |
| Shell stays "ready" with a dead token (half-broken panels) | `/api/auth/me` 401/403 was ignored; the token was only cleared on explicit logout | Boot now clears the token and shows the login form on 401/403. |
| Products "come back" after removal | `seedDemoData()` ran on every boot with only a `products is empty` guard; purging the recycle bin re-created 20 demo rows | Seed is now one-shot (`site_settings.demo_seed_completed`), and production never seeds unless `SEED_DEMO=1`. |

Files: `src/components/admin/AdminShell.tsx`, `src/lib/seed-demo.ts`.

## 2. What is still broken (your job)

Symptom set, as reported by the owner on the **live site**
(https://alayainsider.com, Hostinger hPanel Node runtime behind hcdn):

- **S1.** "Sometimes it doesn't load properly" — an admin page hangs on the
  spinner, or renders unstyled/blank, or a sidebar click does nothing until the
  page is reloaded. Intermittent; not tied to a specific menu item.
- **S2.** Any residual case where login lands on a panel that only "wakes up"
  after visiting Dashboard.
- **S3.** Possible stale-chunk class: after a deploy, an old admin HTML page
  references `/_next/static/chunks/*` that no longer exist → 404 chunk →
  hydration never completes → blank panel until hard reload.

Known platform constraints (do not fight these):
- No shell on the host. Deploys are git pushes; the process is restarted by hPanel.
- `next.config.mjs` sets `skipTrailingSlashRedirect`; `src/middleware.ts`
  re-issues the 308 itself.
- `src/app/admin/layout.tsx` is `export const dynamic = 'force-dynamic'` to keep
  the CDN from caching admin HTML.
- Auth is a JWT in the `auth_token` cookie **and** `localStorage`; middleware
  gates `/admin/*`, every API handler re-checks. Never weaken either layer.

## 3. Method — measure, don't speculate

1. Reproduce on the live origin in Chrome with **DevTools → Network, "Disable
   cache" off (i.e. a cold, cached visit)**, and again with cache on. Record:
   - every request that 404s (especially `/_next/static/**`),
   - the `cache-control` / `age` / `x-cache` response headers for
     `/admin`, `/admin/products` and one `/_next/static/chunks/*.js`,
   - whether the failure follows a deploy (compare `x-app-rev` header with the
     served HTML's build marker).
2. Check the RSC navigation: click a sidebar item with the Network tab open.
   A stalled `?_rsc=` request means the server never answered (look for a
   middleware redirect to `/admin/login` or a 5xx).
3. Test cold-start behaviour: hPanel Node apps can sleep. Time the first
   request after ~10 minutes idle.
4. Only then write a fix. Prefer, in this order: cache headers on
   `/_next/static` (long, immutable) and on admin HTML (`no-store`) configured
   where the app controls it (`next.config.mjs` headers()); a small client-side
   recovery (detect a chunk-load error and do a single `location.reload()`);
   finally, a visible retry affordance instead of an infinite spinner.

## 4. Hard constraints

- **No framework change, no route removal, no new dependency.**
- **Do not weaken auth**: no bypass, no client-only gating, no longer-lived tokens.
- **Do not redesign** the admin UI; visual language stays as it is.
- Keep the existing guard suites green: `npx jest` must not gain new failures
  (three `compare-page.render` failures are pre-existing — leave them).
  `npx tsc --noEmit` clean; `npx eslint .` 0 errors.
- If the root cause is hPanel/CDN configuration you cannot change from code,
  say so plainly and ship the least-bad client recovery, documented.

## 5. Deliverable

A short report with, for each symptom: the reproduction steps, the evidence
(request log lines, headers, timings), the root cause, the change, and what was
verified afterwards. If a symptom cannot be reproduced, say that explicitly
rather than shipping a speculative change.
