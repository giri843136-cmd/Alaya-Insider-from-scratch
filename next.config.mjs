/** @type {import('next').NextConfig} */
// Deploy fingerprint, writer side: the marker is written by
// scripts/write-build-marker.mjs, chained after `next build` in
// package.json ("build": "next build && node scripts/write-build-marker.mjs").
// It deliberately does NOT use a webpack plugin — Next 16 builds with
// Turbopack by default and a webpack done-hook crashed the worker pool.
// READER: src/lib/build-marker.ts · served by GET /api/admin/build.
const nextConfig = {
  serverExternalPackages: ['better-sqlite3'],
  // OWNER RULING 2026-09-25 (410 path): the built-in trailing-slash 308
  // fired BEFORE middleware, so /product/<purged-slug>/ answered a redirect
  // instead of Gone. With skipTrailingSlashRedirect, middleware sees the
  // slash variant and answers 410 directly; NON-product paths keep identical
  // behavior because the middleware itself issues the same 308 for them.
  skipTrailingSlashRedirect: true,
  images: {
    unoptimized: true,
  },
  // Low-memory production tuning
  poweredByHeader: false,
  async headers() {
    return [
      // SINGLE SOURCE OF TRUTH (owner decision, 2026-09-19): ALL cache-family
      // headers (Cache-Control/Pragma/Expires/Surrogate-Control) are owned by
      // src/middleware.ts, which branches per-request (admin/API/cookie/
      // anonymous/images). This config previously ALSO set a no-store family
      // on /admin/:path* — layered duplication that could never win (middleware
      // runs closer to the response) and only muddied header forensics.
      // This headers() block now carries SECURITY headers ONLY.
      {
        source: '/(.*)',
        headers: [
          // Prevent MIME type sniffing
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Prevent clickjacking
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          // Control referrer info
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Restrict browser features
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()' },
          // Force HTTPS for 1 year (HSTS)
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
          // Prevent page from being cached with sensitive data
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          // Content Security Policy - blocks inline scripts from unknown sources
          { key: 'Content-Security-Policy', value: [
            "default-src 'self'",
            "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com",
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' https://fonts.gstatic.com",
            "img-src 'self' data: blob: https:",
            "connect-src 'self' https://www.google-analytics.com https://www.googletagmanager.com https://alaya-insider-api-production.up.railway.app https://www.google.com https://region1.google-analytics.com",
            "frame-ancestors 'self'",
            "form-action 'self'",
            "base-uri 'self'",
          ].join('; ') },
        ],
      },
    ];
  },
};

export default nextConfig;
