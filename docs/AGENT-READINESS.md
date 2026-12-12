# Agent readiness (2026-11-29)

Six findings from an agent-readiness audit of alayainsider.com. This page is the
honest state of each one: what is done, what is deliberately not, and what is
left for the owner.

| # | Finding | State |
|---|---|---|
| 1 | Organization node missing telephone and address | **Done at the level the owner chose** — city, region and country are published; no street, no postal code, no telephone |
| 2 | No `sameAs` links | **Mechanism done, values needed** — six social settings feed it; all empty today, and nothing is invented |
| 3 | Prices not reachable / not marked up | **Structure live, no data** — Offer is emitted only from a stored price; the catalogue has none (owner decision: leave it that way until real products exist) |
| 4 | No WebMCP tools on page load | **Done** — three read-only tools, registered on mount, proven in a DOM |
| 5 | `/.well-known/mcp/server-card.json` 404 | **Done, and the server it advertises is real** — `/api/mcp` answers |
| 6 | Content Signals absent from the earlier crawl scan | **Done in source; live re-scan pending** — `/robots.txt` declares search and AI-input permission while not granting AI training use |

## 1. The business node

`src/lib/structured-data.ts` builds the Organization entity from `site_settings`
on every request. The address is assembled from six keys, and a key that is
empty contributes nothing:

| Setting | Published as | Default |
|---|---|---|
| `business_street` | `streetAddress` | empty — not published |
| `business_city` | `addressLocality` | `Bengaluru` |
| `business_region` | `addressRegion` | `Karnataka` |
| `business_postal_code` | `postalCode` | empty — not published |
| `business_country` | `addressCountry` | `IN` |
| `contact_phone` | `telephone` + `contactPoint.telephone` | empty — not published |

The owner's decision (2026-11-26) was the city level: enough for an assistant to
answer "where is this business", without publishing a street address or a phone
number. All of it is editable in **Admin → Settings → Business details**.

### The migration trap this exposed

`seedSettings()` used to return early when *any* settings row existed. A
production database therefore could never gain a new key — the six
business-detail settings would simply never have existed there, and the audit
would have stayed red no matter what the owner typed.

It now inserts **per key, `INSERT OR IGNORE`**: an existing database gains the
missing keys, and every value the owner has edited is preserved. Verified by
deleting the keys from a populated database, editing `site_name`, rebooting, and
confirming the keys returned with defaults while the edited name survived.

## 2. sameAs

`social_instagram`, `social_twitter`, `social_pinterest`, `social_youtube`,
`social_linkedin`, `social_facebook`. A handle (`@alayainsider`) or a full URL
both resolve to a profile URL; an empty setting produces no link at all.

**Every one of these is empty today**, so the Organization carries no `sameAs`.
That is deliberate: inventing a profile URL for an account the business does not
have is a false claim about the entity. Fill any of them in Admin → Settings →
Social Links and the link appears on the next request.

## 3. Prices

`src/lib/product-schema.ts` emits an Offer — `price`, `priceCurrency`, `url` —
only when the catalogue's own `current_price` is a positive number. Nothing is
fetched, estimated, defaulted or scraped.

Every product currently has `current_price` NULL, so no page emits an Offer.
The owner's decision was to leave prices out until the catalogue holds real
products and real prices, rather than to publish a number the site does not have.

When prices arrive (Admin → Import, or the product editor) the markup turns
itself on, per product, with no further code change:

```json
"offers": {
  "@type": "Offer",
  "url": "https://alayainsider.com/product/muji-aroma-diffuser",
  "price": "199.95",
  "priceCurrency": "INR"
}
```

`availability` is never asserted (no stock tracking) and ratings/reviews are
never emitted (no verified source).

## 4. WebMCP

`src/components/public/AgentTools.tsx`, mounted once from the root layout:

| Tool | Backed by |
|---|---|
| `search_alaya_catalogue` | `/api/search/suggest` — the same ranking the header dropdown uses |
| `find_alaya_products` | `/api/products?search=…` |
| `get_alaya_product` | `/api/products/<slug>` |

Feature-detected; each registration wrapped so one rejected tool cannot cost the
others; undo functions honoured on unmount; a browser without WebMCP runs
nothing. The header search form also carries `toolname` / `tooldescription` for
declarative WebMCP.

## 5. The MCP Server Card, and the server behind it

Publishing a card that points at a dead endpoint would be a claim with nothing
behind it, so the endpoint exists: **`POST /api/mcp`**, stateless JSON-RPC 2.0
over HTTP.

| Method | Answer |
|---|---|
| `initialize` | protocol `2025-06-18`, tools capability, server info |
| `tools/list` | the four catalogue tools with JSON Schemas |
| `tools/call` | real catalogue data |
| `ping` | `{}` |
| a notification | `202` with no body |
| anything else | JSON-RPC error `-32601` |

Tools are read-only: `search_catalogue`, `find_products`, `get_product`,
`list_departments`. Rate limited (120/min/IP), CORS open, no authentication
because everything it serves is already public.

`GET /.well-known/mcp/server-card.json` is generated from the same constants the
server uses, so the card cannot advertise a tool the endpoint does not serve —
a guard test asserts the two lists are identical.

## 6. Content Signals

The route handler at `src/app/robots.txt/route.ts` serves a plain-text root
`/robots.txt` with the following publisher preferences:

```text
User-Agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=no
```

- `search=yes` permits search indexing.
- `ai-input=yes` permits use as source material for AI answers and citations.
- `ai-train=no` does **not** grant permission for model-training use.

The same response preserves the existing disallows for `/admin/`, `/api/` and
`/go/`, publishes the sitemap and points agents to `/llms.txt`. The directive
is a published preference, not technical access control; a crawler may choose
whether to honour it.

PR #203 adds a route-level regression guard in
`src/lib/__tests__/agent-readiness.guard.test.ts` for the HTTP response,
Content-Signal value, disallow rules and `/llms.txt` pointer. The earlier
user-provided AI visibility scan was dated 2026-11-20 (56/100), before the
current route implementation. No new score or crawler recognition is claimed:
re-deploy and re-run the external scan to verify that the live site exposes it.

## Verifying it

```bash
curl -sI https://alayainsider.com/.well-known/mcp/server-card.json | head -5
curl -s -X POST https://alayainsider.com/api/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}'
```

Tests: `src/lib/__tests__/agent-readiness.guard.test.ts` (17 guards, including
the endpoint, card and Content Signals),
`src/components/public/__tests__/agent-tools.behaviour.test.ts` (5 DOM tests),
`src/lib/__tests__/product-schema.test.ts` (the Offer contract).
