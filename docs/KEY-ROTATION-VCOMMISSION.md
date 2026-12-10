# Rotating the vCommission API key

The current vCommission publisher key was sent through chat (twice). Treat it as burned. Rotating it
takes about three minutes and breaks nothing, because **the marketplace sync does
not use it** — the campaign feed URL carries no credential.

## Before you start

The key is read in exactly one place:

| Consumer | Where the key lives |
|---|---|
| `scripts/vcommission-report.mjs` (campaign listing) | GitHub **Environment** secret `VCOMMISSION_API_KEY`, environment `vcommission-import` |

It is **not** in hPanel, not in the site's environment, not in the app at runtime,
and never committed (`src/lib/__tests__/vcommission-import.guard.test.ts` fails if
it ever is).

## 1. Create the replacement

vCommission runs on TUNE. In the publisher dashboard find **Account → API / API
Credentials** (or **Integration → API**), and use **Generate new key** /
**Rotate**. Copy the new 40-hex key once — the dashboard will not show it again.

If no generate control exists, ask your account manager to issue a new publisher
API key; that is the same request.

## 2. Store it (never in a file)

GitHub → **Settings → Environments → `vcommission-import` → Environment secrets**
→ **`VCOMMISSION_API_KEY`** → *Update* → paste the new value → Save.

Why that Environment and not a repository secret: the workflow is
`environment: vcommission-import`, so only that job can read it, and only the
repository owner can trigger the job.

## 3. Revoke the old one

Back in the vCommission dashboard, **delete/revoke** the old key. Do this *after*
step 2 so there is no window without a working key.

Deleting the old value anywhere else is not enough — the value is public now, so
revocation is the part that matters.

## 4. Verify — without the key ever appearing in this repository

Run the owner-only workflow:

> **Actions → vCommission import → Run workflow** (branch `main`, action
> `campaigns`)

Then read the result:

| Outcome | Means |
|---|---|
| ✅ success, summary lists campaigns | new key works, rotation complete |
| ❌ `HTTP 401` / `403` in the summary | the Environment secret was not updated, or the old key was revoked before the new was saved |
| ❌ `VCOMMISSION_API_KEY is not set in this environment` | the secret is not on the `vcommission-import` Environment |
| ❌ fails at `git`/checkout with *repository … not found* | the workflow-harness bug, fixed on 2026-12-10 — make sure `main` has that fix |

That workflow prints the endpoint **path** and the HTTP status only; the request
URL carries the key in its query string and is never logged.

## 5. What does NOT need the key

- The **marketplace sync** (`/api/cron/marketplace-sync`) — reads the public feed
  download URL, authenticated by `CRON_SECRET` only.
- The **Ajio import file** — already converted and committed.
- The **site at runtime** — never calls vCommission.

So rotating cannot take the storefront down, and it cannot stop price/stock
updates. If you only do one thing today, do steps 1 → 2 → 3 in that order.

## If the key is used somewhere not in this repository

Search your own notes/dashboards for the old value and revoke it there too. The
only consumer this repository knows about is the workflow above.
