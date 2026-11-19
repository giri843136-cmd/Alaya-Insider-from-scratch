import Link from 'next/link';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';

export const revalidate = 300; // Cache categories listing 5 minutes
import { canonicalMeta, ogMeta } from '@/lib/seo';

export const metadata = { title: 'Categories — Alaya Insider', ...canonicalMeta('/categories'), ...ogMeta({ path: '/categories', title: 'Categories — Alaya Insider', description: 'Browse the Alaya Insider departments.', allowSiteDefault: true }) };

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
    SELECT c.slug, c.name, c.image
    FROM categories c WHERE c.parent_id IS NULL AND c.slug != ? ORDER BY c.sort_order, c.name
  `).all(PARKED_ANCHOR) as { slug: string; name: string; image: string | null }[];

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
      <Breadcrumbs items={[{ label: 'Categories' }]} />
      <h1 className="text-2xl sm:text-3xl font-semibold text-accent mb-8">Categories</h1>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((dept) => (
          <Link
            key={dept.slug}
            href={`/category/${dept.slug}`}
            className="group block rounded-lg overflow-hidden border border-gray-100 hover:border-gray-200 hover:shadow-sm transition-all"
            data-department={dept.slug}
          >
            <div className="aspect-[3/1] bg-ivory overflow-hidden">
              {dept.image ? (
                <img
                  src={dept.image}
                  alt={dept.name}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  loading="lazy"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-200">
                  <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
              )}
            </div>
            <div className="p-3">
              <h2 className="text-sm font-medium text-gray-800 group-hover:text-accent transition-colors">{dept.name}</h2>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
