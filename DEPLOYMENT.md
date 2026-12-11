# Alaya Insider — Deployment Guide

> **DEPLOY TRUTH, CORRECTED 2026-12-11 (verified against hPanel's own build log):**
> hPanel deploys a Git app by **cloning the repository**, and its log said
> `==> Cloning repository … ERROR: Cloning timed out after 14 minutes`. The
> repository was **440 MB** — 233 MB of it 4800px category art that no viewport
> ever rendered (the hero band is `sizes="100vw"` and Next's `deviceSizes` top out
> at 1920). The art now ships at 1920px: **66 MB**, and the archive built from it
> is **80.5 MiB** instead of 247 MiB.
>
> Two ways to deploy, and which to use:
>
> 1. **Archive upload (reliable, works today).** hPanel → Deployments →
>    Redeploy → **Upload new files** with the archive from
>    `node scripts/make-deploy-archive.mjs`. This does not depend on the clone at
>    all, so a large history cannot break it.
> 2. **Git app (auto-deploy on push).** Works only if the clone finishes in
>    Hostinger's 15-minute window. After the art shrink a **shallow** clone is
>    ~80 MB, but a full clone still pulls ~490 MB of history (git keeps every old
>    blob). If the clone still times out, the fix is history, not art — see below.
>
> **History is still heavy (~490 MB of pack).** Squashing everything into one
> commit would make a full clone small, but it rewrites `main` — a deliberate,
> owner-approved decision, not something a deploy should do on its own.
>
> **DEPLOY TRUTH (earlier note, still true for the archive path):** pushing
> to `main` does **not** deploy this site. `main` is the source of truth, GitHub
> Actions builds and tests it, and **production only changes when a release
> archive is uploaded in hPanel → Deployments → Redeploy → "Upload new files"**.
> That distinction is why "all my deployments failed" looked like a CI problem
> when CI was green on every commit: the failing step was the clone/upload, and
> the archive built by `node scripts/make-deploy-archive.mjs` is what gets
> uploaded.
>
> **Confirming a deploy actually landed** — every response carries
> `x-app-rev`; ask for the version and compare:
>
> ```bash
> curl -s "https://alayainsider.com/api/version?cb=$(date +%s)" | head -c 400
> ```
>
> If `sha` is not the commit you just merged, the upload did not happen (or did
> not finish). Nothing else about the release can be trusted until it matches.
>
> **Node version and the hPanel "vulnerabilities" list.** `npm audit` is 0 in
> every severity on this repository — there is no dependency CVE to fix. The
> rows hPanel shows are Node.js **runtime** advisories, because hPanel picks the
> Node 22 patch itself unless told otherwise. The repository now pins it three
> ways (`engines.node`, `.nvmrc`, `.node-version`), and hPanel still has the last
> word: set **Node.js → version 22.22.3** in the app's Advanced settings, then
> rebuild. A newer 22.x patch is fine; a *different major* is not.
>
> **PLATFORM TRUTH (2026-09-19, supersedes the VPS/pm2 instructions below):**
> production is the Hostinger **hPanel Node.js runtime** — no VPS, no root,
> no SSH, no pm2, no reverse proxy we control. **Revert-and-push IS the
> rollback** (then rebuild the archive and upload it); environment variables
> live in hPanel, not in a `.env` file. The VPS passages below are legacy from a
> platform assumption that turned out to be wrong; the TASK 25 rewrite
> replaces them. (`ecosystem.config.cjs` is retained only as a record of the
> memory tuning that hPanel's runtime makes unnecessary.)

## Requirements

- **Node.js** 22.12+ within the 22 line (pinned in `package.json` `engines`, `.nvmrc`, `.node-version`; tested on 22.22.3)
- **npm** 10+
- **Persistent filesystem** (VPS/dedicated server, NOT ephemeral serverless)
- **Reverse proxy** (Nginx/Caddy) for HTTPS
- **SSL certificate** (Let's Encrypt or equivalent)
- **PM2** or **systemd** for process management

## VPS Setup

### 1. Create Application Directory

```bash
sudo mkdir -p /var/www/alayainsider
sudo chown $USER:$USER /var/www/alayainsider
```

### 2. Clone Repository

```bash
cd /var/www/alayainsider
git clone <your-repo-url> .
```

### 3. Create Persistent Directories

```bash
mkdir -p data uploads/images
```

> ⚠️ `data/` and `uploads/` must be on persistent disk. They must NOT be inside `.next/`.

### 4. Configure Environment

```bash
cp .env.example .env
nano .env
```

Fill in:
- `AUTH_SECRET` — **Required.** Generate: `openssl rand -base64 48`
- `ADMIN_SEED_PASSWORD` — Set a strong password for initial admin account creation. Remove after first login.
- `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` — Your email provider
- `NEXT_PUBLIC_ANALYTICS_ID` — Google Analytics ID
- `NEXT_PUBLIC_SITE_URL` — `https://alayainsider.com`

### 5. Install Dependencies

```bash
npm install
```

### 6. Build

```bash
npm run build
```

### 7. Start with PM2

```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup  # Follow instructions to enable auto-start on boot
```

> The `ecosystem.config.cjs` includes memory tuning (`max_memory_restart: 256M`, `NODE_OPTIONS: --max-old-space-size=200`) that keeps the process alive on shared hosting.

### 8. Verify

```bash
curl http://localhost:3000/
```

## Nginx Reverse Proxy

```nginx
server {
    listen 80;
    server_name alayainsider.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name alayainsider.com;

    ssl_certificate /etc/letsencrypt/live/alayainsider.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/alayainsider.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### SSL with Let's Encrypt

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d alayainsider.com
```

## Database

### Location
`./data/alaya.db` — SQLite database on persistent disk.

### Initialization
On first startup, the application automatically:
1. Creates all tables (`CREATE TABLE IF NOT EXISTS`)
2. Seeds default roles and admin user
3. Seeds demo homepage sections and settings

This is **non-destructive** — existing data is never overwritten.

### Backup

```bash
cp data/alaya.db data/alaya-backup-$(date +%Y%m%d).db
```

### Restore

```bash
cp data/alaya-backup-YYYYMMDD.db data/alaya.db
pm2 restart alayainsider
```

## Uploads

Product images, hero images, and category images are stored in `./uploads/images/`.

### Backup

```bash
tar czf uploads-backup-$(date +%Y%m%d).tar.gz uploads/
```

## Maintenance

### Restart
```bash
pm2 restart alayainsider
```

### Rebuild
```bash
npm run build
pm2 restart alayainsider
```

### View Logs
```bash
pm2 logs alayainsider
```### Update Code

```bash
# On your workstation — merging to main DOES NOT deploy on hPanel.
npm test && npx tsc --noEmit && npm run build
git push origin main   # (via a merged PR — never push main directly)
```

**After the merge you must start a deployment in hPanel.** Nothing in GitHub
Actions builds or deploys this app: `ci.yml` only lints/tests/builds for
verification, and `prod-db-guard.yml` is a manual read-only channel. The host
previously restarted onto a stale build and kept serving the old sha, so always
confirm the deployment landed:

```bash
curl -s https://alayainsider.com/api/version | head -c 200
```

Compare `sha` with the merge commit, and confirm `instance.runtime.stale` is
`false` with `diskSha` equal to `sha`. If `diskSha` is unchanged after a
restart, the build did not run — the process only restarted on the old
artifact.

If the build fails in `scripts/predeploy-backup.mjs`, read the emitted
`hint`. A `liveApp.reason` of `http-403` means the build host was refused by
the public verification endpoint; allow the build hostname at the edge or set
`ALAYA_VERIFY_URL` to a reachable HTTPS URL serving this same deployment.
Changing `DATABASE_PATH`/`ALAYA_DATA_DIR` does **not** fix a 403 — an empty
`products` table at build time is this deployment's normal steady state
(hPanel injects `DATABASE_PATH` at run time only).

# Rollback: git revert --no-edit <sha> && push via a PR, then deploy in hPanel

## LiteSpeed 503 Error Page (Hostinger)

Hostinger uses LiteSpeed as the reverse proxy. When the Node.js process is restarting (e.g., after a memory spike), LiteSpeed returns a raw 503 error. To show a friendly page instead:

1. Copy the static 503 page to LiteSpeed's error directory:
```bash
sudo cp /var/www/alayainsider/public/503.html /usr/local/lsws/error/503.html
```

2. Configure LiteSpeed to serve it. Add to your LiteSpeed vhost config:
```apache
errorfile 503 /usr/local/lsws/error/503.html
```

3. If you use Hostinger's hPanel, you can set custom error pages under **Advanced → Error Pages**.

> The 503 page auto-reloads after 15 seconds, so users recover automatically once the backend restarts.

## Important Notes

- **Never** delete `data/` or `uploads/` during normal operations
- **Never** run `next dev` in production
- **Never** commit `.env` to Git
- **Always** backup database before major changes
- The application binds to port 3000 by default

## Pre-Flight Checklist

Before going live, complete every item:

- [ ] VPS provisioned with persistent storage
- [ ] Node.js 18+ installed
- [ ] Application code deployed
- [ ] `data/` directory exists on persistent disk
- [ ] `uploads/` directory exists on persistent disk
- [ ] Database restored from backup
- [ ] Uploads restored from backup
- [ ] `.env` configured with all required variables
- [ ] `AUTH_SECRET` set (64+ chars, `openssl rand -base64 48`)
- [ ] `ADMIN_SEED_PASSWORD` set (for first-time setup only)
- [ ] **Admin password changed from any old default** ⚠️
- [ ] `npm install` completed
- [ ] `npm run build` successful
- [ ] PM2 or systemd configured
- [ ] Reverse proxy (Nginx) configured
- [ ] SSL certificate installed (Let's Encrypt)
- [ ] HTTP → HTTPS redirect working
- [ ] DNS pointing to VPS IP
- [ ] `SMTP_HOST/USER/PASS` configured
- [ ] `NEXT_PUBLIC_ANALYTICS_ID` configured
- [ ] Product images uploaded via admin
- [ ] Hero images uploaded via admin
- [ ] Category images uploaded via admin
- [ ] Live smoke test passed (homepage, product, redirect, admin)
- [ ] Database backup created
- [ ] Server reboot test passed

### ⚠️ Critical Security Note

The old default admin password exists in Git history. **You MUST set a completely new, unique admin password** before production. Never reuse any password from the repository history.
