import { notFound } from 'next/navigation';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import type { Metadata } from 'next';
import { sanitizeEditorialHtml } from '@/lib/sanitize-editorial-html';

export const revalidate = 3600; // Legal pages rarely change — cache 1 hour

const LEGAL_SLUGS = ['affiliate-disclosure', 'privacy-policy', 'terms', 'cookie-policy'];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!LEGAL_SLUGS.includes(slug)) return { title: 'Page Not Found' };
  ensureDbReady();
  const page = getDb().prepare('SELECT * FROM pages WHERE slug = ?').get(slug) as any;
  if (!page) return { title: 'Page Not Found' };
  return {
    title: page.seo_title || `${page.title} — Alaya Insider`,
    description: page.seo_description || undefined,
    ...canonicalMeta(`/${slug}`),
    ...ogMeta({
      path: `/${slug}`,
      title: page.seo_title || `${page.title} — Alaya Insider`,
      description: page.seo_description,
    }),
  };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!LEGAL_SLUGS.includes(slug)) notFound();

  ensureDbReady();
  const page = getDb().prepare('SELECT * FROM pages WHERE slug = ?').get(slug) as any;
  if (!page) notFound();

  // Ensure Amazon disclosure is present on affiliate-disclosure page
  const amazonDisclosure = '<p><strong>As an Amazon Associate I earn from qualifying purchases.</strong></p>';
  const contentHtml = slug === 'affiliate-disclosure' && !page.content.includes('Amazon Associate')
    ? amazonDisclosure + page.content
    : page.content;

  return (
    <div className="container-page py-6 sm:py-10">
      <Breadcrumbs items={[{ label: page.title }]} />
      <header className="mb-8 max-w-2xl border-b border-line pb-6">
        <h1 className="shop-h1">{page.title}</h1>
      </header>
      {(slug === 'privacy-policy' || slug === 'cookie-policy') && <section className="mb-8 max-w-[78ch] rounded-xl border border-line bg-paper p-5 text-sm leading-relaxed text-ink">
        <h2 className="font-semibold">Shopping tools</h2>
        <p className="mt-2">This notice applies to the shopping features and takes precedence over any statement below that visitors never use cookies or local storage. Saved items, comparison choices, quantities and recently viewed products are kept in your browser. Recent product identifiers are sent to this site to request category-based suggestions.</p>
      </section>}
      {slug === 'privacy-policy' && <section className="mb-8 max-w-[78ch] rounded-xl border border-line bg-paper p-5 text-sm leading-relaxed text-ink">
        <h2 className="font-semibold">Insider Letter</h2>
        <p className="mt-2">If you request the Insider Letter, we use your email address to send a confirmation, a welcome letter and up to one weekly edit after you confirm. When email delivery is enabled, Brevo processes the address and delivery information for these messages. You can unsubscribe using any welcome or weekly email. We do not enroll you in the newsletter without your confirmation.</p>
      </section>}
      <div className="article-content max-w-[78ch]" dangerouslySetInnerHTML={{ __html: sanitizeEditorialHtml(contentHtml) }} />
      <p className="mt-8 text-xs text-ink-muted/70">Last updated: {new Date(page.updated_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
    </div>
  );
}
