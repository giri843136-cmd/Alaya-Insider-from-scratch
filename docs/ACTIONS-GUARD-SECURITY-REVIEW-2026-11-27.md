# Security review — `.github/workflows/prod-db-guard.yml`

**Reviewed:** 2026-11-27 · **Branch:** `arena/05a46346-alaya-insider-from-scratch` · **Status:** passes review, with two deviations disclosed below (items 3 and 12).

> **Addendum, same day.** After this review the channel itself was tested and does not
> currently exist: `gh workflow run` returns **404** because `.github/workflows/` is
> absent from `main` (GitHub registers no workflows at all), and the repository's own
> `DEPLOYS.md` / `RUNBOOK.md` record **no SSH on the Hostinger plan**. The workflow below
> is correct and ready if SSH is available; the host-appropriate path is in
> `docs/PLATFORM-NATIVE-MIGRATION-2026-11-27.md`.

The workflow is the only path from this workspace to your server. Nothing is
configured yet: no secrets exist, and the workflow cannot run until you create the
Environment and add the four values.

---

## What the workflow calls

Exactly **one** script: `scripts/db-externalise.mjs`. It is uploaded over SSH into a
randomly-named temp directory inside the app root, and its **SHA-256 is verified on the
host** before it is executed — so what runs is byte-for-byte what you reviewed, not
whatever the host's checkout happens to contain. Nothing else in the repository is
executed on the server, and the host's own `git` checkout is never executed at all.

The script's complete operation set: `inspect` (read-only connection), `backup`
(online backup API → a **new** file), `verify` (opens a copy, integrity + row counts),
`migrate` (copy to a new location, never deletes the source), `compare` (reads two
files). It contains **no** `DROP`, `TRUNCATE`, `DELETE FROM`, `VACUUM INTO` or
`rm`. Verified by grep and re-verified after this review removed the one `unlink`
that existed behind a `--force` flag — a backup path now refuses to overwrite or
delete *anything*, with no override.

---

## The twelve checks

| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1 | Only `workflow_dispatch` can trigger | **Pass** | `on:` contains `workflow_dispatch` and nothing else — no `push`, `pull_request`, `schedule`, or `workflow_run` |
| 2 | Only the repository owner may initiate | **Pass** | Job-level `if: github.actor == github.repository_owner && …` — a non-owner dispatch is skipped before any secret is read |
| 3 | Production execution restricted to `main` | **Deviation, deliberate** | `main` **and** this review branch are allowlisted. Reason: merging to `main` triggers a deploy, and a deploy is the event that can replace the live database — requiring `main` today would mean the only way to take a safety backup is the very action that makes one necessary. The Environment approval stands in front of both refs. Remove the branch entry once the database lives outside the deployment |
| 4 | Credentials environment-scoped | **Pass** | `environment: production-db-guard` on the job; secrets are *Environment* secrets, not repository secrets, so no other workflow can see them |
| 5 | Minimum GitHub permissions | **Pass** | `permissions: {}` at workflow level; `checkout` runs with `persist-credentials: false` so no token survives in `.git/config` |
| 6 | No shell injection through inputs | **Pass** | Inputs are a fixed `choice` list plus a `expected_sha` matched against `^[0-9a-f]{40}$`. **No free-text input reaches a shell.** Paths come from repository *variables*, validated against `^/[A-Za-z0-9._/-]+$`, rejected if they contain `..`, and rejected if the external dir is inside the app dir. Zero `${{ }}` interpolations remain inside any `run:` body (checked programmatically); all values arrive as environment variables |
| 7 | Host identity verified, pinned | **Pass** | `known_hosts` from a secret + `StrictHostKeyChecking=yes` + `UserKnownHostsFile=~/.ssh/known_hosts`; `BatchMode=yes`; `PasswordAuthentication=no` |
| 8 | Credentials cannot appear in logs | **Pass** | Secrets are written with `umask 077` and never echoed; `set +x` before any command; the key is validated with `ssh-keygen -y … </dev/null >/dev/null 2>&1`, which prints nothing. GitHub masks secret values regardless |
| 9 | No unreviewed code from an arbitrary branch | **Pass with conditions** | Three locks: owner-only actor, two-ref allowlist, and `expected_sha` must equal the run's `$GITHUB_SHA` — so a run executes exactly the commit whose SHA the operator typed. The uploaded script is SHA-256-verified on the host before execution |
| 10 | `inspect` cannot delete/truncate/reset/re-seed/migrate | **Pass** | `inspect` opens the database `{readonly: true, fileMustExist: true}` and only reads. The script has no seed path and no write statement outside `backup`/`migrate` |
| 11 | Backups create new files, never overwrite | **Pass** | Timestamped filename (`alaya-<UTC>.db`); the script exits non-zero if the path exists; the `--force` escape hatch was **removed** during this review |
| 12 | Every action auditable | **Pass with one omission** | Every run prints an audit header (actor, ref, commit, action, paths, UTC start) and a closing row with the run URL and result, plus a step summary. The backup itself is **not** uploaded as an artifact — see below |

### Deviation detail, item 12

The backup stays on the server; the run log records its path, size and SHA-256, and
`verify` proves it opens and matches the source. Uploading a production database into
GitHub artifacts would copy your customers' data into a third system without you
asking for that, so it is left out. If you want an off-host copy, that is what Step 8
(Supabase) is for.

### Disclosed behaviours worth knowing

- The workflow creates a temporary directory `<app-root>/.db-guard-<run-id>` to hold
  the script (mode 700, removed by an `EXIT` trap, even on failure). It writes the
  script only — nothing else in the app directory is touched.
- `probe` deliberately overwrites `<external-dir>/probe.txt`; that file exists only to
  prove the directory survives. It holds a timestamp and a run id, no data.
- `concurrency: prod-db-guard` prevents two runs overlapping.
- `app-version` runs on the GitHub runner, not the host — it is your public
  `/api/version`, which is the only way to know what the site *actually* reports.

---

## Step 2 — exact settings, once

### A. Protected environment (do this first)

`Settings → Environments → New environment` → name it exactly:

```
production-db-guard
```

Then, on that environment:

- ✅ **Required reviewers** → add yourself. This is what puts an approval in front of
  every run.
- ✅ **Prevent self-review** → leave **off** (you are the only reviewer; turning it on
  would make the workflow unrunnable).
- **Deployment branches** → `Selected branches` → add `main` and
  `arena/05a46346-alaya-insider-from-scratch`.
- **Wait timer** → optional; 0 is fine.
- **Environment secrets** → add these four, *inside the environment*, not at
  repository level:

| Name | Value |
|---|---|
| `PROD_SSH_HOST` | the host or IP you SSH to |
| `PROD_SSH_USER` | the restricted account (not necessarily `u131951911`) |
| `PROD_SSH_KEY` | the **private** key, entire file including the `BEGIN`/`END` lines |
| `PROD_SSH_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <host>` |

### B. Optional repository variables

`Settings → Secrets and variables → Actions → Variables` — only needed if the defaults
are wrong. Defaults are taken from your own `scripts/backup-db.sh`:

| Name | Default |
|---|---|
| `PROD_APP_DIR` | `/home/u131951911/alaya-insider` |
| `PROD_DB_PATH` | `/home/u131951911/alaya-insider/data/alaya.db` |
| `PROD_EXTERNAL_DIR` | `/home/u131951911/alaya-data` |

### C. The key — generate it on your own machine

```bash
ssh-keygen -t ed25519 -f ~/.ssh/alaya-guard -N '' -C 'github-actions-db-guard'
ssh-copy-id -i ~/.ssh/alaya-guard.pub <user>@<host>     # or append the .pub by hand
cat ~/.ssh/alaya-guard                                   # paste into PROD_SSH_KEY
ssh-keyscan -t ed25519 <host>                            # paste into PROD_SSH_KNOWN_HOSTS
```

`-N ''` matters: a passphrase-protected key cannot be used by `BatchMode` SSH, and the
workflow will tell you so explicitly rather than hanging.

**Do not send me any of these values.** I will see only whether the secrets exist.

---

## What happens the moment you finish

I dispatch `inspect` with the branch's commit SHA, the Environment asks you to approve,
and the run returns: the resolved database path, `integrity_check`, all tables with
row counts, the product list with IDs and slugs, live vs soft-deleted counts, the seed
markers, and the SHA-256 of the database before and after the read (so you can see the
inspection changed nothing). Then, only if that is clean, `backup` — and only if
*that* verifies, the persistence probe.
