import Link from 'next/link';
import styles from './CategoryShowcase.module.css';

interface Subcategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  /** 902-image package: the node's standard crop, when the package delivered it. */
  cardImage?: string;
  /** UNIT AI: the child's own predicate result — display truth per child. */
  childPopulated?: boolean;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  /**
   * 902-image package (owner, 2026-11-21): the department CARD — the standard
   * 4:3 image, authored with the caption space bottom-left for exactly this
   * tile. Attached by the homepage; falls back to `image`.
   */
  cardImage?: string;
  /** The department's wide banner (3:1) — the fallback when no card exists. */
  bannerImage?: string;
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
        {sub.image || sub.cardImage ? (
          <img src={sub.cardImage || sub.image} alt={sub.name} width={240} height={240} loading="lazy" decoding="async" />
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
  //
  // 2026-11-19 COMMERCE PASS (owner: "department, category, sub category …
  // same as amazon.com"). AI3(f) — "an empty main lists NO children" — is
  // superseded HERE, BY NAME: every card in the reference grid carries the
  // same 2x2 of its own categories, and a card with only a title reads as a
  // broken card. The tiles are the main's REAL direct children and link to
  // their real pages; emptiness is still carried the sanctioned way — the
  // muted name plus data-child-state="empty" on each tile, never a sentence.
  const visible = ordered.slice(0, MAX_TILES);
  const overflow = Math.max(0, ordered.length - visible.length);
  // The department card is the tile's art (2026-11-21: the package gives every
  // department a dedicated 4:3 card). A row the package has not reached keeps
  // its previous single image, and a row with neither keeps the type-only card.
  const art = category.cardImage || category.bannerImage || category.image || '';
  const hasArt = Boolean(art);

  return (
    <section
      className={styles.mainCard}
      data-state={category.isEmpty ? 'empty' : 'populated'}
      data-art={hasArt ? 'art' : 'type'}
    >
      {/* The department card: the standard 4:3 image the package renders for
          this department, bleeding to the card's edges. It carries the tile's
          whole visual weight; the name and the tiles stay exactly where the
          commerce pass put them. */}
      {hasArt && (
        <Link href={`/category/${category.slug}`} className={styles.cardArt} tabIndex={-1} aria-hidden="true">
          <img src={art} alt="" width={1200} height={900} loading="lazy" decoding="async" />
        </Link>
      )}

      {/* 2026-11-19 (owner: front page in the Amazon grammar): the title row
          replaces the banner. The department's own name is the card's heading,
          set in the commerce sans, with the chevron that opens it. */}
      <div className={styles.cardHead}>
        <h3 className={styles.cardName}>{category.name}</h3>
        <Link href={`/category/${category.slug}`} className={styles.cardChevron} aria-label={category.name}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </Link>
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
          <span>Explore</span>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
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
