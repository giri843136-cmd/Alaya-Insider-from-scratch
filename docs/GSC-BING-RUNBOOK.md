# Search Console + Bing Webmaster — the runbook (TASK 23)

**Owner-only.** Every step below needs a Google/Microsoft account signed in as the site
owner. There is no API key, no service account and no credential in this repository,
and none should be added: a search-engine property is an ownership claim, not a secret.

**Status when refreshed (2026-11-29):** not yet done. Nothing below has been performed;
this file is the procedure, not a record of it. When each step is completed, tick it and
put the date next to it — the value of this document is the "done" column being true.

---

## 0. What the site already guarantees (so you don't have to check it)

Verified in the repo, not assumed:

| Fact | Evidence |
|---|---|
| `robots.txt` allows crawling and points at the sitemap | `src/app/robots.txt/route.ts` |
| `/sitemap.xml` is the stable entrypoint (56 entries at last recorded small-catalogue count: catalogue, brands, categories, articles; products/brands/compare gated to live rows). It emits a URLset below the shard threshold or a sitemap index above it. | `src/app/sitemap.xml/route.ts`, `src/app/sitemap/[id]/route.ts`, `src/lib/sitemap-entries.ts`, sitemap guards |
| Every indexable public page self-canonicalizes, query strings never | `src/lib/seo.ts` (`canonicalMeta`), 18/18 public pages, `canonical-meta.guard` |
| Every public page emits Open Graph (title/description/url/type, image only when the row has one) | `ogMeta` + `og-meta.guard` |
| Thin categories are `noindex` per the archive guard | thin-content guard |

Two things the site **cannot** tell you, and this runbook exists to resolve:
1. **Whether Google has indexed any page.** Only Search Console can say that.
2. **Whether the three journal articles are indexed.** At last measurement a
   site-search probe returned zero article URLs — weak evidence only (new/small sites
   and `site:` quirks both produce zero), so it is not a verdict.

---

## 1. Google Search Console

### 1.1 Create the property
1. Go to <https://search.google.com/search-console> → **Add property**.
2. Choose **Domain** (not URL prefix) and enter `alayainsider.com`.
   - Domain properties cover `http`, `https`, `www` and non-`www` in one place. This is
     the right choice because the site is served behind Hostinger's edge, and you do not
     want a second property to reconcile.
3. Verify by **DNS TXT record**:
   - Hostinger hPanel → **Domains → alayainsider.com → DNS / Nameservers → Manage**.
   - Add a `TXT` record with the exact value Google shows (`google-site-verification=…`),
     host `@`, TTL default.
   - Wait for propagation, then click **Verify**. Typically minutes; allow up to an hour.
4. **Do not remove the TXT record afterwards.** It is the ongoing proof of ownership.

### 1.2 Submit the sitemap
1. In the property, open **Indexing → Sitemaps**.
2. Enter `sitemap.xml` (relative — the property already scopes the domain) and submit.
3. Expected result: status **Success**, "Discovered URLs" close to the live entry count
   from `/sitemap.xml`. If it says *Couldn't fetch*, open `https://alayainsider.com/sitemap.xml`
   in a browser first: it must return XML, not a redirect or an HTML error page.

> **Scale note (TASK 10 is already implemented).** Submit `sitemap.xml` once and keep
> that same stable entrypoint in Search Console. Below the configured 45,000-URL shard
> threshold, `/sitemap.xml` returns a URLset. Above it, the route returns a sitemap index
> and `/sitemap/<n>.xml` serves generated child shards of up to 45,000 URLs. The switch is
> automatic; no owner-maintained shard list or manual migration is required.

### 1.3 Inspect the pages you care about first
Use **URL Inspection** (top search bar) on each, and read *what Google says*, not what
you hope:

| URL | What you are checking |
|---|---|
| `https://alayainsider.com/` | Indexed? Which canonical did Google pick? |
| `https://alayainsider.com/products` | Indexed? Snippet sane? |
| `https://alayainsider.com/journal` | Indexed? |
| `https://alayainsider.com/journal/aesop-skincare-review` | **The thin-content question.** If "Crawled – currently not indexed", that is Google's thin-content verdict, and it is the signal behind TASK 15. |
| any `?sort=` variant | Should report the canonical as `/products` — this is the TASK 7 rule working. |

If a page is *not* indexed, click **Request indexing** once. Do not repeatedly request —
it is rate-limited and does nothing after the first ask.

### 1.4 What to read weekly (5 minutes)
- **Indexing → Pages** → the "Why pages aren't indexed" list. A growing "Crawled – currently not indexed" is thin content.
- **Experience → Core Web Vitals.** Field data only appears with real traffic; a blank report is *no data*, not a pass.
- **Enhancements → Breadcrumbs / Sitelinks searchbox** if they appear.

---

## 2. Bing Webmaster Tools

Bing also feeds DuckDuckGo, so this is not a duplicate exercise.

1. Go to <https://www.bing.com/webmasters> → **Add site** → `https://alayainsider.com`.
2. Fastest route: **Import from Google Search Console** (authorises once and copies the
   property + sitemap). Otherwise verify with the same DNS TXT pattern as §1.1.
3. **Sitemaps** → add `https://alayainsider.com/sitemap.xml` if the import did not.
4. Optional, worth doing once: **URL Submission → Submit URLs** for the home page,
   `/products`, `/journal` and the three articles.
5. Bing's **Site Scan** is useful as a second opinion on markup; ignore its advice about
   things this site deliberately does (e.g. no per-page og:image on imageless rows).

---

## 3. After the first 2 weeks — the honest reading

| Signal | Means | Then |
|---|---|---|
| Most catalogue URLs "Discovered – currently not indexed" | Normal for a new site with little external linkage | Keep publishing; do not resubmit in bulk |
| The 3 journal articles "Crawled – currently not indexed" | Google judged the ~20-word bodies thin | TASK 15 ruling: expand with real copy (and the claim gate will ask for basis fields) or unpublish |
| Coverage error "Excluded by noindex" on deep categories | The thin-content guard working as designed | Nothing |
| Canonical reported as `?sort=` | The TASK 7 rule is broken somewhere | Report it — that is a code defect, not an SEO choice |

---

## 4. What this runbook deliberately does not do

- **No bulk URL submission scripts.** With ~56 URLs they add nothing and risk treating
  the site as spam.
- **No `IndexNow` integration.** Worth revisiting only if the catalogue starts changing
  daily; at that volume, sitemap `lastmod` plus normal crawling is sufficient.
- **No credential storage.** If a future step ever needs an API key, it goes in hPanel
  environment variables, never in this repository.

---

## 5. Completion checklist

- [ ] GSC domain property verified by DNS TXT
- [ ] GSC sitemap submitted — status Success, discovered URLs ≈ live count
- [ ] URL Inspection recorded for `/`, `/products`, `/journal`, and each of the 3 articles
- [ ] Bing property added (import from GSC) and sitemap present
- [ ] First weekly read of **Pages → Why pages aren't indexed** completed
- [ ] The three articles' indexing verdict written down here (date + verdict), so TASK 15
      can be ruled on evidence rather than opinion
