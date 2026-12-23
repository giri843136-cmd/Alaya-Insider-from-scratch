import { analyticsId } from '@/lib/storefront-settings';
import type { Metadata } from "next";
import Script from "next/script";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";
import { getOneLinkSrcs } from '@/lib/onelink-server';
import ConsentAnalytics from '@/components/analytics/ConsentAnalytics';
import {
  getSiteIdentity,
  organizationNode,
  safeJsonLd,
  webSiteNode,
  jsonLdGraph,
} from '@/lib/structured-data';
import AgentTools from '@/components/public/AgentTools';
import { ADSENSE_CLIENT } from '@/lib/adsense';

// Both faces are vendored in src/app/fonts (SIL OFL, licence next to the file)
// and emitted from /_next/static/media at build time. No Google origin, no
// render-blocking stylesheet, and the build needs no network — which the old
// <link href="fonts.googleapis.com"> and next/font/google both did.
const sans = localFont({
  src: [{ path: "./fonts/Inter-latin-variable.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-sans",
  display: "swap",
  // Keep fonts demand-loaded instead of preloading on every route. In
  // particular, admin pages do not consistently use these faces, and global
  // preloads produced browser warnings for unused font resources.
  preload: false,
});
const display = localFont({
  src: [{ path: "./fonts/Fraunces-latin-variable.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-display",
  display: "swap",
  preload: false,
});



/**
 * Google AdSense (owner, 2026-12-02).
 *
 * The publisher tag has to be in <head> on every page — that is the whole
 * trigger for Auto ads, which then chooses the placements. Two things about
 * this site make the pasted snippet insufficient on its own:
 *
 *  - the page carries a per-request nonce CSP, so a bare <script src> would be
 *    refused. The tag therefore takes the nonce like every other script here
 *    (and `strict-dynamic` lets it load the scripts it injects);
 *  - the CSP had no frame-src, and ads render in iframes — see the ad hosts in
 *    src/proxy.ts, added in the same commit.
 *
 * It is skipped on /admin: the publisher's own screens are not places to show
 * ads, and AdSense policy discourages ads on pages without publisher content.
 * The pathname arrives as a header set by the proxy (the layout cannot see the
 * URL otherwise).
 */
// (The client id, the two rail slot ids and the preview flag all live in
// src/lib/adsense.ts — one place, read by both layouts.)

export const metadata: Metadata = {
  // TASK 7: metadataBase lets Next resolve every relative og/canonical URL on
  // every page — without it, alternates.canonical paths cannot be absolutized.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com'),
  title: "Alaya Insider — Better Products. Better Choices.",
  description: "Curated products, honest comparisons, and practical recommendations to help you buy with confidence.",
  openGraph: {
    title: "Alaya Insider",
    description: "Curated products, honest comparisons, and practical recommendations.",
    type: "website",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get('x-nonce') || undefined;
  // Set by the proxy for every HTML page request; absent only when the page
  // was rendered outside that path (e.g. a build-time render), where showing
  // the tag is the safe default.
  const pathname = (await headers()).get('x-pathname') || '';
  const GA_ID = pathname.startsWith('/admin') ? '' : analyticsId();
  const showAds = Boolean(ADSENSE_CLIENT) && !pathname.startsWith('/admin');
  // Amazon OneLink — rewrites Amazon product anchors for visitors in the 9
  // secondary markets to their local store (with the -20 tag). Read per
  // request (not module scope) so an admin save applies immediately.
  const ONELINK_SRCS = getOneLinkSrcs();
  const siteIdentity = getSiteIdentity();
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" />
        {/* Google AdSense — the publisher snippet, in <head> on every page.
            `async` because it must never hold up the first paint; `nonce` so
            the site's CSP accepts it; `crossOrigin` as Google specifies, so a
            CORS error cannot silence the tag. */}
        {showAds && (
          <script
            async
            nonce={nonce}
            crossOrigin="anonymous"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          />
        )}
        {/* Impact.com site verification — uses non-standard `value` attribute
            (not `content`), so it must stay as raw HTML here, not via the
            Next.js metadata API. The spread-as-any bypasses React's type
            check for `value`, which is not a standard <meta> attribute. */}
        <meta {...({ name: "impact-site-verification", value: "9caad47c-ed44-46c6-b89e-90669417d4a2" } as any)} />
        {/* Mitgo ad-space ownership check (owner pasted the tag, 2026-12-02).
            Standard name/content, so it is ordinary HTML — but it sits here
            rather than in the `metadata` export so the two verification tags
            are in one place and a reader can see both claims at once.
            The root layout is the whole site, which is a superset of the home
            page the instructions name: any page they check will carry it. */}
        <meta name="mitgo-verification" content="93594d24-5cbe-457a-99d4-e8c2201dc927" />
        {/* Cuelinks website ownership verification. */}
        <meta name="cuelinks-verification" content="VERIFY-CL-AUJXDV7J" />
        {/* JSON-LD structured data — one graph, built from this site's own
            settings (src/lib/structured-data.ts).
            2026-11-24: the three `sameAs` profiles that used to be hardcoded
            here (instagram/pinterest/twitter) were not backed by any setting
            and no such account is declared in Admin → Settings, so they were a
            claim about the business that the business does not make. They now
            come from site_settings and disappear while those are empty.
            `safeJsonLd` escapes `<`, `>` and `&` so no description can break
            out of the script element. */}
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLd(
              jsonLdGraph([organizationNode(siteIdentity), webSiteNode(siteIdentity)]),
            ),
          }}
        />
      </head>
      <body className="antialiased">
        {children}
        {/* Google Analytics — only with a validated settings or hosting ID, and
            2026-11-22: only AFTER the visitor agrees. Before this, the gtag
            script was emitted to every visitor with no consent step at all.
            With no analytics ID configured this renders nothing, so the
            storefront markup is unchanged. */}
        {GA_ID && <ConsentAnalytics gaId={GA_ID} nonce={nonce} />}
        {/* Amazon OneLink — validated external script(s) injected once */}
        {ONELINK_SRCS.map(src => (
          <Script key={src} src={src} nonce={nonce} strategy="afterInteractive" />
        ))}
        {/* WebMCP (2026-11-26): registers read-only catalogue tools with
            navigator.modelContext so an in-browser agent can search the
            catalogue. Renders nothing; a browser without WebMCP never runs it. */}
        <AgentTools />
      </body>
    </html>
  );
}
