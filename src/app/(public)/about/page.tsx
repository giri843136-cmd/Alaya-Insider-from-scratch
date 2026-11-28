import Link from 'next/link';
import { getCspNonce } from '@/lib/csp-nonce';
import Breadcrumbs from '@/components/public/Breadcrumbs';

import { canonicalMeta, ogMeta } from '@/lib/seo';
import { breadcrumbNode, getSiteIdentity, jsonLdGraph, safeJsonLd, webPageNode } from '@/lib/structured-data';

export const metadata = { title: 'About — Alaya Insider', ...canonicalMeta('/about'), ...ogMeta({ path: '/about', title: 'About — Alaya Insider', description: 'An overview of Alaya Insider's product-discovery approach, editorial standards and affiliate disclosures.', allowSiteDefault: true }) };

export default async function AboutPage() {
  const nonce = await getCspNonce();
  return (
    <div className="container-page py-6 sm:py-10">
      {/* 2026-11-24: AboutPage entity + trail, so an assistant reading this page
          can tell what it is without inferring it from prose. */}
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            jsonLdGraph([
              webPageNode(getSiteIdentity(), {
                path: '/about',
                name: 'About Alaya Insider',
                description: 'An overview of Alaya Insider's product-discovery approach, editorial standards and affiliate disclosures.',
                type: 'AboutPage',
                breadcrumbs: [{ label: 'About' }],
              }),
              breadcrumbNode('/about', [{ label: 'Home', href: '/' }, { label: 'About' }]),
            ]),
          ),
        }}
      />
      <Breadcrumbs items={[{ label: 'About' }]} />

      <header className="mb-8 max-w-2xl border-b border-line pb-6">
        <h1 className="shop-h1">About Alaya Insider</h1>
      </header>

      <div className="article-content max-w-[78ch]">
        <h2>What We Do</h2>
        <p>Alaya Insider is an independent product-discovery and editorial platform covering home, fashion, beauty, electronics, and more. We organize product information, explain useful differences, and help readers decide what may suit their needs.</p>

        <h2>How We Select Products</h2>
        <p>Our recommendations are based on information available to readers: product specifications, manufacturer and retailer descriptions, stated features, and publicly available customer feedback where relevant. We consider intended use, practical fit, materials, design, and value using the information we can verify.</p>
        <p>We do not claim to physically test every product. When a page makes a first-hand testing claim, it should identify the reviewer and explain the test period and method. A product listing or image alone is not presented as proof of hands-on experience.</p>

        <h2>Our Editorial Philosophy</h2>
        <p>We aim to separate product facts from editorial opinion. We explain the reasons behind a recommendation, note limitations where information is available, and avoid presenting unverified claims as personal experience.</p>
        <p>Product pages may include a &ldquo;Why We Recommend It&rdquo; section, plus relevant benefits, pros, cons, and buying advice. These sections should reflect the information and evidence available for that product.</p>

        <h2>How We Make Money</h2>
        <p>Alaya Insider is reader-supported. When you purchase products through our affiliate links, we may earn a commission at no additional cost to you. This helps us maintain the platform and continue providing recommendations.</p>
        <p>Affiliate relationships do not determine what information is included or how products are described. Commercial links are disclosed, and editorial descriptions should be based on product information rather than commission rates.</p>
        <p>Read our full <Link href="/affiliate-disclosure">Affiliate Disclosure</Link> for more details.</p>

        <h2>Our Commitment</h2>
        <p>We are committed to transparency, accuracy, and usefulness. If a product is no longer available or our recommendation changes, we update our content accordingly.</p>
        <p>We do not invent customer reviews, claim experience we have not had, inflate ratings, or create false urgency. We aim to make the basis of each recommendation clear so readers can judge the information for themselves.</p>
      </div>
    </div>
  );
}
