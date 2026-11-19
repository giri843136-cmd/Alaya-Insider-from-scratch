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
  /** UNIT AD2: set by the homepage for EMPTY mains — renders the minimal, label-free empty tile. */
  isEmpty?: boolean;
}

interface Props {
  categories: Category[];
  sectionTitle?: string;
  sectionSubtitle?: string;
}

/*
 * THE HOMEPAGE CARD GRID.
 *
 * 2026-11-19 VISUAL PASS (composition only — no law changed):
 * The grid had become fifteen identical white boxes: hairline border, 20px
 * radius, hover lift, a 2x2 lattice of bordered mini-cards inside each box.
 * Fifteen boxes of boxes reads as a spreadsheet, not as merchandising. This
 * pass removes the chrome and lets the art carry the tile:
 *   - the department banner is the tile (radius, no border), and the
 *     department's own name sits ON the art over a soft ink scrim;
 *   - the child tiles lose their borders and become art + name, 2 across;
 *   - the footer is a hairline + the "+N more" / Explore row, no tint wash.
 *
 * EVERY OWNER RULING SURVIVES VERBATIM:
 * (a) art on ALL tiles — mains and subs alike (AE Ruling 2's visual part
 *     superseded in place and by name). Both still render the row's image.
 * (b) the card shape is UNIFORM across all mains — one MainCard class for
 *     both states, no per-main layout variant.
 * (c) nav/footer untouched; the predicate stays THE sole admission authority.
 *
 * CARD ANATOMY, top to bottom (unchanged order, new skin):
 *   1. banner art — 3:1, cover, the main's name overlaid bottom-left
 *   2. a 2x2 MINI-GRID of up to 4 children (populated first): art + name;
 *      an EMPTY child keeps the same tile with the muted name and
 *      data-child-state="empty". >4 children: 4 tiles + ONE "+N more" chip.
 *   3. the Explore row under a hairline.
 *
 * OWNER RULING 2026-11-19: the "Coming soon" badge is retired — emptiness is
 * carried by data-state / data-child-state and a quieter name, never by a
 * sentence on the card.
 */

/** The overflow chip's exact copy — the arc's sanctioned "+N more" (AL). */
const MORE_LABEL = (n: number) => `+${n} more`;

/** AL: the uniform card grid shows AT MOST 4 child mini tiles. */
const MAX_TILES = 4;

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
    </Link>
  );
}

function MainCard({ category }: { category: Category }) {
  // Populated children first (the ordering law, unchanged), then empties,
  // each group in the tree's natural order. Level-3 pages never surface:
  // children arrive as DIRECT children only (the homepage page attaches them).
  const ordered = [
    ...category.children.filter((s) => s.childPopulated),
    ...category.children.filter((s) => !s.childPopulated),
  ];
  // AL: up to 4 tiles, populated-first; the rest collapse into ONE chip.
  // AI3(f) survives the restyle: an EMPTY main lists NO children — mini tiles
  // under an empty main would imply a depth the main has not earned.
  const visible = category.isEmpty ? [] : ordered.slice(0, MAX_TILES);
  const overflow = category.isEmpty ? 0 : Math.max(0, ordered.length - visible.length);
  const hasArt = Boolean(category.image);

  return (
    <section
      className={styles.mainCard}
      data-state={category.isEmpty ? 'empty' : 'populated'}
      data-art={hasArt ? 'art' : 'type'}
    >
      <div className={styles.heroWrap}>
        <Link href={`/category/${category.slug}`} className={styles.cardHero} aria-label={category.name}>
          {hasArt ? (
            <img src={category.image} alt={category.name} width={800} height={266} loading="lazy" decoding="async" />
          ) : (
            <span className={styles.cardHeroFallback} aria-hidden="true" />
          )}
          {hasArt && <span className={styles.heroScrim} aria-hidden="true" />}
        </Link>
        <h3 className={styles.cardName}>{category.name}</h3>
      </div>

      {visible.length > 0 && (
        <div className={styles.miniGrid} data-testid="child-grid">
          {visible.map((sub) => (
            <MiniTile key={sub.id} sub={sub} parentSlug={category.slug} />
          ))}
        </div>
      )}

      <div className={styles.cardFooter}>
        {overflow > 0 && (
          <Link href={`/category/${category.slug}`} className={styles.moreChip}>
            {MORE_LABEL(overflow)}
          </Link>
        )}
        <Link href={`/category/${category.slug}`} className={styles.cardExplore}>
          Explore
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
        {categories.map((cat) => (
          <MainCard key={cat.id} category={cat} />
        ))}
      </div>
    </div>
  );
}
