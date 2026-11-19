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
 * UNIT AL — THE HOMEPAGE CARD GRID (the owner's "UNIT AJ" order, 2026-09-29).
 * Recorded as AL: the ledger's AJ name is already taken by the main-image
 * batch of the same date (the AG closing-line-C rule — search for the unit
 * under the name it shipped).
 *
 * OWNER RULINGS THIS COMPONENT IMPLEMENTS:
 * (a) art on ALL tiles — mains and subs alike — SUPERSEDING AE Ruling 2's
 *     visual part IN PLACE AND BY NAME: the "Coming soon" badge survives on
 *     every empty tile; honesty carries the label, art carries the aspiration.
 *     The badge is the arc's ONLY sanctioned copy and is reused verbatim.
 * (b) the card shape is UNIFORM across all 19 mains (canon 19 per UNIT AP-1,
 *     2026-10-03) — no per-main exceptions ever. The AD-era per-main
 *     layout-variant table is RETIRED.
 * (c) nav/footer untouched (they read the ONE predicate elsewhere; nothing
 *     here touches them).
 *
 * UNIFORM CARD ANATOMY, top to bottom (both states, same class):
 *   1. hero image — 16:10 crop, object-fit cover, the main's art
 *   2. the main's name
 *   3. a 2x2 MINI-GRID of up to 4 children (populated first) — mini tiles:
 *      the child's art + child name; an EMPTY child = the same mini tile +
 *      the "Coming soon" badge (verbatim). >4 children: the first 4 + ONE
 *      "+N more" chip linking the category page (H&K = 4 + "+11 more").
 *      Level-3 pages never surface; the populated-first ordering law holds.
 *   4. a bottom row with the Explore link
 *
 * An EMPTY main renders hero + name + the Coming soon badge + the Explore
 * row — the SAME card, no mini-grid (children under an empty main would
 * imply a depth the main has not earned; AI3(f) survives).
 *
 * The predicate (src/lib/category-promotion.ts) stays THE sole admission
 * authority: this unit restyles what display looks like, it never touches
 * what admission means. No emoji, no gradients, no invented copy anywhere.
 */

/** The overflow chip's exact copy — the arc's sanctioned "+N more" (AL). */
const MORE_LABEL = (n: number) => `+${n} more`;

/** AL: the uniform card grid shows AT MOST 4 child mini tiles. */
const MAX_TILES = 4;

/** A quiet wash behind each card's footer: the grid reads as an edited
 *  composition instead of fifteen identical boxes. Tints only — no gradients,
 *  no colour coding that implies meaning the tree does not have. */
const TINTS = [
  'rgba(122, 139, 111, 0.10)', // sage
  'rgba(107, 91, 115, 0.10)',  // plum
  'rgba(139, 126, 116, 0.10)', // warm
  'rgba(45, 43, 61, 0.06)',    // accent
];

function MiniTile({ sub, parentSlug }: { sub: Subcategory; parentSlug: string }) {
  return (
    <Link
      href={`/category/${parentSlug}/${sub.slug}`}
      className={styles.miniTile}
      data-child-state={sub.childPopulated ? 'populated' : 'empty'}
    >
      <span className={styles.miniTileImage}>
        {sub.image ? (
          <img src={sub.image} alt={sub.name} width={240} height={240} loading="lazy" decoding="async" />
        ) : (
          <span className={styles.miniTileFallback} aria-hidden="true" />
        )}
      </span>
      <span className={styles.miniTileName}>{sub.name}</span>
      {!sub.childPopulated && <span className={styles.miniTileBadge}>Coming soon</span>}
    </Link>
  );
}

function MainCard({ category, index }: { category: Category; index: number }) {
  // Populated children first (the ordering law, unchanged), then empties,
  // each group in the tree's natural order. Level-3 pages never surface:
  // children arrive as DIRECT children only (the homepage page attaches them).
  const ordered = [
    ...category.children.filter((s) => s.childPopulated),
    ...category.children.filter((s) => !s.childPopulated),
  ];
  // AL: up to 4 tiles, populated-first; the rest collapse into ONE chip.
  // AI3(f) survives the restyle: an EMPTY main lists NO children — mini tiles
  // under an empty main would imply a depth the main has not earned. The
  // badge (below) is the empty main's whole story.
  const visible = category.isEmpty ? [] : ordered.slice(0, MAX_TILES);
  const overflow = category.isEmpty ? 0 : Math.max(0, ordered.length - visible.length);

  return (
    <section
      className={styles.mainCard}
      data-state={category.isEmpty ? 'empty' : 'populated'}
    >
      <Link href={`/category/${category.slug}`} className={styles.cardHero} aria-label={category.name}>
        {category.image ? (
          <img src={category.image} alt={category.name} width={800} height={500} loading="lazy" decoding="async" />
        ) : (
          <span className={styles.cardHeroFallback} aria-hidden="true" />
        )}
      </Link>

      <h3 className={styles.cardName}>{category.name}</h3>

      {/* UNIT AL (ruling a): the badge survives on every EMPTY tile — for an
          empty MAIN it rides on the card body (the AD2 Coming-soon fact,
          restyled, never dropped): honesty carries the label. */}
      {category.isEmpty && <span className={styles.miniTileBadge}>Coming soon</span>}

      {visible.length > 0 && (
        <div className={styles.miniGrid} data-testid="child-grid">
          {visible.map((sub) => (
            <MiniTile key={sub.id} sub={sub} parentSlug={category.slug} />
          ))}
        </div>
      )}

      <div className={styles.cardFooter} style={{ backgroundColor: TINTS[index % TINTS.length] }}>
        {overflow > 0 && (
          <Link href={`/category/${category.slug}`} className={styles.moreChip}>
            {MORE_LABEL(overflow)}
          </Link>
        )}
        <Link href={`/category/${category.slug}`} className={styles.cardExplore}>
          Explore {category.name}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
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
      <div className={styles.cardGrid}>
        {categories.map((cat, i) => (
          <MainCard key={cat.id} category={cat} index={i} />
        ))}
      </div>
    </div>
  );
}
