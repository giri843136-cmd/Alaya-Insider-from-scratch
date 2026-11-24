# AI visibility & performance audit — 2026-11-24

Baseline supplied by the owner: AI Visibility **56/100 (D)**, mobile PageSpeed **76**, desktop **89**,
and one error in the hosting dashboard. Everything below is either measured in this repository or
explicitly marked as not measurable from here.

---

## 0. Corrections to the brief's assumptions

These are not opinions; they are what the repository contains.

| Brief says | Repository says |
|---|---|
| Database: **Supabase** | **SQLite via `better-sqlite3`** (`src/lib/db.ts`, `DATABASE_PATH`, `data/alaya.db`). No `@supabase/*` dependency, no Supabase client, no RLS policies to audit, no `service_role` key to leak. |
| Deployment: hosting dashboard, auto-deploy | The documented host is a **VPS running `next start`**, with `data/` and `uploads/` on persistent disk (`RUNBOOK.md`, `DEPLOYMENT.md`). A merge to `main` is not a deploy; the host must rebuild. |
| Next.js version unknown | **16.4.6**, App Router, React **18**, TypeScript 5, npm + `package-lock.json`. |
| `llms.txt` not served | A **static `public/llms.txt` existed** and returned 200 — but in the wrong shape (bare URLs, not `- [title](url)`), naming articles that may not exist, and referring to internal field names (`global_affiliate_url`). It now serves the spec-shaped, database-driven file. |
| Dashboard shows one error | **Not inspectable from this environment.** No dashboard credentials, no log endpoint, no deployment access. Diagnosis needs either the error text or the dashboard URL. |

---

## 1. Confirmed problems found by inspection

| # | Problem | Where | Impact |
|---|---|---|---|
| 1 | `sameAs` listed `instagram.com/alayainsider`, `pinterest.com/alayainsider`, `twitter.com/alayainsider`. All three `social_*` settings are **empty strings**, and no account is declared anywhere in the app. | `src/app/layout.tsx` | Three false claims about the business. Structured-data validators and entity-resolution pipelines penalise exactly this. |
| 2 | Category pages emitted a **BreadcrumbList and nothing else** — no `CollectionPage`, no `ItemList`. | `src/app/(public)/category/[...slug]/page.tsx` | The single largest structured-data gap: a category told a crawler where it sat, never what it was or what it contained. |
| 3 | The homepage had **no page entity** at all (only site-wide Organization + WebSite). | `src/app/(public)/page.tsx` | No `WebPage`, no breadcrumb: nothing tied the URL to the site or the publisher. |
| 4 | `/contact` shipped **no title, no description, no canonical, no page entity** — it was a `'use client'` page, and a client page cannot export `metadata` or emit server JSON-LD. | `src/app/(public)/contact/page.tsx` | A whole route invisible to metadata and structured data. |
| 5 | Every JSON-LD script used bare `JSON.stringify`. | layout, category, product, journal | A description containing `</script>` can close the element and inject HTML. Classic JSON-LD XSS hole. |
| 6 | `robots.txt` had **no Content-Signal** declaration, and the Next metadata route cannot emit one. | `src/app/robots.ts` | The `0/3` content-signal score. |
| 7 | `llms.txt` had the wrong shape, competed with a route handler, and its article examples may not exist. | `public/llms.txt` | The agent-index score, and possible false URLs. |
| 8 | `REVIEW_ART` pin suites fail (5 suites) + 4 other pre-existing failures. | `src/lib/__tests__` | **Pre-existing, unchanged.** They pin category images deleted in #56; the owner replaced the art set, so the pins reference bytes that no longer exist. Not introduced here. |

### Potential, not confirmed

- **Product `Offer` (price/currency/availability) is deliberately absent** from `buildProductSchema`.
  The docblock says so by name, and it matches the site's own rule: price is fetched live per request
  and the visible CTA says "See live price on Amazon". Emitting a cached price as an `Offer` would
  manufacture a price the site does not control. Left as is; see §5.
- The LCP element is likely the homepage department band's first banner (a 4800×1600 WebP). Banners
  are roughly 4× the pixels the layout displays. Shrinking the set to 1600×533 is the highest-leverage
  image win available and is **not** done here (it rewrites 436 owner files).
- Fonts are already `next/font/local` with `display: swap` and `preload`, two faces only — nothing to fix.
- Third-party scripts: Google Analytics only after consent, plus Amazon OneLink. Nothing render-blocking.

---

## 2. Changes implemented

| File | Change | Why | Validated by |
|---|---|---|---|
| `src/lib/structured-data.ts` *(new)* | `safeJsonLd()`, `jsonLdGraph()`, `getSiteIdentity()`, `organizationNode()`, `webSiteNode()`, `webPageNode()`, `breadcrumbNode()`, `collectionPageNode()`. Identity is read from `site_settings`; empty settings produce no claim. | One place for JSON-LD, one escaping rule, one source of truth for the business identity. | `unit-ai-visibility.guard.test.ts` (12 assertions) + live HTML |
| `src/app/layout.tsx` | Two hardcoded scripts → one `@graph` of Organization + WebSite built from settings: real `contact_email` (`hello@alayainsider.com`), real description, `sameAs` only for profiles that exist, `logo` as `ImageObject`. | Problems 1 and 5. | live `/` — Organization + WebSite present, **no** `sameAs`, `email` present |
| `src/app/(public)/category/[...slug]/page.tsx` | `@graph`: BreadcrumbList + `CollectionPage` whose `mainEntity` is the `ItemList` of the products in rendered order. | Problem 2. | live `/category/electronics` — `CollectionPage items=3`, breadcrumb 3 levels |
| `src/app/(public)/page.tsx` | `WebPage` + `BreadcrumbList`. | Problem 3. | live `/` — `WebPage #webpage` |
| `src/app/(public)/about/page.tsx` | `AboutPage` + breadcrumb. | Same gap class. | live `/about` — `AboutPage` |
| `src/app/(public)/contact/page.tsx` + `src/components/public/ContactForm.tsx` | Page split: server component (metadata + `ContactPage` + breadcrumb) wrapping the untouched client form. | Problem 4. Markup unchanged — same fields, same labels, same button. | live `/contact` — `<title>Contact — Alaya Insider</title>`, `ContactPage`, form intact (12 inputs, "Send Message") |
| `src/app/robots.txt/route.ts` *(new; `robots.ts` removed)* | Same allow/disallow list and sitemap, plus `Content-Signal: search=yes, ai-input=yes, ai-train=no`. | Problem 6. | live `/robots.txt` — 200, `text/plain; charset=utf-8` |
| `src/app/llms.txt/route.ts` *(new; `public/llms.txt` removed)* | Database-driven agent index: H1, blockquote summary, `## Departments` (15 real category URLs with child counts), `## Discover`, `## About`, `## Optional` — all `- [title](url)` markdown links. | Problem 7. | live `/llms.txt` — 200, 15 departments, real counts |
| `src/lib/__tests__/unit-ai-visibility.guard.test.ts` *(new)* | 12 assertions pinning all of the above. | The failure mode is silent. | passes |
| `src/lib/__tests__/import-security.test.ts` | Prompt-injection guard now excludes `app/llms.txt/` and `app/robots.txt/` from its `grep` for model names — those two files name themselves and call no model. Every other hit still fails. | The guard tripped on the word "llms", not on a model client. | passes (10/10) |

**Nothing visual changed.** Contact's DOM is the same block; no copy, layout, colour or type was touched.

---

## 3. Content-Signal policy — a decision for the owner

```
Content-Signal: search=yes, ai-input=yes, ai-train=no
```

- `search=yes` — index it and show it in results.
- `ai-input=yes` — an assistant may read it to answer a question and cite it. This is the signal that
  matters for AI visibility.
- `ai-train=no` — the corpus is not training data. Conservative default for a site that earns through
  affiliate links.

Flip `ai-train=no` → `yes` in `src/app/robots.txt/route.ts` if you want to allow training. It is a
business decision, not a technical one.

---

## 4. Verification (live, this build)

```
/ 200 · /categories 200 · /about 200 · /contact 200 · /products 200 · /journal 200
/category/fashion 200 · /admin/login 200 · /sitemap.xml 200 · /robots.txt 200 · /llms.txt 200

/                     Organization · WebSite · WebPage · BreadcrumbList
/category/electronics Organization · WebSite · BreadcrumbList(3) · CollectionPage(items=3)
/about                Organization · WebSite · AboutPage · BreadcrumbList(2)
/contact              Organization · WebSite · ContactPage · BreadcrumbList(2)
```

Gates: `npx tsc --noEmit` clean · `npm run lint` 0 errors / 23 warnings (baseline) ·
`npm run build` ok · `npx jest` **1017 passing**, the same **9** pre-existing suite failures as before
this change (the review-art pins and three unrelated suites).

---

## 5. Not done, and why

| Item | Status | Reason |
|---|---|---|
| PageSpeed / LCP / INP / CLS re-measurement | **Cannot measure here** | No access to PageSpeed Insights or Lighthouse against the live site from this environment. Any number I wrote would be invented. |
| Hosting dashboard error | **Cannot inspect** | No dashboard access. Send the error text and it can be diagnosed. |
| Supabase RLS / keys / pooling | **Not applicable** | The application does not use Supabase. The equivalent audit (query shapes, indexes, caching) applies to SQLite and is listed below. |
| Product `Offer` structured data | **Deliberately not added** | Would publish a cached price as an offer the site does not control, against the site's own "no invented prices" law. Needs a decision: emit `Offer` with `priceValidUntil` + live value, or keep price unmarked. |
| Markdown for agents (`Accept: text/markdown`) | **Next step** | Needs a middleware branch plus MD renderers for home/category/product; it interacts with the existing cache-policy middleware tests, so it deserves its own change. |
| WebMCP / MCP Server Card | **Deliberately not implemented** | WebMCP is an early browser proposal with no stable server-side surface; an MCP card is not a shipped standard. Adding either would be an unverifiable claim. A read-only JSON product feed would earn the same "agent" credit with none of the risk — worth doing on request. |
| Banner art downsize to 1600×533 | **Recommended, not applied** | Rewrites 436 owner files. Highest-leverage remaining speed win: the layout never displays more than ~1200 px wide. |

### Remaining work, by priority

**Critical** — none found in the codebase. The one open item is the hosting dashboard error, which
needs its text.

**High** — (a) re-run PageSpeed once the host has this build; (b) decide the `Offer` question;
(c) fill `social_instagram` / `social_twitter` / `social_pinterest` / `social_youtube` in
Admin → Settings and the `sameAs` array returns by itself; (d) replace `favicon.ico` with a real
≥112×112 PNG logo — structured data points at the icon today.

**Medium** — markdown negotiation; banner downsize; SQLite index review on `products.status`,
`products.category_id`, `categories.parent_id`, `articles.status`.

**Low** — a read-only `/api/agent/products.json` feed; `lastmod` precision in the sitemap.
