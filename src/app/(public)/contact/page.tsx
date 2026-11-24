import Breadcrumbs from '@/components/public/Breadcrumbs';
import ContactForm from '@/components/public/ContactForm';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { breadcrumbNode, getSiteIdentity, jsonLdGraph, safeJsonLd, webPageNode } from '@/lib/structured-data';

export const metadata = {
  title: 'Contact — Alaya Insider',
  ...canonicalMeta('/contact'),
  ...ogMeta({ path: '/contact', title: 'Contact — Alaya Insider', description: 'Have a question or suggestion? We would love to hear from you.', allowSiteDefault: true }),
};

export default function ContactPage() {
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
      <ContactForm />
    </div>
  );
}
