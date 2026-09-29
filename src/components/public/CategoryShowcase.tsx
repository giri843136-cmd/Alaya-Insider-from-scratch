import Link from 'next/link';
import styles from './CategoryShowcase.module.css';

interface Subcategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  /** UNIT AI: the child's own predicate result — display truth per child. */
  childPopulated?: boolean;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  children: Subcategory[];
  /** UNIT AD2: set by the homepage for EMPTY mains — renders the minimal "Coming soon" tile. */
  isEmpty?: boolean;
}

interface Props {
  categories: Category[];
  sectionTitle?: string;
  sectionSubtitle?: string;
}

/* 
 * Layout variants for visual variety.
 * Each main category gets a different composition
 * to prevent the page from looking repetitive.
 */
const LAYOUTS = [
  'hero-left',      // Fashion: large image left, subs right
  'hero-right',     // Home: subs left, large image right
  'hero-top',       // Beauty: hero image spanning top, subs below
  'hero-left',      // Electronics: large image left, subs right (reversed palette)
  'hero-wide',      // Travel: wide hero image, horizontal sub row
  'hero-right',     // Lifestyle: subs left, hero right
] as const;

function SubcategoryTile({ sub, parentSlug }: { sub: Subcategory; parentSlug: string }) {
  return (
    <Link
      href={`/category/${parentSlug}/${sub.slug}`}
      className={styles.subTile}
      data-child-state="populated"
    >
      <div className={styles.subTileImage}>
        {sub.image ? (
          <img src={sub.image} alt={sub.name} loading="lazy" />
        ) : (
          <div className={styles.subTilePlaceholder}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="M21 15l-5-5L5 21" />
            </svg>
          </div>
        )}
      </div>
      <div className={styles.subTileLabel}>
        <span className={styles.subTileName}>{sub.name}</span>
        <svg className={styles.subTileArrow} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </div>
    </Link>
  );
}

function CategoryHeroImage({ category }: { category: Category }) {
  return (
    <Link href={`/category/${category.slug}`} className={styles.heroImage}>
      {category.image ? (
        <img src={category.image} alt={category.name} loading="lazy" />
      ) : (
        <div className={styles.heroImagePlaceholder}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.8} strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="M21 15l-5-5L5 21" />
          </svg>
          <span>{category.name}</span>
        </div>
      )}
    </Link>
  );
}

/**
 * UNIT AI — the EMPTY CHILD CELL, one level down: the quiet label-only cell —
 * child name + the literal "Coming soon" (the arc's ONLY sanctioned copy,
 * reused verbatim) + one link. No images, no counts, no decoration — art
 * arrives on children exactly when products do (a populated child renders
 * the full SubcategoryTile above). data-child-state marks each cell so the
 * DOM/tests can inspect children without confusing them with the main
 * tile's own data-state.
 */
function EmptyChildCell({ sub, parentSlug }: { sub: Subcategory; parentSlug: string }) {
  return (
    <Link
      href={`/category/${parentSlug}/${sub.slug}`}
      className={styles.childCell}
      data-child-state="empty"
    >
      <span className={styles.childCellName}>{sub.name}</span>
      <span className={styles.childCellLabel}>Coming soon</span>
    </Link>
  );
}

function CategoryBlock({ category, layoutIndex }: { category: Category; layoutIndex: number }) {
  const layout = LAYOUTS[layoutIndex % LAYOUTS.length];
  // UNIT AI: NO cap, NO scroll row — every direct child renders (AI2:
  // nothing may hide children the owner asked to see). Populated children
  // first, then empties, each group in the tree's natural order.
  const subs = [
    ...category.children.filter((s) => s.childPopulated),
    ...category.children.filter((s) => !s.childPopulated),
  ];

  return (
    <section className={styles.categoryBlock} data-state="populated">
      {/* Header */}
      <div className={styles.categoryHeader}>
        <div>
          <h3 className={styles.categoryName}>{category.name}</h3>
          {category.description && (
            <p className={styles.categoryDesc}>{category.description}</p>
          )}
        </div>
        <Link href={`/category/${category.slug}`} className={styles.categoryExplore}>
          Explore {category.name}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </Link>
      </div>

      {/* Hero — the main's own image treatment (unchanged) */}
      <div className={`${styles.categoryContent} ${styles[`layout_${layout.replace('-', '_')}`] || ''}`}>
        {(layout === 'hero-left' || layout === 'hero-right') && (
          <div className={styles.heroColumn}>
            <CategoryHeroImage category={category} />
          </div>
        )}
        {(layout === 'hero-top' || layout === 'hero-wide') && (
          <div className={styles.heroWide}>
            <CategoryHeroImage category={category} />
          </div>
        )}
      </div>

      {/* UNIT AI — ALL direct children, one wrapping grid beneath the hero.
          Populated children first (full interactive tile), then empties
          (the quiet label-only cell); nothing hidden, nothing scrolled
          out, nothing truncated. */}
      {subs.length > 0 && (
        <div className={styles.childGrid} data-testid="child-grid">
          {subs.map(sub => (
            sub.childPopulated
              ? <SubcategoryTile key={sub.id} sub={sub} parentSlug={category.slug} />
              : <EmptyChildCell key={sub.id} sub={sub} parentSlug={category.slug} />
          ))}
        </div>
      )}
    </section>
  );
}

/*
 * UNIT AD2 (owner ruling, 2026-09-28): the EMPTY tile. The category name,
 * the literal "Coming soon" label, and ONE link to the category page —
 * nothing else. No image, no product count, no decorative copy: nothing may
 * imply inventory that does not exist; the label is a fact, not a claim.
 * Populated tiles keep their current treatment (CategoryBlock, unchanged).
 */
function EmptyBlock({ category }: { category: { id: string; name: string; slug: string } }) {
  return (
    <section className={styles.emptyBlock} data-state="empty">
      <div className={styles.emptyHeader}>
        <h3 className={styles.emptyName}>{category.name}</h3>
        <span className={styles.emptyLabel}>Coming soon</span>
      </div>
      <Link href={`/category/${category.slug}`} className={styles.emptyExplore}>
        Explore {category.name}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </Link>
    </section>
  );
}

export default function CategoryShowcase({ categories, sectionTitle, sectionSubtitle }: Props) {
  if (!categories || categories.length === 0) return null;

  return (
    <div className={styles.showcase}>
      {(sectionTitle || sectionSubtitle) && (
        <div className={styles.sectionHeader}>
          {sectionTitle && <h2 className={styles.sectionTitle}>{sectionTitle}</h2>}
          {sectionSubtitle && <p className={styles.sectionSubtitle}>{sectionSubtitle}</p>}
        </div>
      )}
      <div className={styles.categoryList}>
        {categories.map((cat, i) =>
          cat.isEmpty ? (
            <EmptyBlock key={cat.id} category={cat} />
          ) : (
            <CategoryBlock key={cat.id} category={cat} layoutIndex={i} />
          ),
        )}
      </div>
    </div>
  );
}
