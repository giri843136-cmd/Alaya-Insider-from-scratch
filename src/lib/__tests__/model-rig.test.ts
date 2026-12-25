/**
 * Image-model rig — the pure geometry behind the illustrated model.
 *
 * The model must always wear exactly what the outfit selection contains:
 * every slot role maps to a region, every region stays inside the viewBox,
 * garments are clipped to their shape (not a plain box), and the piece is
 * rendered in a single pass in stack order.
 */
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  renderPlan,
  REGIONS,
  describeLook,
  VIEW_W,
  VIEW_H,
  type Clip,
  type RegionId,
} from '@/lib/model-rig';
import {roleNames, type Piece, type Role} from '@/lib/wardrobe';
import LookModel from '@/components/looks/LookModel';

const at = (role: Role, image = '/images/piece.webp', name = role + ' piece'): Piece => ({
  slug: role + '-piece',
  name,
  image,
  role,
  shade: 'black',
});

describe('model rig geometry', () => {
  test('every slot role produces at least one region', () => {
    for (const role of Object.keys(roleNames) as Role[]) {
      const boxes = renderPlan([at(role)], true);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) expect(b.box.w).toBeGreaterThan(0);
    }
  });

  test('every region box and clip sits inside the viewBox', () => {
    for (const [rid, region] of Object.entries(REGIONS) as [RegionId, { box: { x: number; y: number; w: number; h: number }; clip: (m: boolean) => Clip }][]) {
      expect(region.box.x).toBeGreaterThanOrEqual(0);
      expect(region.box.y).toBeGreaterThanOrEqual(0);
      expect(region.box.x + region.box.w).toBeLessThanOrEqual(VIEW_W);
      expect(region.box.y + region.box.h).toBeLessThanOrEqual(VIEW_H);
      for (const male of [true, false]) {
        const clip = region.clip(male);
        if (clip.type === 'rect') {
          expect(clip.x + clip.w).toBeLessThanOrEqual(VIEW_W);
          expect(clip.y + clip.h).toBeLessThanOrEqual(VIEW_H);
          expect(clip.x).toBeGreaterThanOrEqual(0);
          expect(clip.y).toBeGreaterThanOrEqual(0);
        } else {
          expect(clip.d.length).toBeGreaterThan(10);
          expect(clip.d.trim().endsWith('Z')).toBe(true);
        }
      }
    }
  });

  test('garment clips differ by gender, accessory clips do not', () => {
    expect((REGIONS.torso.clip(true) as any).d).not.toBe((REGIONS.torso.clip(false) as any).d);
    expect((REGIONS.dress.clip(true) as any).d).not.toBe((REGIONS.dress.clip(false) as any).d);
    expect((REGIONS.jacket.clip(true) as any).d).not.toBe((REGIONS.jacket.clip(false) as any).d);
    expect((REGIONS.belt.clip(true) as any).x).toBe((REGIONS.belt.clip(false) as any).x);
    expect((REGIONS.earL.clip(true) as any).x).toBe((REGIONS.earL.clip(false) as any).x);
  });

  test('earrings render to two boxes and the watch to one', () => {
    const ears = renderPlan([at('earrings')], true);
    expect(ears.map((b) => b.regionId).sort()).toEqual(['earL', 'earR']);
    expect(renderPlan([at('watch')], true).map((b) => b.regionId)).toEqual(['wristL']);
    expect(renderPlan([at('bracelet')], true).map((b) => b.regionId)).toEqual(['wristR']);
  });

  test('a shirt outfit renders torso, pants, feet and wrist in stack order', () => {
    const look = [
      at('shirt', '/images/shirt.webp', 'Classic White Shirt'),
      at('trousers', '/images/slacks.webp', 'Black Trousers'),
      at('loafer', '/images/shoes.webp', 'Brown Loafers'),
      at('watch', '/images/watch.webp', 'Silver Watch'),
    ];
    const boxes = renderPlan(look, true);
    const byRegion = boxes.map((b) => b.regionId);
    expect(byRegion).toContain('torso');
    expect(byRegion).toContain('pants');
    expect(byRegion).toContain('feet');
    expect(byRegion).toContain('wristL');
    expect(boxes.map((b) => b.z)).toEqual([...boxes.map((b) => b.z)].sort((a, b) => a - b));
    const shirtBox = boxes.find((b) => b.regionId === 'torso')!;
    expect(shirtBox.piece.slug).toBe('shirt-piece');
    expect(shirtBox.piece.image).toBe('/images/shirt.webp');
  });

  test('pieces with missing images are skipped, and no duplicate boxes per piece', () => {
    const broken: Piece = { slug: 'broken', name: 'Broken', image: '', role: 'dress', shade: 'white' };
    const dup = [at('skirt', '/images/skirt.webp'), at('skirt', '/images/skirt.webp', 'skirt again')];
    expect(renderPlan([broken], true)).toEqual([]);
    const dupBoxes = renderPlan(dup, false);
    const keys = dupBoxes.map((b) => `${b.piece.slug}:${b.regionId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('describeLook lists every piece', () => {
    const look = [at('shirt', '/i/shirt.webp', 'White Shirt'), at('jeans', '/i/jeans.webp', 'Blue Jeans')];
    const text = describeLook(look);
    expect(text).toContain('White Shirt');
    expect(text).toContain('Blue Jeans');
  });
});

describe('LookModel', () => {
  const womenLook: Piece[] = [
    { slug: 'dress', name: 'Ivory Silk Dress', image: '/images/dress.webp', role: 'dress', shade: 'ivory' },
    { slug: 'juttis', name: 'Juttis', image: '/images/juttis.webp', role: 'jutti', shade: 'brown' },
    { slug: 'earrings', name: 'Gold Stud Earrings', image: '/images/earrings.webp', role: 'earrings', shade: 'gold' },
    { slug: 'bag', name: 'Gold Clutch', image: '/images/clutch.webp', role: 'clutch', shade: 'gold' },
  ];

  test('renders the selection into the mannequin with an accessible summary', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: womenLook, male: false }));
    expect(html).toContain('Ivory Silk Dress');
    expect(html).toContain('Gold Stud Earrings');
    expect(html).toContain('/images/dress.webp');
    expect(html).toContain('earL');
    expect(html).toContain('earR');
  });

  test('renders an empty wardrobe without crashing', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: [], male: true }));
    expect(html).toContain('role="img"');
  });
});
