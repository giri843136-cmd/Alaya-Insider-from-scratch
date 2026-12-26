import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { getAuthSecret, assertUsableSessionSecret } from '@/lib/auth-secret';
import getDb from '@/lib/db';
import { readAppRev } from '@/lib/build-marker';
import { getPurgedSlug } from '@/lib/product-purge';
import { isMarkdownNegotiable } from '@/lib/markdown-negotiation';
import { isCertainlyMissing } from '@/lib/public-404';
import { publicResourceExists } from '@/lib/public-path-exists';
import { notFoundHtml, notFoundHeaders } from '@/lib/not-found-page';
import { sessionInvalidatedAt } from '@/lib/change-password';

/**
 * Server-side gate for the admin panel.
 *
 * Every /admin/* page except /admin/login and every /api/admin/* route
 * requires a valid session JWT (the existing auth_token cookie — same name,
 * flags and secret as src/lib/auth.ts; no new auth system). Unauthenticated:
 *   - /admin/*          → 302 redirect to /admin/login
 *   - /api/admin/*      → 401 JSON
 * This replaces the old client-side-only "Loading… shell → login form"
 * behaviour, which served 200 + the admin HTML to anyone.
 *
 * Next.js 16 Proxy runs in the Node.js runtime, which is required for JWT
 * verification because jsonwebtoken is not Edge-compatible.
 * Read-only here: no DB access, no cookie mutation.
 *
 * FIX A (TASK 2): no insecure secret fallback. getAuthSecret() throws at
 * module load when NODE_ENV=production runs without AUTH_SECRET, so an
 * under-configured deploy refuses to start instead of silently accepting
 * attacker-forged cookies.
 *
 * Defence in depth, not the only layer: every /api/* mutating handler keeps
 * its own getAuthUser() check, so authorization never depends on middleware
 * matching alone.
 */

const AUTH_SECRET = getAuthSecret();

/**
 * OWNER RULING 2026-09-24 — the 410 tombstone lookup.
 *
 * Only a TRUE tombstone intercepts: the slug must exist in purged_products.
 * A live product, a soft-deleted (recycle-bin) row, or a never-existed slug
 * passes through untouched — the page/route layer owns their semantics
 * (200 / 404). Narrow match: exactly /product/<one-segment-slug> — never
 * /product/a/b, never /api, never /product (bare).
 */
function isProductPath(pathname: string): boolean {
  // The trailing slash is part of the variant surface: /product/slug/ is the
  // same resource as /product/slug and must hit the same tombstone.
  return /^\/product\/[^/]+\/?$/.test(pathname);
}

/**
 * Cheap prefilter for the 404 branch: only the public detail shapes are worth a
 * database question. Anything else — assets, admin, APIs, bare sections —
 * returns false here and costs nothing.
 */
function mightNamePublicResource(pathname: string): boolean {
  return (
    /^\/product\/[^/]+\/?$/.test(pathname) ||
    /^\/brand\/[^/]+\/?$/.test(pathname) ||
    /^\/journal\/[^/]+\/?$/.test(pathname) ||
    /^\/collections\/[^/]+\/?$/.test(pathname) ||
    /^\/compare\/[^/]+\/?$/.test(pathname) ||
    /^\/category\/[^/]+(\/[^/]+){0,2}\/?$/.test(pathname) ||
    /^\/[^/]+\/?$/.test(pathname)
  );
}

function isPurgedSlugLookup(pathname: string): boolean {
  const slug = pathname.slice('/product/'.length).replace(/\/$/, '');
  try {
    // Slugs are minted lower-case; a case variant of a purged slug is the
    // same resource. One indexed lookup on the normalized form.
    return getPurgedSlug(decodeURIComponent(slug).toLowerCase());
  } catch {
    return false; // malformed escape: not a tombstone lookup
  }
}

function hasValidSession(req: NextRequest, allowBearer = false): boolean {
  // FIX E belt: a serving process must never verify sessions against the
  // public dev sentinel, even if one was somehow loaded at boot.
  assertUsableSessionSecret(AUTH_SECRET);
  // 2026-11-21: an API caller may present the token as Bearer, which is what
  // getAuthUser() has always accepted inside the handlers. The gate read only
  // the cookie, so a token that every route considered valid was 401'd by the
  // middleware before the route ever ran — the handler and the gate disagreed
  // about what a session is. Pages stay cookie-only: a Bearer header cannot
  // navigate a browser.
  const bearer = allowBearer ? req.headers?.get?.('authorization') || '' : '';
  const token = req.cookies.get('auth_token')?.value
    ?? (bearer.toLowerCase().startsWith('bearer ') ? bearer.slice(7).trim() : undefined);
  if (!token) return false;
  try {
    // SECURITY 2026-09-20 — claims enforcement. Signature-only verification
    // meant any leaked AUTH_SECRET was a permanent, claim-free admin key:
    // a forged token with arbitrary claims (or none) passed every gate, and
    // a token with NO exp claim never expired. Enforce the claims the app
    // actually issues (generateToken: { id, email, role } + exp):
    const decoded = jwt.verify(token, AUTH_SECRET) as
      | { id?: unknown; exp?: unknown; iat?: unknown }
      | string
      | null;
    if (!decoded || typeof decoded !== 'object') return false;
    if (typeof decoded.id !== 'string' || decoded.id.trim() === '') return false;
    if (typeof decoded.exp !== 'number') return false; // exp REQUIRED — no forever-tokens
    // The id must belong to a real, active user. Defence in depth: every
    // handler re-checks via getAuthUser(); this closes the admin-page shell
    // that previously served to any correctly-signed token.
    const row = getDb()
      .prepare('SELECT * FROM users WHERE id = ? AND is_active = 1')
      .get(decoded.id) as { updated_at?: string | null } | undefined;
    if (!row) return false;
    if (typeof decoded.iat === 'number') {
      const invalidatedAt = sessionInvalidatedAt(row.updated_at);
      if (invalidatedAt !== null && decoded.iat * 1000 <= invalidatedAt) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Hosts this deployment answers for, as the BROWSER sees them.
 *
 * OWNER REPORT 2026-11-29: "when i try to Enable 2FA its getting an error
 * message called Cross-origin request rejected." Measured cause, on a real
 * production build behind a proxy-shaped request:
 *
 *   Origin header          https://alayainsider.com
 *   request.nextUrl.origin https://0.0.0.0:3000      ← the server's BIND ADDRESS
 *
 * The old check compared those two strings, so it rejected every
 * cookie-authenticated write on this deployment — 2FA enable, and any other
 * admin save made from the browser. It only passed in the test suite because
 * the test double set nextUrl.origin to the public origin, which the real
 * server never does when it is bound to 0.0.0.0 behind a proxy.
 *
 * The correct comparison is against the identity the BROWSER addressed:
 *
 *   - `Host`             — what the browser put in the request line. In a
 *                          cross-site forgery this is OUR host while `Origin`
 *                          is the attacker's, so the comparison still fails
 *                          for the attack it exists to stop.
 *   - `X-Forwarded-Host` — the edge's own record of the public host.
 *   - the configured site host (and its www variant), so a proxy that rewrites
 *     Host still cannot lock the owner out of their own panel.
 *   - `nextUrl.host`     — keeps direct/local access (dev, smoke tests) working.
 *
 * Comparing HOSTS (not full origins) is deliberate: TLS terminates at the edge,
 * so the scheme the middleware sees is not a reliable fact. Cookie scoping does
 * the scheme work — a cookie for alayainsider.com is never sent to another host.
 */
function trustedCookieMutationHosts(request: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const add = (value: string | null | undefined) => {
    const raw = (value || '').trim();
    if (!raw) return;
    // Forwarded headers may carry a list; only the first entry is meaningful.
    const first = raw.split(',')[0].trim().toLowerCase();
    if (first) hosts.add(first);
  };

  add(request.headers.get('host'));
  add(request.headers.get('x-forwarded-host'));

  const configured = process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com';
  try {
    const site = new URL(configured);
    hosts.add(site.host.toLowerCase());
    if (!site.host.toLowerCase().startsWith('www.')) hosts.add(`www.${site.host}`.toLowerCase());
  } catch {
    /* a malformed NEXT_PUBLIC_SITE_URL must not disable the guard; the other
       sources still apply and a bad value simply contributes nothing */
  }

  try {
    add(request.nextUrl.host);
  } catch {
    /* minimal request doubles may omit nextUrl.host */
  }

  return hosts;
}

function hasSameOriginForCookieMutation(request: NextRequest): boolean {
  const method = String(request.method || 'GET').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return true;
  if (!request.cookies.get('auth_token')?.value) return true;

  // If a browser sends the ambient session cookie, Origin validation still
  // applies even when an Authorization header is also present. API clients
  // using Bearer credentials without cookies are unaffected.
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return trustedCookieMutationHosts(request).has(originHost);
    } catch {
      return false; // unparseable Origin (e.g. "null") — refuse, as before
    }
  }
  // Fail closed when a cookie-authenticated browser write has no Origin and
  // modern Fetch Metadata does not affirm same-origin.
  return request.headers.get('sec-fetch-site') === 'same-origin';
}

function continueRequest(forwardedHeaders?: Headers) {
  return forwardedHeaders
    ? NextResponse.next({ request: { headers: forwardedHeaders } })
    : NextResponse.next();
}

function rewriteRequest(url: URL, forwardedHeaders?: Headers) {
  return forwardedHeaders
    ? NextResponse.rewrite(url, { request: { headers: forwardedHeaders } })
    : NextResponse.rewrite(url);
}

function gateway(request: NextRequest, forwardedHeaders?: Headers) {
  let { pathname } = request.nextUrl;

  // Search Console 2026-12-26: these retired navigation URLs have exact live
  // replacements. Redirect both slash forms in one hop, retaining attribution.
  // Do not redirect unrelated retired products, brands or editorial pages.
  if (request.method === 'GET' || request.method === 'HEAD') {
    const legacy = pathname.replace(/\/+$/, '');
    const target = legacy === '/shop' ? '/products' : legacy === '/wishlist' ? '/saved' : null;
    if (target) {
      const res = NextResponse.redirect(new URL(target + request.nextUrl.search, request.nextUrl.origin), 308);
      res.headers.set('Cache-Control', 'private, no-cache, max-age=0, must-revalidate');
      res.headers.set('CDN-Cache-Control', 'no-store');
      res.headers.set('Surrogate-Control', 'no-store');
      return res;
    }
  }

  // ── Agent negotiation: `Accept: text/markdown` (2026-11-24) ─────────────
  // An assistant asking for a page in markdown gets the markdown twin instead
  // of HTML. A browser sends `text/html` and never enters this branch, so the
  // storefront is byte-identical for every human visitor.
  //
  // The rewrite target is a real route (src/app/md/[[...path]]/route.ts); the
  // list of negotiable paths lives in a dependency-free module so this request
  // path never drags the database into the middleware bundle. `noindex` keeps
  // the markdown from ever competing with the HTML canonical.
  if (request.method === 'GET' || request.method === 'HEAD') {
    const accept = request.headers.get('accept') || '';
    if (/\btext\/markdown\b/i.test(accept) && isMarkdownNegotiable(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = `/md${pathname.replace(/\/+$/, '')}`;
      const res = rewriteRequest(url, forwardedHeaders);
      res.headers.set('Vary', 'Accept');
      res.headers.set('X-Robots-Tag', 'noindex, follow');
      return res;
    }
  }

  // ── skipTrailingSlashRedirect companion ─────────────────────────────
  // With Next's automatic trailing-slash 308 disabled (see next.config.mjs),
  // the middleware re-issues the IDENTICAL 308 for slashed URLs — with one
  // exception carved out by the owner ruling: a PURGED slug's slashed URL
  // must answer 410 directly, never a redirect. Live products, never-existed
  // slugs and every non-product path keep today's redirect behavior exactly
  // (same status, same target) — the exemption is as narrow as the ruling.
  const hasTrailingSlash = pathname.length > 1 && pathname.endsWith('/');
  if (hasTrailingSlash) {
    pathname = pathname.replace(/\/+$/, '');
    const tombstoned = isProductPath(pathname) && isPurgedSlugLookup(pathname);
    if (!tombstoned) {
      // Base on nextUrl.origin (NOT request.url): nextUrl is what Next itself
      // hands every middleware invocation, and the guard suites drive the
      // middleware with minimal request doubles that carry nextUrl only.
      const res = NextResponse.redirect(new URL(pathname + request.nextUrl.search, request.nextUrl.origin), 308);
      // Same 2026-11-26 ruling as the anonymous branch below: a redirect is
      // cheap to recompute and must never be pinned by a shared cache.
      res.headers.set('Cache-Control', 'private, no-cache, max-age=0, must-revalidate');
      res.headers.set('CDN-Cache-Control', 'no-store');
      res.headers.set('Surrogate-Control', 'no-store');
      return res;
    }
  }

  // ── OWNER RULING 2026-09-24: the 410 tombstone intercept ───────────────
  // A purged product's URL must answer 410 Gone AT THE ORIGINAL URL — never
  // 404, never a redirect. The purge writes a tombstone row
  // (purged_products: product_id, slug, purged_at, clicks — minimum data),
  // and this lookup turns the URL into a REWRITE to /product/<slug>/gone,
  // which renders the noindex 410 payload. One indexed SQLite lookup per
  // product-page request (PRIMARY KEY on slug; measured on this DB shape in
  // the middleware-claims work: sub-0.1 ms). The rewrite carries the 410
  // headers so even a cache in front of the rewrite cannot serve it as 200.
  if (isProductPath(pathname)) {
    if (isPurgedSlugLookup(pathname)) {
      // Rewrite (never redirect) so the address bar keeps the ORIGINAL url.
      // The rewrite target is the CANONICAL slug path (no query string — the
      // gone route needs only the slug; nothing of the original request's
      // tracking params may colour the tombstone response). Slash already
      // normalized above; case folded here.
      const canonical = pathname.toLowerCase();
      const res = rewriteRequest(new URL(`${canonical}/gone`, request.nextUrl), forwardedHeaders);
      res.headers.set('X-Robots-Tag', 'noindex, nofollow');
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
  }

  // ── A 404 THE VISITOR CAN READ, WITHOUT JAVASCRIPT (owner ask, 2026-12-01) ──
  // `notFound()` from a page component leaves Next 16.4.6 answering an empty
  // <body> (upstream #99793 / #100596 / #99287): right status, right noindex,
  // blank page for any client that never runs the bundle. For a public detail
  // URL that CERTAINLY names nothing, we answer here instead — one indexed
  // lookup, the same status, a real page. Anything that might still resolve
  // (redirects, case variants, flat legacy slugs) is left to the page, because
  // a wrong 404 would break a link that works.
  if ((request.method === 'GET' || request.method === 'HEAD') && mightNamePublicResource(pathname)) {
    const missing = isCertainlyMissing(pathname, publicResourceExists);
    if (missing) {
      return new NextResponse(notFoundHtml(), { status: 404, headers: notFoundHeaders() });
    }
  }

  // CSRF defence in depth for every cookie-authenticated state change.
  if (!hasSameOriginForCookieMutation(request)) {
    return NextResponse.json(
      { error: 'Cross-origin request rejected.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // ── Admin gate ──────────────────────────────────────────────────────────
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    if (pathname !== '/admin/login') {
      if (!hasValidSession(request)) {
        const login = new URL('/admin/login', request.url);
        const res = NextResponse.redirect(login, 302);
        res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.headers.set('Pragma', 'no-cache');
        return res;
      }
      // Authenticated admin page: never cache, so one user's HTML can never
      // be served to another from the CDN.
      const res = continueRequest(forwardedHeaders);
      res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.headers.set('Pragma', 'no-cache');
      res.headers.set('Surrogate-Control', 'no-store');
      return res;
    }
    // /admin/login: the login page itself must stay public and uncacheable.
    const res = continueRequest(forwardedHeaders);
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.headers.set('Pragma', 'no-cache');
    return res;
  }

  // ── Authenticated admin API gate ────────────────────────────────────────
  // Handlers still enforce auth themselves (defence in depth); this guarantees
  // the 401 for cookie-less callers even if a route forgets.
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) {
    if (!hasValidSession(request, true)) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const res = continueRequest(forwardedHeaders);
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }

  // Public media has its own success/error cache policy in the serving route.
  // Keep this narrowly scoped: all other API responses remain no-store, and
  // missing/invalid uploads retain their route's no-store response.
  if ((request.method === 'GET' || request.method === 'HEAD') && /^\/api\/uploads\/[^/]+$/.test(pathname)) {
    return continueRequest(forwardedHeaders);
  }

  // ── Non-admin APIs: dynamic, never CDN-cached ───────────────────────────
  // Route handlers own their data freshness; caching JSON here risks serving
  // one user's error/empty state to another. Explicit no-store keeps the
  // pre-TASK-11 guarantee for APIs while public HTML becomes cacheable below.
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    const res = continueRequest(forwardedHeaders);
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.headers.set('Pragma', 'no-cache');
    return res;
  }

  // ── Any authenticated request to a non-admin path: never cache ──────────
  // A response rendered for a session-bearing request must never enter a
  // shared cache — defence in depth even though public pages are identical
  // for anonymous and logged-in visitors.
  if (request.cookies.get('auth_token')?.value) {
    const res = continueRequest(forwardedHeaders);
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.headers.set('Pragma', 'no-cache');
    return res;
  }

  // ── 410 TOMBSTONE surface: never cacheable (audit 2026-11-26) ───────────
  // `/product/<slug>/gone` answers 410 and sets `Cache-Control: no-store`
  // itself ("a tombstone page must never be served stale from a cache"), but
  // the anonymous branch below overwrote that header with s-maxage=300 +
  // stale-while-revalidate=86400. Measured on the running build: the route's
  // own intent lost to the middleware. A Gone is permanent by design here, so
  // a day of stale-while-revalidate is exactly what must not happen.
  if (/^\/product\/[^/]+\/gone\/?$/.test(pathname)) {
    const res = continueRequest(forwardedHeaders);
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.headers.set('Pragma', 'no-cache');
    res.headers.set('Surrogate-Control', 'no-store');
    return res;
  }

  // ── TASK 11: anonymous public traffic becomes CDN-cacheable ───────────
  // Deliberately NO `Vary` on cookies (must-not-vary-on-cookie): the cached
  // object is the anonymous render, identical for every visitor.
  const IMAGE_RE = /\.(png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf)$/i;
  const response = continueRequest(forwardedHeaders);
  if (IMAGE_RE.test(pathname)) {
    // Static-ish assets: long CDN life, short browser life.
    response.headers.set(
      'Cache-Control',
      'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800',
    );
    response.headers.set(
      'Surrogate-Control',
      'max-age=86400, stale-while-revalidate=604800',
    );
  } else {
    // ── OWNER RULING 2026-11-26: an admin edit must show up everywhere ────
    // "what ever the changes i will make on admin pannel it as to sink all
    // over at once it should not change."
    //
    // This branch used to answer `public, max-age=0, must-revalidate,
    // s-maxage=300, stale-while-revalidate=86400` plus a `Surrogate-Control`
    // of the same. That is a policy for a static marketing site. On a
    // catalogue it produces exactly the owner's complaint: the browser that
    // made the edit gets a `no-store` response (it carries auth_token, see
    // above) and looks correct, while every OTHER device can be handed a
    // five-minute-old copy from any shared cache — or, with
    // stale-while-revalidate, up to a DAY-old copy — and which copy arrives
    // depends on which edge or proxy happened to answer. A product appears on
    // the phone and not on the laptop, then the reverse, with no edit in
    // between.
    //
    // HTML is server-rendered on demand here (the catalogue pages are all
    // force-dynamic), so there is nothing to gain from share-caching it and
    // everything to lose.

    //   private            → never a shared cache (CDN, proxy, carrier)
    //   no-cache           → the browser may store it, but must revalidate
    //                        before every reuse, so back/forward cannot pin
    //                        a pre-edit page
    //   CDN-Cache-Control  → Cloudflare / Next / Vercel honour this over
    //                        Cache-Control; a second, louder "do not"
    //   Surrogate-Control  → Fastly / Akamai; same intent
    response.headers.set('Cache-Control', 'private, no-cache, max-age=0, must-revalidate');
    response.headers.set('CDN-Cache-Control', 'no-store');
    response.headers.set('Surrogate-Control', 'no-store');
  }
  return response;
}

/**
 * Deploy canary (owner pre-flight, 2026-09-20; owner-directed redesign
 * 2026-09-21): every response carries x-app-rev = the short sha of the
 * commit this build was produced from, read once per process from
 * .next/build-marker.json (written by scripts/write-build-marker.mjs
 * after `next build`).
 *
 * Why not the old hand-bumped APP_REV counter: a manually edited constant
 * is one forgotten edit away from blind again — rev "6" proved nothing
 * about the seven security commits that shipped after f339c33. The value
 * is now derived from the build itself; no human edits it per commit.
 *
 * A runtime started from a marker-less build (or `next dev` without a
 * readable source) emits NO header rather than a falsified one — the
 * absence is itself the "cannot date this runtime" signal.
 */
/**
 * Generate one unpredictable nonce per HTML page request. Next.js 16 reads
 * the CSP from the forwarded request headers and applies the nonce to its
 * framework scripts. The response policy is also sent to the browser.
 *
 * Static assets, API responses and machine-readable documents do not need a
 * script nonce, so they keep their existing fast paths.
 */
function needsPageCsp(request: NextRequest): boolean {
  const method = String(request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return false;
  const pathname = request.nextUrl.pathname;
  if (pathname === '/api' || pathname.startsWith('/api/')) return false;
  if (/^\/_next\//.test(pathname)) return false;
  if (/\.(?:avif|css|gif|glb|ico|jpe?g|js|json|map|png|svg|txt|webmanifest|webp|woff2?|xml)$/i.test(pathname)) return false;
  if (/\btext\/markdown\b/i.test(request.headers?.get?.('accept') || '')) return false;
  return true;
}

function contentSecurityPolicy(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development';
  const scriptSources = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    'https://www.googletagmanager.com',
    'https://www.google-analytics.com',
    // The admin validator only accepts OneLink scripts from these Amazon-owned
    // domains. Host sources are legacy-browser fallbacks; modern CSP3 browsers
    // trust only nonce-bearing root scripts because of strict-dynamic.
    'https://amazon-adsystem.com',
    'https://*.amazon-adsystem.com',
    'https://amazon.com',
    'https://*.amazon.com',
    'https://amazon.co.uk',
    'https://*.amazon.co.uk',
    // Google AdSense (2026-12-02). The loader tag itself carries the page
    // nonce, so `strict-dynamic` already trusts it and everything it injects.
    // These hosts are the CSP2 fallback for a browser that ignores
    // strict-dynamic, and the frame/connection hosts below are what the
    // loader needs once it is running — without them the script would load
    // and then silently fail to draw an ad.
    'https://pagead2.googlesyndication.com',
    'https://*.googlesyndication.com',
    'https://*.googleadservices.com',
    'https://adservice.google.com',
    'https://*.doubleclick.net',
    ...(isDev ? ["'unsafe-eval'"] : []),
  ];
  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://www.google-analytics.com https://www.googletagmanager.com https://*.amazon-adsystem.com https://*.amazon.com https://*.amazon.co.uk https://alaya-insider-api-production.up.railway.app https://www.google.com https://region1.google-analytics.com https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com",
    // AdSense draws every ad inside its own iframe, from these hosts. The old
    // policy had no frame-src at all, so `default-src 'self'` applied and every
    // ad frame would have been refused.
    "frame-src 'self' https://*.googlesyndication.com https://*.doubleclick.net https://*.googleadservices.com https://*.google.com https://*.google.co.in https://*.adtrafficquality.google https://fundingchoicesmessages.google.com",
    // Preview builds are shown to the owner inside a hosted iframe, which
    // `'self'` would refuse. Opt-in by env var only — production never sets it,
    // so the shipped policy keeps clickjacking protection.
    `frame-ancestors ${process.env.ADS_PREVIEW_FRAME === '1' ? '*' : "'self'"}`,
    "object-src 'none'",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'self'",
  ].join('; ');
}

export function proxy(request: NextRequest) {
  let res: NextResponse;
  if (needsPageCsp(request)) {
    // 192 bits from the Node CSPRNG; unique for every response and never stored.
    const nonce = randomBytes(24).toString('base64');
    const csp = contentSecurityPolicy(nonce);
    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.set('x-nonce', nonce);
    // The root layout cannot see the URL, and it must be able to tell a public
    // page from an admin screen: AdSense belongs on pages a visitor reads, not
    // on the owner's own controls (Google's policy also frowns on ads on
    // screens with no editorial content). Set here, never read from the client
    // — the proxy always overwrites whatever the request carried.
    forwardedHeaders.set('x-pathname', request.nextUrl.pathname);
    forwardedHeaders.set('Content-Security-Policy', csp);
    res = gateway(request, forwardedHeaders);
    res.headers.set('Content-Security-Policy', csp);
  } else {
    res = gateway(request);
  }

  const rev = readAppRev();
  if (rev !== null) res.headers.set('x-app-rev', rev);
  return res;
}

export const config = {
  matcher: [
    // Everything except Next.js internals and static assets.
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};