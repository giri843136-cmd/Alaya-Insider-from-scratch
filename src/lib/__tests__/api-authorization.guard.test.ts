/**
 * GUARD — every API route is independently protected, or explicitly public.
 *
 * OWASP's Next.js guidance is blunt about this: route handlers must check
 * authorization themselves. Middleware (here `src/proxy.ts`) is a second layer,
 * never the only one — a hidden admin page has never protected an API, and a
 * matcher typo has silently un-gated whole namespaces on real projects.
 *
 * The repository already gated its handlers individually, and the admin routes
 * are deliberately thin re-exports of one canonical handler (one implementation,
 * two entry points). That is good, but nothing enforced it: a new route could
 * ship unguarded and no test would notice.
 *
 * This suite makes the property mechanical. It walks `src/app/api`, follows
 * re-exports to the handler that actually runs, and requires either:
 *
 *   - a real authorization CALL (`getAuthUser()`, `requireAdmin()`, …) in the
 *     executing handler, or
 *   - an entry in PUBLIC_ROUTES with a written reason.
 *
 * It also fails when an allowlist entry goes stale, and when a public route
 * grows a mutating method that nobody classified.
 */
import fs from 'fs';
import path from 'path';

const API_ROOT = path.join(process.cwd(), 'src', 'app', 'api');

/** Authorization helpers that actually run inside a handler. Must be CALLED. */
const AUTH_CALL = /\b(getAuthUser|requireAdmin|requireUser|requirePermission|getUserFromRequest|assertAdmin|verifyCronSecret|isCronAuthorized|checkCronAuth|verifyCronRequest)\s*\(/;

/**
 * The complete set of routes that answer without a session, each with the
 * reason it is safe. Adding a route to this list is a security decision, so the
 * reason is deliberately part of the record.
 */
const PUBLIC_ROUTES: Record<string, string> = {
  '/api/auth/login':
    'Sign-in itself. Authenticates credentials, then grants a session; lockout + rate limit guard it.',
  '/api/clicks':
    'Affiliate click beacon written by anonymous shoppers. Validated and rate limited; never returns data.',
  '/api/mcp':
    'Published read-only MCP catalogue server (initialize/tools/list/tools/call/ping). No writes, rate limited, expensive tool capped per request.',
  '/api/products':
    'Published catalogue JSON for crawlers and the filters UI — the same query the server-rendered /products page uses. Mutating methods are 401 stubs with no handler logic.',
  '/api/products/available':
    'Public stock/availability lookup used by product pages for anonymous visitors.',
  '/api/products/room':
    'Read-only GET for a fixed list of showroom scenes. Rate limited and restricted to published, active products with public name, image, category and slug.',
  '/api/looks/fabric':
    'Read-only rate-limited GET for public 3D previews. Only a 36 by 36 RGB swatch from a published clothing slug and approved source. No customer data, arbitrary URLs or writes.',
  '/api/looks/asset':
    'Read-only rate-limited public model viewer. Only fixed display bodies and embedded GLBs for published product slugs in the dedicated fitting directory can be served.',
  '/api/looks':
    'Rate-limited GET for anonymous product pages. Only published, eligible fashion pieces are returned, projected to slug, title, role, shade and photo. No retailer URLs, saved looks or account data.',
  '/api/looks/cutout':
    'Rate-limited read-only GET for the illustrated outfit model. Serves server-processed copies of local images from public/ only (no external URLs fetched, no catalogue data returned); never mutates or exposes anything beyond the requested photo.',
  '/api/products/recommendations':
    'Anonymous category suggestions, GET only; published products and an explicit public field list, bounded slugs, rate limited.',
  '/api/products/sample-csv':
    'Public download of the import template — a static sample, no catalogue data.',
  '/api/compare/products':
    'Resolves the shopper\'s own comparison tray (slugs kept in their browser) into the columns of the side-by-side table — owner ruling 2026-11-30, comparing is the visitor\'s choice. Published, non-deleted rows only; an explicit field allow-list (no price, rating, tracking or affiliate URL); slug list capped and rate limited; GET only.',
  '/api/search':
    'Public catalogue search. Published rows only, rate limited.',
  '/api/search/suggest':
    'Public autocomplete. Published rows only, rate limited.',
  '/api/discover':
    'Public product discovery by image or description — the point of it is that an anonymous shopper can use it without signing in. PUBLISHED, NON-DELETED rows only, re-checked at hydration; results carry no numeric score; the response never includes price, rating, tracking or affiliate URLs (publicProduct allow-list). POST reads the body and writes nothing to the catalogue; the only writes are a rate-limit counter and discovery_events telemetry. Rate limited to 12/min per IP, image capped at 6 MB and 4 MIME types, and every outbound model payload passes prompt-fence.ts.',
  '/api/discover/similar':
    'Public "more like this" for a published product slug. Same allow-list, same published-only rule, excludes the product itself, GET only, 60/min per IP, no writes beyond telemetry.',
  '/api/client-error':
    'Error-boundary beacon from a visitor whose page crashed — by definition anonymous. Accepts three short strings, rejects non-same-origin paths, rate limited; writes only operator records.',
  '/api/uploads/[filename]':
    'Public image serving for product media. Filename is basename-checked, realpath-contained, extension allowlisted and the bytes are verified at the serving boundary.',
  '/api/brands':
    'Public brand directory listing (GET only, BRAND_PUBLIC_FIELDS allow-list). POST is session-gated.',
  '/api/collections':
    'Public active collections listing (GET only). POST is session-gated.',
  '/api/collections/[id]':
    'Public active collection detail with publicProduct() projection when unauthenticated (GET only); admin roles receive full editor shape. PUT/DELETE are session-gated.',
  '/api/comparisons':
    'Public published comparisons listing (GET only, PUBLIC_COMPARISON_COLUMNS allow-list). POST is session-gated.',
  '/api/homepage':
    'Public visible homepage sections (GET only, is_visible=1 when unauthenticated). PUT is session-gated.',
  '/api/pages/[slug]':
    'Public editorial/legal page content (GET only). PUT is session-gated.',
  '/api/contact':
    'Public contact form submission (POST only, validated and rate limited). GET/PATCH/DELETE are session-gated.',
  '/api/newsletter/showroom': 'Public signup availability boolean and preflight only. POST reuses the rate-limited, validated newsletter handler.',
  '/api/newsletter':
    'Public newsletter subscription (POST only, validated and rate limited). GET is session-gated.',
  '/api/products/[id]':
    'Public published product detail with publicProduct() projection (GET). Mutating methods are writeNotAllowed() 401 stubs.',
};

/** Public routes allowed to accept a mutating method, and why. */
const PUBLIC_MUTATING: Record<string, string> = {
  '/api/auth/login': 'POST establishes a session — that is its whole purpose.',
  '/api/clicks': 'POST records an outbound click for an anonymous shopper.',
  '/api/client-error': 'POST records a page crash for the anonymous visitor it happened to.',
  '/api/contact': 'POST submits the public contact form; validated and rate limited.',
  '/api/newsletter/showroom': 'POST uses the same public opt-in handler. No subscriber records can be read through this route.',
  '/api/newsletter': 'POST subscribes an email to the public newsletter; validated and rate limited.',
  '/api/mcp': 'POST is the JSON-RPC transport; the server exposes no writing tools.',
  '/api/products':
    'POST/PUT/PATCH/DELETE are `writeNotAllowed` 401 stubs with no handler logic and no DB access.',
  '/api/products/[id]':
    'POST/PUT/PATCH/DELETE are `writeNotAllowed` 401 stubs with no handler logic and no DB access.',
  '/api/discover':
    'POST is how a shopper submits a photo or a description. It runs no privileged operation: it reads published products, writes only a rate-limit counter and a telemetry row, and returns the same public projection the anonymous GET /api/products already serves.',
};

/** Exact public mutating methods — a route-level exemption must not bless a new verb. */
const PUBLIC_MUTATING_METHODS: Record<string, string[]> = {
  '/api/auth/login': ['POST'],
  '/api/clicks': ['POST'],
  '/api/client-error': ['POST'],
  '/api/contact': ['POST'],
  '/api/newsletter/showroom': ['POST'],
  '/api/newsletter': ['POST'],
  '/api/mcp': ['POST'],
  '/api/products': ['POST', 'PUT', 'PATCH', 'DELETE'],
  '/api/products/[id]': ['POST', 'PUT', 'PATCH', 'DELETE'],
  '/api/discover': ['POST'],
};

type Route = { route: string; file: string; methods: string[] };

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === 'route.ts') out.push(full);
  }
  return out;
}

const METHODS = /\bexport\s+(?:(?:async\s+)?function\s+|const\s+)(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;

function methodsOf(source: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(METHODS)) found.add(match[1]);
  // `export { writeNotAllowed as POST }` and re-exported methods.
  for (const match of source.matchAll(/export\s*\{[^}]*\bas\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) {
    found.add(match[1]);
  }
  return [...found].sort();
}

/**
 * Follow `export { … } from '…'` to the file whose code actually executes.
 * Admin routes use this pattern so there is exactly one implementation.
 */
function reexportsOf(file: string, depth = 0): Array<{ file: string; methods: string[] | null }> {
  const source = fs.readFileSync(file, 'utf8');
  if (depth > 4) return [{ file, methods: null }];
  const reexports = [...source.matchAll(/export\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)];
  const isThin = source.split(/\r?\n/).length <= 40;
  if (!reexports.length || !isThin) return [{ file, methods: null }];

  const resolved: Array<{ file: string; methods: string[] | null }> = [];
  for (const m of reexports) {
    const exportedNames = m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const asMatch = /\bas\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/.exec(s);
        return asMatch ? asMatch[1] : s;
      })
      .filter((name) => /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(name));
    const spec = m[2];
    let target = path.resolve(path.dirname(file), spec);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'route.ts');
    if (!target.endsWith('.ts')) target += '.ts';
    if (fs.existsSync(target)) {
      const sub = reexportsOf(target, depth + 1);
      for (const item of sub) {
        resolved.push({
          file: item.file,
          methods: exportedNames.length ? exportedNames : item.methods,
        });
      }
    } else {
      resolved.push({ file, methods: null });
    }
  }
  return resolved.length ? resolved : [{ file, methods: null }];
}

function handlersOf(file: string, depth = 0): string[] {
  return [...new Set(reexportsOf(file, depth).map((r) => r.file))];
}

function routes(): Route[] {
  return walk(API_ROOT)
    .map((file) => ({
      // '/api/...' — the URL a caller actually reaches, not a filesystem path.
      route: `/api${file.slice(API_ROOT.length).replace(/\\/g, '/').replace(/\/route\.ts$/, '')}`,
      file,
    }))
    .filter((entry) => entry.route !== '')
    .map((entry) => {
      const ownMethods = methodsOf(fs.readFileSync(entry.file, 'utf8'));
      const reexported = reexportsOf(entry.file).flatMap((r) => {
        const targetMethods = methodsOf(fs.readFileSync(r.file, 'utf8'));
        return r.methods ? targetMethods.filter((m) => r.methods!.includes(m)) : targetMethods;
      });
      return {
        ...entry,
        methods: [...new Set([...ownMethods, ...reexported])].sort(),
      };
    })
    .sort((a, b) => a.route.localeCompare(b.route));
}

const ALL_ROUTES = routes();

function isGuarded(route: Route): boolean {
  return handlersOf(route.file).some((handler) => AUTH_CALL.test(fs.readFileSync(handler, 'utf8')));
}

/**
 * Return only the implementation block for one exported HTTP method. We
 * intentionally stop at the next exported method rather than treating a
 * neighbouring method's auth call as protection for this one.
 */
function handlerMethodBlocks(source: string): { method: string; block: string }[] {
  const declaration = /\bexport\s+(?:(?:async\s+)?function\s+|const\s+)(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
  const matches = [...source.matchAll(declaration)];
  return matches.map((match, index) => ({
    method: match[1],
    block: source.slice(match.index!, matches[index + 1]?.index ?? source.length),
  }));
}

function blockHasAuthOrHelper(source: string, block: string): boolean {
  if (AUTH_CALL.test(block)) return true;
  // Follow same-file helper calls (e.g. authorize(req), isAuthorized(req), runRefresh(req), POST(req), writeNotAllowed())
  for (const m of block.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    const fnName = m[1];
    if (fnName === 'NextResponse' || fnName === 'ensureDbReady') continue;
    const fnDef = new RegExp(`function\\s+${fnName}\\s*\\([^{]*\\{([\\s\\S]*?)\\r?\\n\\}`, 'm').exec(source);
    if (fnDef) {
      const body = fnDef[1];
      if (AUTH_CALL.test(body) || /status:\s*401/.test(body)) return true;
      for (const inner of body.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
        const innerDef = new RegExp(`function\\s+${inner[1]}\\s*\\([^{]*\\{([\\s\\S]*?)\\r?\\n\\}`, 'm').exec(source);
        if (innerDef && (AUTH_CALL.test(innerDef[1]) || /status:\s*401/.test(innerDef[1]))) return true;
      }
    }
  }
  return false;
}

function routeMethodBlocks(route: Route): { method: string; block: string; source: string }[] {
  const results: { method: string; block: string; source: string }[] = [];
  const ownSource = fs.readFileSync(route.file, 'utf8');
  for (const b of handlerMethodBlocks(ownSource)) {
    results.push({ ...b, source: ownSource });
  }
  for (const ref of reexportsOf(route.file)) {
    if (ref.file === route.file) continue;
    const targetSource = fs.readFileSync(ref.file, 'utf8');
    for (const b of handlerMethodBlocks(targetSource)) {
      if (!ref.methods || ref.methods.includes(b.method)) {
        results.push({ ...b, source: targetSource });
      }
    }
  }
  return results;
}

describe('API authorization invariants', () => {
  it('finds the whole API surface, so an empty walk cannot pass silently', () => {
    expect(ALL_ROUTES.length).toBeGreaterThanOrEqual(90);
    expect(ALL_ROUTES.map((r) => r.route)).toEqual(expect.arrayContaining(['/api/admin/products', '/api/search', '/api/mcp']));
  });

  it('every route is independently guarded, or explicitly public with a reason', () => {
    const unguarded = ALL_ROUTES
      .filter((route) => !isGuarded(route))
      .filter((route) => !(route.route in PUBLIC_ROUTES))
      .map((route) => `${route.route} (${route.methods.join(',') || 'no methods'})`);

    // A failure here means a route answers without a session check and without
    // a written justification. Gate the handler, or add it to PUBLIC_ROUTES
    // with the reason it is safe.
    expect(unguarded).toEqual([]);
  });

  it('each non-public HTTP method has its own authorization call', () => {
    const missing = ALL_ROUTES.flatMap((route) => {
      const blocks = routeMethodBlocks(route);
      return blocks
        .filter(({ method }) => {
          if (!(route.route in PUBLIC_ROUTES)) return true;
          if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return false;
          return !PUBLIC_MUTATING_METHODS[route.route]?.includes(method);
        })
        .filter(({ block, source }) => !blockHasAuthOrHelper(source, block))
        .map(({ method }) => `${route.route} ${method}`);
    });

    // Route-level protection is not enough: GET having a user check must not
    // make an unguarded POST/DELETE in the same file appear protected.
    expect(missing).toEqual([]);
  });

  it('admin and cron namespaces are never public', () => {
    const namespacePublic = ALL_ROUTES
      .filter((route) => route.route.startsWith('/api/admin') || route.route.startsWith('/api/cron'))
      .filter((route) => route.route in PUBLIC_ROUTES)
      .map((route) => route.route);

    expect(namespacePublic).toEqual([]);
  });

  it('admin and cron handlers actually call their own authorization', () => {
    // Defence in depth: the proxy 401 and the handler check must both exist.
    const ungated = ALL_ROUTES
      .filter((route) => route.route.startsWith('/api/admin') || route.route.startsWith('/api/cron'))
      .filter((route) => !isGuarded(route))
      .map((route) => route.route);

    expect(ungated).toEqual([]);
  });

  it('a public route cannot grow an unclassified mutating method', () => {
    const offenders = ALL_ROUTES
      .filter((route) => route.route in PUBLIC_ROUTES)
      .flatMap((route) =>
        routeMethodBlocks(route)
          .filter(({ method }) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method))
          .filter(({ method }) => !(PUBLIC_MUTATING_METHODS[route.route] ?? []).includes(method))
          .filter(({ block, source }) => !blockHasAuthOrHelper(source, block))
          .map(({ method }) => `${route.route} ${method}`),
      );

    expect(offenders).toEqual([]);
  });

  it('the public allowlist has no stale entries', () => {
    const known = new Set(ALL_ROUTES.map((route) => route.route));
    const stale = [...Object.keys(PUBLIC_ROUTES), ...Object.keys(PUBLIC_MUTATING)].filter((route) => !known.has(route));
    expect(stale).toEqual([]);
  });

  it('every allowlist entry carries a written reason', () => {
    for (const [route, reason] of Object.entries({ ...PUBLIC_ROUTES, ...PUBLIC_MUTATING })) {
      expect(`${route}: ${reason.trim().length > 20}`).toBe(`${route}: true`);
    }
  });

  it('the public write stubs on /api/products stay stubs', () => {
    // The only reason a public collection route may export POST is that the
    // method answers 401 without touching the database.
    const source = fs.readFileSync(path.join(API_ROOT, 'products', 'route.ts'), 'utf8');
    expect(source).toMatch(/writeNotAllowed/);
    expect(source).toMatch(/status:\s*401/);
    expect(source).not.toMatch(/INSERT INTO|UPDATE products|DELETE FROM products/);
  });
});
