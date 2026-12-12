import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';

export const revalidate = 300; // Cache categories listing 5 minutes
import { canonicalMeta, ogMeta } from '@/lib/seo';
import Image from 'next/image';

// OWNER, 2026-12-01 — "the same in everywhere": this page lists LEVEL 1, which
// the panel, the editor and the import sheet all call a Department. The URL
// stays /categories (it is linked, indexed and in the sitemap); the words do not.
export const metadata = { title: 'Departments — Alaya Insider', ...canonicalMeta('/categories'), ...ogMeta({ path: '/categories', title: 'Departments — Alaya Insider', description: 'Browse the Alaya Insider departments.', allowSiteDefault: true }) };

/**
 * UNIT ACP-INDEX (owner ruling 2026-11-19): /categories is a DEPARTMENT
 * INDEX, not the tree. It shows only the 15 level-1 departments — each as the
 * department banner the owner uploaded, with its name — and links straight to
 * /category/<slug>. Children, counts and descriptions belong to the
 * department page, which is where the category and subcategory tiers render.
 */
export default function CategoriesPage() {
  ensureDbReady();
  const db = getDb();
  const departments = db.prepare(`
    SELECT c.slug, c.name, c.image, c.banner_image
    FROM categories c WHERE c.parent_id IS NULL AND c.slug != ? ORDER BY c.sort_order, c.name
  `).all(PARKED_ANCHOR) as { slug: string; name: string; image: string | null; banner_image: string | null }[];

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Departments' }]} />
      <header className="mb-10 max-w-2xl border-b border-line pb-8">
        <span className="section-eyebrow">Shop by department</span>
        <h1 className="shop-h1">Departments</h1>
        <p className="section-subtitle">Every department, in one place — each opens onto its own curated edit.</p>
      </header>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {departments.map((dept, deptIndex) => {
          // The department tile is a 3:1 frame — the banner's own geometry, so
          // the whole picture shows with no crop. A department's card file (4:3)
          // outranks it when one exists; the banner is used only where the
          // department has no card art at all, which is every department today.
          const tileArt = dept.image || dept.banner_image;
          return (
          <Link
            key={dept.slug}
            href={`/category/${dept.slug}`}
            className="group block overflow-hidden rounded-[18px] border border-line bg-white transition-all duration-500 ease-out-expo hover:-translate-y-1 hover:border-line-strong hover:shadow-lift"
            data-department={dept.slug}
            data-reveal
            style={{ '--reveal-delay': `${Math.min(deptIndex, 5) * 55}ms` } as CSSProperties}
          >
            <div className="media-zoom aspect-[3/1] bg-ivory">
              {tileArt ? (
                <Image
                  src={tileArt}
                  alt={dept.name}
                  width={1200}
                  height={400}
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="h-full w-full object-cover object-[50%_30%]"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-line-strong">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 p-5">
              <h2 className="font-display text-lg leading-snug text-accent transition-colors group-hover:text-plum">{dept.name}</h2>
              <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line text-ink-muted transition-all group-hover:border-accent group-hover:bg-accent group-hover:text-white">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
              </span>
            </div>
          </Link>
          );
        })}
      </div>
    </div>
  );
}
