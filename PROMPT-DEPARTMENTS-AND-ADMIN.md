You are a senior full-stack engineer working in the repository `Alaya-Insider-from-scratch` (Next.js 16 App Router, TypeScript, Tailwind, `better-sqlite3` at `data/alaya.db`). The site is Alaya Insider: an Amazon-associate storefront with a public shop and an admin panel.

Read this whole brief before touching code. You have **two jobs**:

- **A. Every department must be visible in the storefront chrome** (header rail, the "All" department panel, the search-scope dropdown, and the footer). Today only 3 of 15 show up.
- **B. The owner must be able to edit that chrome from the admin panel** — labels, order, visibility, links, footer columns, and the announcement bar — with no code change and no rebuild.

Do A first, then B. A is a small resolver change; B is a small table + API + one admin screen.

---

## 0. Ground truth you must not violate

These rules are pinned by tests and owned by the site owner. Breaking any of them fails the build or ships something the owner has explicitly rejected.

1. **Copy is frozen.** Do not reword, shorten, translate or "improve" any existing headline, label, CTA, blurb, or disclosure sentence. Layout and data plumbing only.
2. **Honesty contract.** Never add a price, discount, rating, review count, stock claim or comparison claim. The only price copy allowed is "See live price on Amazon". Star rows without numbers are forbidden.
3. **Product and category seed data is frozen for this task.** Do not edit `src/lib/seed-demo.ts`, do not invent products, do not move products between categories, do not touch `data/alaya.db` by hand. The owner imports the real catalogue himself.
4. **Guards are never deleted or skipped.** If a guard encodes a rule this brief supersedes, re-point it **by name** and leave a comment beginning `SUPERSEDED 2026-11-20:` explaining what replaced it and why. Never `it.skip`, never delete the file.
5. **Every gate must pass before you call it done:** `npx tsc --noEmit` clean, `npm run lint` 0 errors, `npm run build` succeeds, `npx jest --silent` all green. Known-good baseline: 106 suites / 856 tests passing, 8 suites skipped.
6. The shell is deliberately **full-bleed** (`--gutter` token, `.container-page` has no max-width). Do not reintroduce a 1280px container.

---

## 1. Repo map (verified, use these exact paths)

**Public shell**
- `src/app/(public)/layout.tsx` — resolves nav data once per request and passes it to `<Header>` and `<Footer>`:
  ```ts
  const navCategories = getPromotedNavCategories();
  <Header navCategories={navCategories} />
  <Footer navCategories={navCategories} />
  ```
  The file is `export const dynamic = 'force-dynamic'`, so per-request DB reads are already the established pattern.

- `src/lib/category-promotion.ts` — `getPromotedNavCategories()` returns only parentless categories that satisfy the "promotable" predicate (holds at least one published, non-deleted product). This is the single reason you see 3 departments: exactly 3 departments have products.
  Its doc comment records two older owner rulings (UNIT W / UNIT X, 2026-09-28) that introduced the auto-hide rule. You are superseding that rule **for navigation only**.

- `src/components/public/Header.tsx`
  - `navCategories.map(...)` renders the department links in the dark rail (row 2).
  - Six hardcoded links follow them: `/products` ("Shop all"), `/products?sort=popular` ("Trending products"), `/collections`, `/journal`, `/brands`, `/categories`.
  - The `All` trigger opens `#department-panel`, a mega-menu that lists `navCategories` in a 3-column grid.
  - `searchField()` renders the scoped search form; its `<select name="dept">` options are `navCategories` with a leading `<option value="">All</option>`.

- `src/components/public/Footer.tsx` — a `columns` array built in the component: `Shop` (fixed), `Discover` (`/journal` + `navCategories.map`), `Company` (fixed), `Legal` (fixed).

**Catalogue data**
- `src/lib/products-page-data.ts` → `getFilterFacets()` already returns **all** categories with `parent_name`, ordered by `sort_order, name`.
- `src/app/(public)/products/ProductsControls.tsx` filters that list with `!c.parent_name` for the Department dropdown — so the `/products` filter already shows all 15. Do not "fix" that file; it is not the broken surface.

**Database (`src/lib/schema.ts`, applied on boot)**
- `categories` (id, name, slug, parent_id, sort_order, is_featured, image, description, …) — 15 mains + children; a parked subtree lives under `__parked-legacy__` and must never appear in nav.
- `menus` — `id, location TEXT, items TEXT (JSON), updated_at`. **Schema exists and has zero readers.** This is where the new chrome links belong.
- `site_settings` (key, value, group_name) — generic key/value; use for the announcement bar.
- `homepage_sections` — already editable at `/admin/homepage` (title, subtitle, visibility, order). Do not duplicate it.
- Migrations are additive and idempotent, e.g.:
  ```ts
  try { db.exec(`ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER NOT NULL DEFAULT 0`); } catch {}
  ```

**Admin**
- Pages: `src/app/admin/<entity>/page.tsx` (client components), all under `src/components/admin/AdminShell.tsx`.
- Sidebar list: array at the top of `AdminShell.tsx` (~line 16), entries like `{ href: '/admin/categories', icon: '≡', label: 'Categories' }`. Add your new screen there.
- Writes: **all admin writes must go through `writeAdmin()`** in `src/lib/admin-auth-context.tsx` (line ~103). It fetches, parses the body and throws on `!res.ok`, so a failed write can never be reported as success. A guard (`admin-write-chokepoint.guard.test.ts`) scans the tree for raw `method: 'POST' | 'PUT' | 'DELETE' | 'PATCH'` outside that helper and fails the suite. Do not bypass it.
- API routes: `src/app/api/<entity>/route.ts` (`GET`/`POST`) plus `src/app/api/<entity>/[id]/route.ts`. Read the existing `/api/categories/route.ts` for the pattern: `ensureDbReady()`, `getDb()`, `getAuthUser(req)` for session gates, an explicit field allow-list (`CATEGORY_ADMIN_FIELDS` vs `CATEGORY_PUBLIC_FIELDS`), `uuid()` ids, `slugify`.
- Activity log: admin writes are recorded (see `/admin/activity`). New write routes must log too — copy how an existing route does it.

**Tests that will be affected (read them before you start)**
- `src/lib/__tests__/chrome-links.guard.test.ts` — regex-extracts every static `href="/..."` / `href: '/...'` from `Header.tsx` and `Footer.tsx` and asserts the route exists. **Moving links into the DB will silently empty this guard**: it would pass while checking nothing. You must re-point it so it validates (a) the exported default link arrays, and (b) any URL the admin is allowed to save.
- `src/lib/__tests__/unit-x-vocabulary.guard.test.ts` (auto-hide vocabulary) — expects the "empty category is hidden" rule. Re-point by name with a `SUPERSEDED` comment.
- `src/lib/__tests__/admin-api-shape.guard.test.ts`, `admin-write-namespace.guard.test.ts`, `admin-read-gates.guard.test.ts`, `admin-select-contract.guard.test.ts`, `admin-write-chokepoint.guard.test.ts` — structural rules for admin routes/components. Follow the existing shapes; don't invent a new one.
- `src/lib/__tests__/disclosure-compliance.test.ts` — pins the Amazon Associate sentence and its classes in the footer. Don't move that node.

---

## 2. JOB A — every department visible

### A1. New resolver, same cost

In `src/lib/category-promotion.ts`, add:

```ts
/**
 * 2026-11-20 (owner): "in filter option only 3 departments is showing it should
 * show all departments". Navigation shows EVERY department the owner has
 * published; the promotable predicate now only decides ordering/badging, never
 * visibility. The parked subtree (__parked-legacy__ and descendants) is the one
 * exclusion — those are retired slugs with 301s, not departments.
 */
export function getNavDepartments(): Array<{ slug: string; name: string; is_live: boolean }>
```

Rules:
- `parent_id IS NULL`, excluding the parked root and anything under it.
- Order by `sort_order, name`.
- `is_live` = the existing promotable predicate (reuse `getPromotableCategorySlugs()`); the UI uses it only to grey a name, never to hide one.
- One query plus the existing set lookup — do not do an N+1 per department.
- Keep `getPromotedNavCategories()` exported (other code and tests import it); mark it deprecated in a comment. Do not delete it.

### A2. Wire the four surfaces

`src/app/(public)/layout.tsx` → resolve `getNavDepartments()` and pass it down as `navDepartments`. Keep the prop name `navCategories` only if you update every consumer at once; otherwise rename cleanly (Header, Footer, layout, and their tests, in one commit).

1. **Header dark rail** — render every department. The rail is already `overflow-x-auto no-scrollbar`, so 15 links scroll horizontally on small screens; verify at 1024 that the row does not look broken and that the trailing fixed links remain reachable.
2. **`All` mega-menu** (`#department-panel`) — every department in the existing 3-column grid.
3. **Search scope `<select name="dept">`** — every department, `All` first. **Important:** `/api/search` currently returns 0 results for any `dept` value (the recursive filter is broken and was deliberately frozen with the data). Listing all departments makes that pre-existing defect more visible. Fix the search route's `dept` filter so it matches a department **and its whole subtree** (recursive CTE over `categories.parent_id`, then products whose `category_id` or `subcategory_id` is in that set). This is a query fix, not a data change.
4. **Footer `Discover` column** — show the first 8 departments, then an "All departments" link to `/categories`. A 15-item column is unbounded on mobile; 8 + link is the bounded version. (If the owner later wants all 15, that becomes a `menus` flag in Job B.)

Empty departments must still navigate to a real category page. Verify one takes you to a page with the honest empty state, not a 404 and not a redirect loop.

### A3. Tests for A

New: `src/lib/__tests__/nav-departments.guard.test.ts`
- `getNavDepartments()` includes a department with no products (assert against a fixture/mocked DB, matching the style of existing lib tests).
- It excludes `__parked-legacy__` and its descendants.
- It is ordered by `sort_order`.
- Header renders one rail link per department (source-level assertion is fine, in the style of `chrome-links.guard.test.ts`).
- The search-scope `<select>` is fed by the same array, not by a second hardcoded list.

Re-point `unit-x-vocabulary.guard.test.ts` with a `SUPERSEDED 2026-11-20:` note.

---

## 3. JOB B — the admin owns the chrome

Owner's words: "everything is to be linked with the admin pannel. in admin pannel i should have an complete accesee to make required changes."

Scope this precisely to the chrome (do **not** redesign the admin, do not touch auth, products, imports, analytics):

### B1. Data model

Use the existing, unused `menus` table. Three rows, seeded idempotently on boot if missing:

| location | purpose |
|---|---|
| `header_rail` | the fixed links after the departments: Shop all, Trending products, Collections, Guides, Brands, All departments |
| `footer_shop` / `footer_company` / `footer_legal` | one row per footer column |
| `footer_discover` | the Discover column (Guides + department links, `{ "source": "departments", "limit": 8 }`) |

`items` is a JSON array: `[{ "label": string, "href": string, "visible": boolean, "sort": number }]`. Seed exactly today's labels and order — the storefront must look **identical** after deployment.

Also add to `categories` (additive, `try/catch` style):
```ts
try { db.exec(`ALTER TABLE categories ADD COLUMN show_in_nav INTEGER NOT NULL DEFAULT 1`); } catch {}
```
`getNavDepartments()` respects it. Default 1 keeps all 15 visible.

Add `site_settings` keys for the announcement bar: `announcement_text`, `announcement_href`, `announcement_visible` — seeded from the current hardcoded string in `src/app/(public)/page.tsx` (the "Summer essentials" strip). **Do not rewrite that sentence** — move it verbatim.

### B2. API

`src/app/api/menus/route.ts`
- `GET ?location=header_rail` — admin only (`getAuthUser`), returns items.
- `PUT` — admin only, body `{ location, items }`. Validate hard:
  - `label` 1–60 chars, no HTML;
  - `href` must start with `/` (internal only — no `javascript:`, no absolute external URLs in chrome);
  - `href` must resolve to a real route: reuse the resolution logic from `chrome-links.guard.test.ts` as a shared helper (`src/lib/chrome-links.ts`) so the guard and the API enforce the same rule;
  - reject unknown `location`;
  - normalise `sort` to the array index;
  - one `UPDATE`, then log to the activity log with a before/after summary.

`src/app/api/settings/route.ts` — extend (or add keys to) the existing settings route for the three announcement keys.

### B3. Admin screen

New `src/app/admin/chrome/page.tsx` + a component under `src/components/admin/`, added to the `AdminShell` nav as `{ href: '/admin/chrome', icon: '☰', label: 'Storefront Chrome' }`.

Tabs within one page (no new routes):
1. **Header rail** — reorderable list (move up/down is fine; no drag library), label input, href input, visible toggle, Add link, Remove. Preview of the resulting order as text.
2. **Search scope** — the 15 departments with a per-department `show_in_nav` checkbox and a hint that an empty department still opens a valid category page.
3. **Footer** — four column editors (title + items) and the Discover limit.
4. **Announcement bar** — text, href, visible.

Behaviour:
- All writes go through `writeAdmin()`.
- Save button shows a real success/failure state derived from the response, never optimistically.
- After saving, a "View storefront" link opens `/` in a new tab.
- If the DB has no rows yet, the screen shows the seeded defaults rather than an empty editor.

### B4. Storefront reads the DB

`src/app/(public)/layout.tsx` resolves `menus` + settings **once** and passes them into `Header` / `Footer` / the announcement strip. Both components must fall back to their current hardcoded arrays when the row is missing or empty, so a fresh database (and every existing test fixture) still renders the exact current chrome.

The announcement strip currently lives in `src/app/(public)/page.tsx`; move its string into the settings read, keep the copy byte-identical.

### B5. Tests for B

- `menus` round-trip: PUT then GET returns the normalised list, sorted, with invisible items retained.
- Rejection cases: external `href`, unknown `location`, empty `label`, unauthenticated request (401).
- `chrome-links` re-pointed: the **default seed arrays** resolve to real routes, and a future link saved through the API cannot escape the same check.
- Storefront renders the fallback chrome when `menus` is empty (RSC render test in the style of the existing homepage tests).
- `show_in_nav = 0` removes a department from rail, mega-menu, search scope and footer Discover, in one assertion per surface.

---

## 4. Definition of done

1. All 15 departments appear in: dark rail, `All` panel, search-scope dropdown, footer Discover (8 + link). No department is hidden for being empty.
2. `/products` department filter still lists all 15 and actually filters.
3. `/api/search?dept=<slug>` returns the department's products (subtree included) instead of 0.
4. Admin → Storefront Chrome: edit a label → save → refresh storefront → new label, no rebuild. Hide a department → gone from all four surfaces. Reorder → new order. Toggle announcement → appears/disappears.
5. Every admin write is recorded in the activity log.
6. `npx tsc --noEmit` clean · `npm run lint` 0 errors · `npm run build` ok · `npx jest --silent` green, with the new suites counted.
7. Visual check by screenshot at **390 / 768 / 1024 / 1440 / 1920**: the rail does not overflow the page, the mega-menu stays inside the viewport, the footer columns do not wrap into a wall of text, and there is still no left/right gutter (the shell is full-bleed on purpose).

## 5. Traps in this repo (each one has bitten before)

- `npm ci` is required at the start of a session — `node_modules` and `.next` are not preserved.
- `npx tsc` alone resolves to `tsc@2.0.4`; always `npx tsc --noEmit`.
- `npm run build` **truncates** `data/alaya.db`; the seed runs on server boot. So: build → `AUTH_SECRET=devsecret npx next start -p 3200 -H 0.0.0.0` → hit `/` once → then test.
- `next start` fails without `AUTH_SECRET` set.
- `src/components/public/DestinationSelector.tsx` and several API routes are **CRLF**. Read with `open(p, newline='')` and write with `newline=''`, or you will mangle line endings.
- Do not use blind string replacement. Assert the match count before writing (`assert s.count(old) == 1`), and re-check which edits landed after any script that raises.
- Tailwind arbitrary values containing spaces are dropped at build time. Use the CSS file for anything with a space in it.
- Inside JSX, `{/* comment */}` is only valid in children position. Inside a ternary's expression position use `/* comment */`, or the file will not parse.
- Screenshots taken without forcing `loading="eager"` and scrolling through the page show blank image tiles that look like missing assets. They are not: check the file returns 200 before "fixing" anything.
- `lsof` does not exist in the sandbox. Stop dev servers by process id.
- Do not run `git clean`, `git reset --hard`, or revert files. Never delete the repo root.

## 6. Out of scope (say no to yourself)

- Any change to product data, prices, ratings, images, or `seed-demo.ts`.
- Redesigning the admin panel or the storefront.
- Auth, billing, imports, Amazon API, analytics.
- Rewriting copy, including the announcement sentence.
- Adding external links to the chrome.
