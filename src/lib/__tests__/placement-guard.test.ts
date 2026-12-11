/**
 * GUARD — a product must not sit in a department its own name contradicts.
 *
 * Owner (2026-12-11): "some products are placed in wrong department". The feed
 * does this in bulk: it files adult garments under "Girls' & Boys' Clothing" and
 * children's garments under Women's/Men's Wardrobe.
 *
 * The traps this pins, all of them documented in the importer's own
 * correct_age() after a first attempt got them wrong:
 *   - a "Junior Towel", "Baby Spoon" or "Kids Cushion Cover" mentions a child
 *     and is NOT a garment — it must never be moved into a clothing branch;
 *   - a unisex product ("Marshall Willen Portable Bluetooth Speaker") states no
 *     audience, so the guard has NO OPINION and must leave it alone;
 *   - nothing is invented: no matching branch means "report it, change nothing".
 */
import { judgePlacement, nameSignal, branchOfCategoryName } from '@/lib/placement-guard';
import type { TaxonomyNode } from '@/lib/admin-product-taxonomy';

// A small but real-shaped taxonomy: three departments, the branch names the
// catalogue actually uses.
const nodes: TaxonomyNode[] = [
  { id: 'd-fashion', name: 'Fashion & Apparel', parent_id: null, slug: 'fashion' },
  { id: 'c-women', name: "Women's Wardrobe", parent_id: 'd-fashion', slug: 'women-s-wardrobe' },
  { id: 'c-men', name: "Men's Wardrobe", parent_id: 'd-fashion', slug: 'men-s-wardrobe' },
  { id: 'c-kids', name: "Girls' & Boys' Clothing", parent_id: 'd-fashion', slug: 'girls-boys-clothing' },
  { id: 'c-foot', name: 'Footwear', parent_id: 'd-fashion', slug: 'footwear' },

  { id: 's-w-top', name: 'Tops, Shirts & Blouses', parent_id: 'c-women' },
  { id: 's-w-dress', name: 'Dresses & One-Pieces', parent_id: 'c-women' },
  { id: 's-w-bottom', name: 'Denim, Trousers & Skirts', parent_id: 'c-women' },
  { id: 's-m-top', name: 'Shirts & Button-Ups', parent_id: 'c-men' },
  { id: 's-m-bottom', name: 'Denim, Trousers & Shorts', parent_id: 'c-men' },
  { id: 's-k-girls', name: "Girls' Clothing", parent_id: 'c-kids' },
  { id: 's-k-boys', name: "Boys' Clothing", parent_id: 'c-kids' },
  { id: 's-k-basics', name: 'Kids’ Everyday Sets & Basics', parent_id: 'c-kids' },
  { id: 's-k-shoes', name: "Kids' Shoes", parent_id: 'c-foot' },

  { id: 'd-home', name: 'Home, Furniture & Kitchen', parent_id: null, slug: 'home-kitchen' },
  { id: 'c-bath', name: 'Bath Rituals', parent_id: 'd-home', slug: 'bath-rituals' },
  { id: 'c-kitchen', name: 'The Kitchen Table', parent_id: 'd-home', slug: 'the-kitchen-table' },
  { id: 'c-decor', name: 'Home & Décor', parent_id: 'd-home', slug: 'home-decor' },

  { id: 'd-elec', name: 'Electronics & Computing', parent_id: null, slug: 'electronics' },
  { id: 'c-audio', name: 'Audio & Listening', parent_id: 'd-elec', slug: 'audio-listening' },
];

describe('branchOfCategoryName', () => {
  it('recognises the three wardrobe branches the catalogue uses', () => {
    expect(branchOfCategoryName("Women's Wardrobe")).toBe('women');
    expect(branchOfCategoryName("Men's Wardrobe")).toBe('men');
    expect(branchOfCategoryName("Girls' & Boys' Clothing")).toBe('kids');
    expect(branchOfCategoryName("Girls' Clothing")).toBe('kids');
    expect(branchOfCategoryName("Boys' Clothing")).toBe('kids');
  });

  it('has no opinion about a branch that is not a wardrobe', () => {
    expect(branchOfCategoryName('Bath Rituals')).toBeNull();
    expect(branchOfCategoryName('Audio & Listening')).toBeNull();
    expect(branchOfCategoryName('Footwear')).toBeNull();
    expect(branchOfCategoryName('')).toBeNull();
  });
});

describe('nameSignal — the audience a name states, and nothing more', () => {
  it('reads a child from a child word', () => {
    expect(nameSignal("Libas Kids' Cotton Kurta").implied).toBe('kids');
    expect(nameSignal("Boys' Denim Jacket").implied).toBe('kids');
    expect(nameSignal('Baby Romper').implied).toBe('kids');
  });

  it('reads an adult gender when the name states one', () => {
    expect(nameSignal("Libas Women's Silk Kurta Set").implied).toBe('women');
    expect(nameSignal("Levis Men's Slim Fit Jeans").implied).toBe('men');
    expect(nameSignal('Ladies Cotton Kurti').implied).toBe('women');
  });

  it('a child word outranks a gender word, because "Boys" is a child', () => {
    expect(nameSignal("Boys' T-Shirt").implied).toBe('kids');
    expect(nameSignal("Girls' Frock").implied).toBe('kids');
  });

  it('states NO audience for a unisex product', () => {
    expect(nameSignal('Marshall Willen Portable Bluetooth Speaker - Black').implied).toBeNull();
    expect(nameSignal('Hidesign Aspen 02 Sb Navy Solid Leather Sling Bag').implied).toBeNull();
    expect(nameSignal('').implied).toBeNull();
  });

  it('refuses a child word in front of a non-garment noun (the feed’s own trap)', () => {
    for (const name of ['Junior Towel', 'Baby Spoon', 'Kids Cushion Cover', 'Kids Bedsheet Set']) {
      const signal = nameSignal(name);
      expect(signal.implied).toBeNull();
      expect(signal.blockedAsNonGarment).toBe(true);
    }
  });

  it('still accepts a child garment that happens to sit next to a blocked noun', () => {
    // "T-shirt" is not on the blocked list even though the name has a child word.
    expect(nameSignal("Kids' Cotton T-shirt").implied).toBe('kids');
    expect(nameSignal("Boys' Bathrobe").implied).toBe('kids');
  });
});

describe('judgePlacement — detection and correction agree', () => {
  it('finds an adult garments sitting in the kids branch, and says where it belongs', () => {
    const v = judgePlacement("Libas Women's Silk Kurta Set", 'c-kids', 's-k-basics', nodes);
    expect(v.misplaced).toBe(true);
    expect(v.implied).toBe('women');
    expect(v.branchHere).toBe('kids');
    expect(v.targetCategoryId).toBe('c-women');
    expect(v.reason).toContain('women');
  });

  it('finds a child garment sitting in a gendered wardrobe, and names the child branch', () => {
    const v = judgePlacement("Girls' Cotton Frock", 'c-women', 's-w-dress', nodes);
    expect(v.misplaced).toBe(true);
    expect(v.implied).toBe('kids');
    expect(v.branchHere).toBe('women');
    expect(v.targetCategoryId).toBe('c-kids');
  });

  it('keeps the detail when the same subcategory exists under the target branch', () => {
    const v = judgePlacement("Kids' Denim Jeans", 'c-women', 's-w-bottom', nodes);
    expect(v.misplaced).toBe(true);
    expect(v.targetCategoryId).toBe('c-kids');
    // "Denim, Trousers & Skirts" is a women's subcategory with no kids twin, so
    // nothing is invented sideways.
    expect(v.targetSubcategoryId).toBeNull();
  });

  it('leaves a correctly filed product alone', () => {
    expect(judgePlacement("Libas Women's Silk Kurta Set", 'c-women', 's-w-dress', nodes).misplaced).toBe(false);
    expect(judgePlacement("Boys' Denim Jacket", 'c-kids', 's-k-boys', nodes).misplaced).toBe(false);
    expect(judgePlacement("Levis Men's Shirt", 'c-men', 's-m-top', nodes).misplaced).toBe(false);
  });

  it('has no opinion about a unisex product, wherever it sits', () => {
    const v = judgePlacement('Marshall Willen Portable Bluetooth Speaker - Black', 'c-audio', null, nodes);
    expect(v.misplaced).toBe(false);
    expect(v.implied).toBeNull();
  });

  it('does not move a non-garment that merely mentions a child', () => {
    for (const name of ['Junior Towel', 'Baby Spoon', 'Kids Cushion Cover']) {
      expect(judgePlacement(name, 'c-bath', null, nodes).misplaced).toBe(false);
      expect(judgePlacement(name, 'c-kitchen', null, nodes).misplaced).toBe(false);
    }
  });

  it('reports a mismatch but changes nothing when the right branch does not exist', () => {
    const noKids = nodes.filter((n) => n.id !== 'c-kids' && n.parent_id !== 'c-kids');
    const v = judgePlacement("Girls' Cotton Frock", 'c-women', 's-w-dress', noKids);
    expect(v.misplaced).toBe(true);
    expect(v.targetCategoryId).toBeNull();
    expect(v.reason).toMatch(/nothing was changed/);
  });

  it('is not fooled by a product with no category at all', () => {
    expect(judgePlacement("Women's Kurta", null, null, nodes).misplaced).toBe(false);
  });
});
