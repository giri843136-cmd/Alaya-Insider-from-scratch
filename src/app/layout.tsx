import type { Metadata } from "next";
import Script from "next/script";
import localFont from "next/font/local";
import "./globals.css";
import { getOneLinkSrcs } from '@/lib/onelink-server';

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
      </head>
      <body className="antialiased">
        {children}
        {/* Google Analytics — only loads when NEXT_PUBLIC_ANALYTICS_ID is set */}
        {GA_ID && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}',{send_page_view:true});`}
            </Script>
          </>
        )}
        {/* Amazon OneLink — validated external script(s) injected once */}
        {ONELINK_SRCS.map(src => (
          <Script key={src} src={src} strategy="afterInteractive" />
        ))}
      </body>
    </html>
  );
}
