import type { Metadata } from "next";
import Script from "next/script";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";
import { getOneLinkSrcs } from '@/lib/onelink-server';

// Self-hosted at build time: no Google DNS/TLS hop, no render-blocking
// stylesheet, and the generated faces are served from /_next/static/media.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
  adjustFontFallback: true,
});
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  adjustFontFallback: true,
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
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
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
