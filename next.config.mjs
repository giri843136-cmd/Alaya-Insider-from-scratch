/** @type {import('next').NextConfig} */
// Deploy fingerprint, writer side: the marker is written by
// scripts/write-build-marker.mjs, chained after `next build` in
// package.json ("build": "next build && node scripts/write-build-marker.mjs").
// It deliberately does NOT use a webpack plugin — Next 16 builds with
// Turbopack by default and a webpack done-hook crashed the worker pool.
// READER: src/lib/build-marker.ts · served by GET /api/admin/build.
// ── Build identity that cannot fail to ship ────────────────────────────────
// The marker file is the primary source, but a host that runs `next build`
// itself (or copies only part of `.next`) arrives without it and then cannot
// say which build it is — a live host answered `sha: null` on 2026-11-26.
// `env` values are compiled into the server bundle at build time, so this copy
// travels with the code. Computed once here, from git when this is a checkout
// and from the marker when the marker already exists.
import { resolveSourceIdentity } from './scripts/lib/source-identity.mjs';

// Identity is resolved by the SAME module the postbuild writer uses, so the two
// can never disagree: git → verified baked identity → explicit BUILD_SHA → none.
// A baked identity is re-hashed against this source tree, so a tree edited after
// the bake compiles NO sha at all rather than a false one (the writer then fails
// the build, which is the correct direction).
const identity = (() => {
  const resolved = resolveSourceIdentity({ cwd: process.cwd() });
  if (!resolved.sha) {
    console.warn(`[next.config] build identity unknown: ${resolved.reason}`);
    return { sha: '', time: new Date().toISOString() };
  }
  return { sha: resolved.sha, time: resolved.committedAt || new Date().toISOString() };
})();

const nextConfig = {
  // Allow Arena's proxied preview origin only during development.
  ...(process.env.NODE_ENV === 'development' ? { allowedDevOrigins: ['*.e2b.app'] } : {}),
  env: {
    BUILD_SHA: identity.sha,
    BUILD_TIME: identity.time,
  },
  serverExternalPackages: ['better-sqlite3'],
  // UNIT Z2a (owner order 2026-09-28, one variable per deploy cycle):
  // constrain Turbopack's Node.js-evaluation worker pool. The host failure
  // signature is a deterministic death at the FIRST Turbopack child-process
  // spawn (evaluate_webpack_loader) at a CSS module across five builds.
  // QUOTED from the installed next@16.3.2 (node_modules/next/dist/server/
  // config-shared.d.ts:594-604): turbopackPluginRuntimeStrategy "Selects the
  // backend used by Turbopack for Node.js evaluation, e.g. webpack loaders,
  // Babel, or PostCSS. This defaults to 'childProcesses', which creates a
  // pool of child node.js processes and communicates with them over
  // sockets. 'workerThreads' runs the same work in worker threads instead."
  // -> moving loader evaluation INTO worker threads removes the child-process
  //    spawn path the failure sits on (build-only; zero runtime impact —
  //    this only affects how the BUILD evaluates loaders).
  // cpus (config-shared.d.ts:477, zod schema config-schema.js:218):
  // caps the worker pool at 1 (build-only; bounds memory/spawn count on the
  // host; zero runtime impact).
  // workerThreads (config-shared.d.ts:481, DEFAULT FALSE at :1757 — the
  // owner-named option is a DIFFERENT knob, already false): pinned
  // explicitly as a labelled NO-OP so the config states the whole surface.
  experimental: {
    turbopackPluginRuntimeStrategy: 'workerThreads',
    cpus: 1,
    workerThreads: false, // pinned default — no-op, stated per the Z2a order
    // 2026-11-21 — OWNER BUG ("I can't adjust images"): every request passes
    // through src/proxy.ts, and Next buffers the body for middleware with
    // a 10 MB default cap. A phone photo over 10 MB was therefore cut off
    // BEFORE the upload handler ran, and the owner saw an unexplained failure
    // (log: "Request body exceeded 10MB for /api/admin/upload ...").
    // The option is `proxyClientMaxBodySize` (Next 16.4 renamed the older
    // `middlewareClientMaxBodySize`, which still parses but warns). The route's own MAX_UPLOAD_SIZE is 20 MB,
    // so the transport cap is now 25 MB — strictly larger, leaving room for
    // multipart framing — and the handler's limit is the one that answers.
    proxyClientMaxBodySize: '25mb',
  },
  // OWNER RULING 2026-09-25 (410 path): the built-in trailing-slash 308
  // fired BEFORE middleware, so /product/<purged-slug>/ answered a redirect
  // instead of Gone. With skipTrailingSlashRedirect, middleware sees the
  // slash variant and answers 410 directly; NON-product paths keep identical
  // behavior because the proxy itself issues the same 308 for them.
  skipTrailingSlashRedirect: true,
  images: {
    // Escape hatch for a host whose image optimizer cannot run (a missing or
    // platform-mismatched sharp, no AVIF support, a body/memory cap on
    // /_next/image). With IMAGE_UNOPTIMIZED=1 every <Image> emits the original
    // file URL instead of /_next/image?url=…, so pictures still load — larger,
    // but present. Default stays ON: optimization is the better delivery, and
    // this switch exists so a broken optimizer is a config decision on the
    // host rather than a code change.
    unoptimized: process.env.IMAGE_UNOPTIMIZED === '1',
    // No layout needs a 3840 source: heroes are `unoptimized` (native file)
    // and every other <Image> carries `sizes`, so the browser picks from
    // srcset. Without the 3840 cap Next still emitted it as the fallback
    // `src` on every sized image (journal cards fetched w=3840).
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    formats: ['image/webp', 'image/avif'],
    minimumCacheTTL: 60,
  },
  // Low-memory production tuning
  poweredByHeader: false,
  // Root-level shard URLs establish sitemap scope for discovery by robots.txt.
  // Keep the existing nested route working for old sitemap indexes and links.
  async rewrites() {
    return { beforeFiles: [{ source: '/sitemap-:shard(\\d+).xml', destination: '/sitemap/:shard.xml' }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      // SINGLE SOURCE OF TRUTH (owner decision, 2026-09-19): ALL cache-family
      // headers (Cache-Control/Pragma/Expires/Surrogate-Control) are owned by
      // src/proxy.ts, which branches per-request (admin/API/cookie/
      // anonymous/images). This config previously ALSO set a no-store family
      // on /admin/:path* — layered duplication that could never win (proxy
      // runs closer to the response) and only muddied header forensics.
      // This headers() block now carries SECURITY headers ONLY.
      {
        source: '/(.*)',
        headers: [
          // Prevent MIME type sniffing
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Prevent clickjacking. The hosted preview build (owner approval of a
          // layout change) is shown inside an iframe, which SAMEORIGIN would
          // refuse; that opt-in is an env var set only on a preview server.
          ...(process.env.ADS_PREVIEW_FRAME === '1'
            ? []
            : [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }]),
          // Control referrer info
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Restrict browser features
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()' },
          // Force HTTPS for 1 year (HSTS)
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
          // Prevent page from being cached with sensitive data
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          // Per-request nonce CSP is generated by src/proxy.ts. Static headers
          // cannot safely authorize inline scripts without allowing unsafe-inline.
        ],
      },
    ];
  },
};

export default nextConfig;
