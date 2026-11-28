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

// Both faces are vendored in src/app/fonts (SIL OFL, licence next to the file)
// and emitted from /_next/static/media at build time. No Google origin, no
// render-blocking stylesheet, and the build needs no network — which the old
// <link href="fonts.googleapis.com"> and next/font/google both did.
const sans = localFont({
  src: [{ path: "./fonts/Inter-latin-variable.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-sans",
  display: "swap",
  preload: true,
});
const display = localFont({
  src: [{ path: "./fonts/Fraunces-latin-variable.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-display",
  display: "swap",
  preload: true,
});

const GA_ID = process.env.NEXT_PUBLIC_ANALYTICS_ID;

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
  // Amazon OneLink — rewrites Amazon product anchors for visitors in the 9
  // secondary markets to their local store (with the -20 tag). Read per
  // request (not module scope) so an admin save applies immediately.
  const ONELINK_SRCS = getOneLinkSrcs();
  const siteIdentity = getSiteIdentity();
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" />
        {/* Impact.com site verification — uses non-standard `value` attribute
            (not `content`), so it must stay as raw HTML here, not via the
            Next.js metadata API. The spread-as-any bypasses React's type
            check for `value`, which is not a standard <meta> attribute. */}
        <meta {...({ name: "impact-site-verification", value: "31825b63-f89d-4965-bce6-6cf30eb82fcd" } as any)} />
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
        {/* Google Analytics — only when NEXT_PUBLIC_ANALYTICS_ID is set, and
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
