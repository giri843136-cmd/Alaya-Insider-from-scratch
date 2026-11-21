import type { Metadata } from "next";
import Script from "next/script";
import localFont from "next/font/local";
import "./globals.css";
import { getOneLinkSrcs } from '@/lib/onelink-server';
import ConsentAnalytics from '@/components/analytics/ConsentAnalytics';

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Amazon OneLink — rewrites Amazon product anchors for visitors in the 9
  // secondary markets to their local store (with the -20 tag). Read per
  // request (not module scope) so an admin save applies immediately.
  const ONELINK_SRCS = getOneLinkSrcs();
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" />
        {/* Impact.com site verification — uses non-standard `value` attribute
            (not `content`), so it must stay as raw HTML here, not via the
            Next.js metadata API. The spread-as-any bypasses React's type
            check for `value`, which is not a standard <meta> attribute. */}
        <meta {...({ name: "impact-site-verification", value: "7f33d4ad-c682-48a9-b926-1dfe404412ce" } as any)} />
      </head>
      <body className="antialiased">
        {children}
        {/* Google Analytics — only when NEXT_PUBLIC_ANALYTICS_ID is set, and
            2026-11-22: only AFTER the visitor agrees. Before this, the gtag
            script was emitted to every visitor with no consent step at all.
            With no analytics ID configured this renders nothing, so the
            storefront markup is unchanged. */}
        {GA_ID && <ConsentAnalytics gaId={GA_ID} />}
        {/* Amazon OneLink — validated external script(s) injected once */}
        {ONELINK_SRCS.map(src => (
          <Script key={src} src={src} strategy="afterInteractive" />
        ))}
      </body>
    </html>
  );
}
