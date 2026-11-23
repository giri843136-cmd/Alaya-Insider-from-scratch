# Alaya Insider

Premium affiliate shopping platform with dual destination system (Global + India).

## Quick Start

```bash
npm install
cp .env.example .env    # Fill in your credentials
npm run build
npm run start
```

> **Live Amazon.in prices** use the Amazon Creators API (PA-API 5.0 was retired
> by Amazon in May 2026). Enter credentials at `Admin → Amazon API`, cache is
> 1 hour with "as of" stamps, and an hourly cron hits `/api/cron/amazon-prices`.
> Full runbook: [RUNBOOK.md](./RUNBOOK.md). Tests: `npm test`.

## Admin Panel

**URL:** `/admin`

On first run, set `ADMIN_SEED_PASSWORD` in `.env` to create the initial admin account (`admin@alayainsider.com`). Remove the variable after first login.

> ⚠️ `AUTH_SECRET` is required in production (min 32 chars). The application will not start without it.

## Architecture

- **Frontend:** Next.js 14 (App Router), React, Tailwind CSS
- **Backend:** Next.js API Routes
- **Database:** SQLite via better-sqlite3
- **Auth:** JWT with Bearer token
- **Uploads:** Local persistent storage

## Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Description | Required |
|----------|-------------|----------|
| `NODE_ENV` | `production` for live deployment | Yes |
| `AUTH_SECRET` | Random 64+ char secret (`openssl rand -base64 48`) | Yes (production) |
| `ADMIN_SEED_PASSWORD` | Initial admin password (first-time setup only) | First run only |
| `DATABASE_PATH` | SQLite database path (default: `./data/alaya.db`) | Yes |
| `NEXT_PUBLIC_SITE_URL` | Production URL (e.g., `https://alayainsider.com`) | Yes |
| `SMTP_HOST` | SMTP server for email | No |
| `SMTP_USER` | SMTP username | No |
| `SMTP_PASS` | SMTP password | No |
| `NEXT_PUBLIC_ANALYTICS_ID` | Google Analytics ID | No |
| `CREATORS_CLIENT_ID` / `CREATORS_CLIENT_SECRET` / `CREATORS_VERSION` | Amazon Creators API credentials (amazon.in) — see [RUNBOOK.md](./RUNBOOK.md). Prefer Admin → Amazon API (secret stored encrypted in DB) | No |
| `CREATORS_PARTNER_TAG` | Amazon.in tag, e.g. `alayainsider-21` | No |
| `CRON_SECRET` | Secret for hourly refresh cron (`POST /api/cron/amazon-prices`) | No |

## Persistent Storage

**Critical:** These directories must be on persistent disk:

```
data/           # SQLite database — survives restarts/rebuilds
uploads/        # Uploaded media — survives restarts/rebuilds
```

They must **NOT** be inside `.next/` or any ephemeral directory.

## Category images — one file, one slot

Every picture of the catalogue lives under
`public/images/categories/<department>/`. The file name says which row it
belongs to and which slot it paints. Nothing is guessed: a name the plan does
not recognise is reported in the boot log and left alone.

| File name ends with | Paints | Never paints |
|---|---|---|
| `-department-banner.webp`, `-banner.webp` (3:1) | the header band of that category page | cards, thumbnails |
| `-banner-phone.webp` (phone crop) | the band below 640px | cards, thumbnails |
| `-category-card.webp`, `-subcategory-thumb.webp` (4:3) | the tile / thumbnail | the band |

The `aly#####` prefix is the taxonomy node id from
`seeds/alaya-taxonomy-v1.csv` and the slug between it and the suffix must match
that node. Wiring happens at boot (`src/lib/category-taxonomy.ts`, pass 8) and
is idempotent: it fills blank slots, replaces references to files that no longer
exist, and **never** overwrites a live file it did not put there (that is
owner-managed art and is logged as `HELD`). Re-uploading a file with a new name
is enough — restart the app and the new bytes are wired.

The `/categories` page is the one place a department banner is used outside a
banner slot: each department tile is a 3:1 frame, the banner's own geometry, so
the whole picture shows uncropped. A department card file outranks it the
moment one is uploaded.

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for deployment instructions.

**How deploys actually work:** the site runs on the Hostinger hPanel Node.js
runtime — no VPS, no SSH, no pm2. **Push to `main` IS the deploy** (automatic,
within seconds) and **revert-and-push IS the rollback**. Environment variables
live in hPanel, not in a `.env` file. Run the gates before every push:

```bash
npm test && npx tsc --noEmit && npm run build
git push origin main    # this IS the deploy
```

## Features

### Public Website
- Hero carousel (6 slides, autoplay, swipe, keyboard)
- Shop by Category (image-first, no product counts)
- Trending products, Editor's Picks, Collections
- Product detail with editorial recommendations
- Dual affiliate destination selector (product pages only)
- Newsletter signup, Contact form
- SEO: sitemap, robots.txt, JSON-LD, breadcrumbs

### Affiliate System
- **Shop Worldwide** → Global Amazon routing link
- **Shop in India** → Dedicated Amazon India link
- Click tracking per destination (global/india)
- `/go/[slug]?destination=global|india` redirect system
- Open redirect protection

### Admin Panel
- Product CRUD with dual destination fields
- Category, Brand, Collection, Article management
- Hero carousel editor with scheduling
- Media library with upload
- Newsletter subscribers with CSV export
- Analytics dashboard (clicks, destinations, top products)
- System health monitoring
- Activity audit log
- Role-based access (5 roles)

## Database

SQLite with non-destructive initialization:
- `CREATE TABLE IF NOT EXISTS` — safe on every startup
- Seed functions skip if data exists
- Production startup **never** resets data

## Security

- JWT authentication with httpOnly cookie + Bearer token fallback
- bcrypt password hashing
- Role-based authorization on all protected endpoints
- Input validation, XSS protection (React auto-escaping)
- Open redirect protection (only DB-approved URLs)
- No secrets in client-side code
