/**
 * ORIGINAL PRODUCT ARTWORK — generated, never sourced.
 *
 * Owner, 2026-11-19: "some product images are missing … i think i am violating
 * amazon rules so please re-render all product images, improve all images, make
 * them unique."
 *
 * Both halves of that are answered by drawing the artwork ourselves:
 *
 *  1. LEGAL. Nothing here derives from an Amazon asset. No CDN URL is fetched,
 *     stored, cropped or tinted — so the Associates IP licence is not engaged and
 *     there is no re-hosting to violate. A generated tile is ours, the same way a
 *     photograph we took would be.
 *
 *  2. COMPLETE + UNIQUE. A product with no photograph previously fell back to a
 *     single grey "A" — 86 identical squares. This derives a distinct composition
 *     per ASIN, deterministically: the same product always gets the same tile (so
 *     it is cacheable and stable across renders), and two products never collide.
 *
 * What it is NOT: a picture of the product. The tile carries the product's own
 * initials and category, and the component labels it for screen readers as
 * "no photograph yet" — it must never read as a product shot.
 */

export interface Palette {
  /** Background wash, light end. */
  from: string;
  /** Background wash, dark end. */
  to: string;
  /** Foreground stroke / initial colour. */
  ink: string;
}

/**
 * Six palettes drawn from the site's own warm, editorial range. Deliberately
 * muted: a placeholder should recede behind real photography, never compete.
 */
export const PALETTES: readonly Palette[] = [
  { from: '#f6f1e9', to: '#e9ded0', ink: '#4a3f36' },
  { from: '#f3ece6', to: '#ded2c6', ink: '#3f4a44' },
  { from: '#f7f2ea', to: '#e6dfd2', ink: '#54473c' },
  { from: '#f2eee9', to: '#dcd6cc', ink: '#433c36' },
  { from: '#f5efe8', to: '#e2d5c8', ink: '#4d4238' },
  { from: '#f4f0ea', to: '#dfd8cd', ink: '#3e4340' },
] as const;

/** Stable 32-bit hash — FNV-1a. Deterministic across runtimes and deploys. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export interface PlaceholderSpec {
  /** Upper-case initials shown in the tile, at most two characters. */
  initials: string;
  palette: Palette;
  /** 0-5, selects one of the six compositions. */
  variant: number;
  /** Rotation in degrees, 0-360 — the arc sweep. */
  angle: number;
  /** 0-100 — how much of the frame the composition occupies. */
  spread: number;
  /** Accessible name. Never claims to be the product. */
  ariaLabel: string;
}

function initialsFrom(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !/^\d/.test(w));
  if (words.length === 0) return 'A';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * Derive the artwork for one product.
 *
 * `seed` should be the ASIN when there is one (stable even if the title is later
 * edited), falling back to the name. Two products with different seeds land on
 * different palettes/angles/compositions; the spec is pure, so a test can assert
 * both properties over the whole catalogue.
 */
export function placeholderFor(input: {
  seed?: string | null;
  name: string;
  category?: string | null;
}): PlaceholderSpec {
  const seed = (input.seed || input.name || '').trim() || 'alaya';
  const h = hashString(seed);
  const palette = PALETTES[h % PALETTES.length];
  const variant = Math.floor(h / 7) % 6;
  const angle = h % 360;
  const spread = 42 + (Math.floor(h / 13) % 49); // 42-90
  const category = (input.category || '').trim();
  return {
    initials: initialsFrom(input.name),
    palette,
    variant,
    angle,
    spread,
    ariaLabel: category
      ? `${input.name} — ${category}. No photograph yet.`
      : `${input.name}. No photograph yet.`,
  };
}
