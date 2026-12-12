import Breadcrumbs from '@/components/public/Breadcrumbs';
import { getCspNonce } from '@/lib/csp-nonce';
import ContactForm from '@/components/public/ContactForm';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { breadcrumbNode, getSiteIdentity, jsonLdGraph, safeJsonLd, webPageNode } from '@/lib/structured-data';

export const metadata = {
  title: 'Contact — Alaya Insider',
  ...canonicalMeta('/contact'),
  ...ogMeta({ path: '/contact', title: 'Contact — Alaya Insider', description: 'Have a question or suggestion? We would love to hear from you.', allowSiteDefault: true }),
};

export default async function ContactPage() {
  const nonce = await getCspNonce();
  // The address is the one the site already keeps in its own settings row
  // (`contact_email`) — the same value the admin panel edits. If the owner
  // clears it, the entity simply carries no email; nothing is invented.
  const identity = getSiteIdentity();
  return (
    <div className="container-page py-6 sm:py-10">
      {/* 2026-11-24: ContactPage entity so a crawler or assistant can answer
          "how do I reach this business" from the markup, not from a form it
          cannot submit. */}
      <script
        nonce={nonce}
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLd(
            jsonLdGraph([
              webPageNode(identity, {
                path: '/contact',
                name: 'Contact — Alaya Insider',
                description: 'Have a question or suggestion? We would love to hear from you.',
                type: 'ContactPage',
                breadcrumbs: [{ label: 'Contact' }],
              }),
              breadcrumbNode('/contact', [{ label: 'Home', href: '/' }, { label: 'Contact' }]),
            ]),
          ),
        }}
      />
      <Breadcrumbs items={[{ label: 'Contact' }]} />
      <header className="mb-8 max-w-2xl border-b border-line pb-6">
        <h1 className="shop-h1">Contact Us</h1>
        <p className="section-subtitle">Have a question or suggestion? We would love to hear from you.</p>
      </header>
      {/* The same facts the Organization node publishes (2026-11-26). Visible
          contact details were the audit's point: an assistant that reads
          "telephone" in the markup should find the same number on the page. */}
      {(identity.email || identity.telephone || identity.address) && (
        <section aria-labelledby="business-details" className="mb-8 max-w-2xl border border-line bg-[#fafafa] p-4 sm:p-5">
          <h2 id="business-details" className="mb-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-[#565959]">
            Business details
          </h2>
          <ul className="space-y-1 text-[13.5px] text-[#0f1111]">
            {identity.email && (
              <li>
                Email:{' '}
                <a href={`mailto:${identity.email}`} className="underline underline-offset-2">
                  {identity.email}
                </a>
              </li>
            )}
            {identity.telephone && (
              <li>
                Telephone:{' '}
                <a href={`tel:${identity.telephone.replace(/[^+\d]/g, '')}`} className="underline underline-offset-2">
                  {identity.telephone}
                </a>
              </li>
            )}
            {identity.address && (
              <li>
                Address:{' '}
                {[
                  identity.address.streetAddress,
                  identity.address.addressLocality,
                  identity.address.addressRegion,
                  identity.address.postalCode,
                  identity.address.addressCountry,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </li>
            )}
          </ul>
        </section>
      )}
      <ContactForm />
    </div>
  );
}
