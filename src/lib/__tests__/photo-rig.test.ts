/**
 * Photo-model rig — geometry and integration for the photoreal model.
 *
 * The photo model renders the same selection as every other surface: every
 * slot role maps to a region, every region sits inside the photo's viewBox,
 * garments are clipped to their own silhouette, and accessories get cutout
 * treatment. The female path renders the casual photo; a male look must not
 * use it (the renderer falls back to the mannequin).
 */
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  PHOTO_VIEW_W,
  PHOTO_VIEW_H,
  PHOTO_REGIONS,
  PHOTO_ROLE_REGIONS,
  PHOTO_ACCESSORY_REGIONS,
  renderPhotoPlan,
  describePhotoLook,
} from '@/lib/photo-rig';
import {roleNames, type Piece, type Role} from '@/lib/wardrobe';
import LookModel from '@/components/looks/LookModel';

const at = (role: Role, image = '/images/piece.webp', name = role + ' piece'): Piece => ({
  slug: role + '-piece',
  name,
  image,
  role,
  shade: 'black',
});

describe('photo-model rig geometry', () => {
  test('every slot role produces at least one region', () => {
    for (const role of Object.keys(roleNames) as Role[]) {
      const boxes = renderPhotoPlan([at(role)]);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) expect(b.box.w).toBeGreaterThan(0);
    }
  });

  test('every region box and clip stays inside the photo viewBox', () => {
    for (const [rid, region] of Object.entries(PHOTO_REGIONS) as [string, { box: { x: number; y: number; w: number; h: number }; clip: () => any }][]) {
      expect(region.box.x).toBeGreaterThanOrEqual(0);
      expect(region.box.y).toBeGreaterThanOrEqual(0);
      expect(region.box.x + region.box.w).toBeLessThanOrEqual(PHOTO_VIEW_W);
      expect(region.box.y + region.box.h).toBeLessThanOrEqual(PHOTO_VIEW_H);
      const clip = region.clip();
      if (clip.type === 'rect') {
        expect(clip.x).toBeGreaterThanOrEqual(0);
        expect(clip.y).toBeGreaterThanOrEqual(0);
        expect(clip.x + clip.w).toBeLessThanOrEqual(PHOTO_VIEW_W);
        expect(clip.y + clip.h).toBeLessThanOrEqual(PHOTO_VIEW_H);
      } else {
        expect(clip.d.length).toBeGreaterThan(10);
        expect(clip.d.trim().endsWith('Z')).toBe(true);
      }
    }
  });

  test('accessory regions get the cutout treatment, garments do not', () => {
    expect(PHOTO_ACCESSORY_REGIONS.has('bag')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('belt')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('wristL')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('earL')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('neck')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('shades')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('feet')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('socks')).toBe(true);
    expect(PHOTO_ACCESSORY_REGIONS.has('torso')).toBe(false);
    expect(PHOTO_ACCESSORY_REGIONS.has('pants')).toBe(false);
    expect(PHOTO_ACCESSORY_REGIONS.has('dress')).toBe(false);
  });

  test('earrings render to two boxes and the watch to one', () => {
    const ears = renderPhotoPlan([at('earrings')]);
    expect(ears.map((b) => b.regionId).sort()).toEqual(['earL', 'earR']);
    expect(renderPhotoPlan([at('watch')]).map((b) => b.regionId)).toEqual(['wristL']);
    expect(renderPhotoPlan([at('bracelet')]).map((b) => b.regionId)).toEqual(['wristR']);
  });

  test('a causal ensemble renders torso, pants and feet in stack order', () => {
    const look: Piece[] = [
      at('tee', '/images/tee.webp', 'White Tee'),
      at('jeans', '/images/jeans.webp', 'Blue Jeans'),
      at('trainer', '/images/sneakers.webp', 'White Sneakers'),
      at('watch', '/images/watch.webp', 'Gold Watch'),
    ];
    const boxes = renderPhotoPlan(look);
    const byRegion = boxes.map((b) => b.regionId);
    expect(byRegion).toContain('torso');
    expect(byRegion).toContain('pants');
    expect(byRegion).toContain('feet');
    expect(byRegion).toContain('wristL');
    expect(boxes.map((b) => b.z)).toEqual([...boxes.map((b) => b.z)].sort((a, b) => a - b));
  });

  test('pieces with missing images are skipped, and no duplicate boxes per piece', () => {
    const broken: Piece = { slug: 'broken', name: 'Broken', image: '', role: 'dress', shade: 'white' };
    const dup = [at('skirt', '/images/skirt.webp'), at('skirt', '/images/skirt.webp', 'skirt again')];
    expect(renderPhotoPlan([broken])).toEqual([]);
    const dupBoxes = renderPhotoPlan(dup);
    const keys = dupBoxes.map((b) => `${b.piece.slug}:${b.regionId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('describePhotoLook lists every piece', () => {
    const look = [at('tee', '/i/tee.webp', 'White Tee'), at('jeans', '/i/jeans.webp', 'Blue Jeans')];
    const text = describePhotoLook(look);
    expect(text).toContain('White Tee');
    expect(text).toContain('Blue Jeans');
  });
});

describe('LookModel photo path', () => {
  const casual: Piece[] = [
    { slug: 'tee', name: 'White Tee', image: '/images/tee.webp', role: 'tee', shade: 'white' },
    { slug: 'jeans', name: 'Blue Jeans', image: '/images/jeans.webp', role: 'jeans', shade: 'blue' },
    { slug: 'earrings', name: 'Hoop Earrings', image: '/images/earrings.webp', role: 'earrings', shade: 'gold' },
    { slug: 'watch', name: 'Gold Watch', image: '/images/watch.webp', role: 'watch', shade: 'gold' },
  ];

  test('renders the casual photo with every worn piece and the accessible summary', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: casual, male: false }));
    expect(html).toContain('/models/casual.webp');
    expect(html).toContain('White Tee');
    expect(html).toContain('Blue Jeans');
    expect(html).toContain('Hoop Earrings');
    expect(html).toContain('earL');
    expect(html).toContain('earR');
    expect(html).toContain('wristL');
  });

  test('a dress renders to the dress region and the feet hide under it', () => {
    const look: Piece[] = [
      { slug: 'dress', name: 'Navy Maxi Dress', image: '/images/dress.webp', role: 'dress', shade: 'navy' },
      { slug: 'heels', name: 'Black Heels', image: '/images/heels.webp', role: 'heel', shade: 'black' },
    ];
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: false }));
    expect(html).toContain('Navy Maxi Dress');
    expect(html).toContain('Black Heels');
    expect(html).toContain('dress');
    expect(html).toContain('feet');
  });

  test('male looks keep the illustrated mannequin, never the casual photo', () => {
    const look: Piece[] = [
      { slug: 'dress', name: 'Ivory Dress', image: '/images/dress.webp', role: 'dress', shade: 'ivory' },
    ];
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: true }));
    expect(html).not.toContain('/models/casual.webp');
    expect(html).toContain('role="img"');
  });

  test('missing images degrade without crashing', () => {
    const broken: Piece = { slug: 'broken', name: 'Broken', image: '', role: 'tee', shade: 'white' };
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: [broken], male: false }));
    expect(html).toContain('role="img"');
  });
});

describe('occasion-mapped photo rigs', () => {
  it('every occasion maps to a distinct calibrated photo', async () => {
    const { PHOTO_RIGS, photoRigFor } = await import('@/lib/photo-rig');
    expect(PHOTO_RIGS.Everyday.photo).toBe('/models/casual.webp');
    expect(PHOTO_RIGS.Work.photo).toBe('/models/kurta.webp');
    expect(PHOTO_RIGS.Evening.photo).toBe('/models/navy-dress.webp');
    expect(PHOTO_RIGS.Festive.photo).toBe('/models/saree.webp');
    expect(photoRigFor('Work').photo).toBe('/models/kurta.webp');
    expect(photoRigFor('Festive').photo).toBe('/models/saree.webp');
    const photos = ['Everyday', 'Work', 'Evening', 'Festive'].map((o) => photoRigFor(o as any).photo);
    expect(new Set(photos).size).toBe(4);
  });

  it('every occasion rig renders every slot role into boxes inside the viewBox', async () => {
    const { PHOTO_RIGS, PHOTO_VIEW_W, PHOTO_VIEW_H, renderPhotoPlan } = await import('@/lib/photo-rig');
    for (const [occasion, rig] of Object.entries(PHOTO_RIGS) as [string, typeof PHOTO_RIGS.Everyday][]) {
      for (const role of Object.keys(roleNames) as Role[]) {
        const boxes = renderPhotoPlan([at(role)], false, occasion as any);
        expect(boxes.length).toBeGreaterThan(0);
        for (const b of boxes) {
          expect(b.box.w).toBeGreaterThan(0);
          expect(b.box.h).toBeGreaterThan(0);
          expect(b.box.x).toBeGreaterThanOrEqual(0);
          expect(b.box.y).toBeGreaterThanOrEqual(0);
          expect(b.box.x + b.box.w).toBeLessThanOrEqual(PHOTO_VIEW_W);
          expect(b.box.y + b.box.h).toBeLessThanOrEqual(PHOTO_VIEW_H);
        }
        for (const [rid, region] of Object.entries(rig.regions)) {
          expect(region.id).toBe(rid);
          const clip = region.clip();
          if (clip.type === 'rect') {
            expect(clip.x).toBeGreaterThanOrEqual(0);
            expect(clip.y).toBeGreaterThanOrEqual(0);
            expect(clip.x + clip.w).toBeLessThanOrEqual(PHOTO_VIEW_W);
            expect(clip.y + clip.h).toBeLessThanOrEqual(PHOTO_VIEW_H);
          } else {
            expect(clip.d.trim().endsWith('Z')).toBe(true);
          }
        }
      }
    }
  });

  it('no occasion rig except Everyday draws a shoulder strap', async () => {
    const { PHOTO_RIGS } = await import('@/lib/photo-rig');
    expect(PHOTO_RIGS.Everyday.bagStrap).toBeTruthy();
    expect(PHOTO_RIGS.Work.bagStrap).toBeNull();
    expect(PHOTO_RIGS.Evening.bagStrap).toBeNull();
    expect(PHOTO_RIGS.Festive.bagStrap).toBeNull();
  });

  it('renderPhotoPlan for an occasion uses that occasion’s geometry', async () => {
    const { renderPhotoPlan } = await import('@/lib/photo-rig');
    const dress = at('dress', '/images/dress.webp');
    const casual = renderPhotoPlan([dress], false, 'Everyday');
    const navy = renderPhotoPlan([dress], false, 'Evening');
    expect(casual[0].box.y).not.toBe(navy[0].box.y); // different calibrated geometry
    const saree = renderPhotoPlan([dress], false, 'Festive');
    expect(saree[0].box.y).not.toBe(navy[0].box.y);
  });
});

describe('LookModel occasion-mapped photos', () => {
  const look = [
    { slug: 'tee', name: 'White Tee', image: '/images/tee.webp', role: 'tee' as Role, shade: 'white' },
    { slug: 'watch', name: 'Gold Watch', image: '/images/watch.webp', role: 'watch' as Role, shade: 'gold' },
  ];

  it('Everyday renders the casual photo', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: false, occasion: 'Everyday' }));
    expect(html).toContain('/models/casual.webp');
    expect(html).toContain('Everyday look');
  });

  it('Work renders the kurta photo', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: false, occasion: 'Work' }));
    expect(html).toContain('/models/kurta.webp');
    expect(html).toContain('Work look');
  });

  it('Evening renders the navy dress photo', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: false, occasion: 'Evening' }));
    expect(html).toContain('/models/navy-dress.webp');
    expect(html).toContain('Evening look');
  });

  it('Festive renders the saree photo', () => {
    const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: false, occasion: 'Festive' }));
    expect(html).toContain('/models/saree.webp');
    expect(html).toContain('Festive look');
  });

  it('male looks keep the mannequin on every occasion', () => {
    for (const occasion of ['Everyday', 'Work', 'Evening', 'Festive'] as const) {
      const html = renderToStaticMarkup(createElement(LookModel, { pieces: look, male: true, occasion }));
      expect(html).not.toContain('/models/');
      expect(html).toContain('role="img"');
    }
  });

  it('only the every day rig draws a bag strap behind the bag', () => {
    const bagLook = [{ slug: 'bag', name: 'Satchel', image: '/images/bag.webp', role: 'bag' as Role, shade: 'brown' }];
    const casualHtml = renderToStaticMarkup(createElement(LookModel, { pieces: bagLook, male: false, occasion: 'Everyday' }));
    const eveningHtml = renderToStaticMarkup(createElement(LookModel, { pieces: bagLook, male: false, occasion: 'Evening' }));
    expect(casualHtml).toContain('M294 210 Q286 360 322 528');
    expect(eveningHtml).not.toContain('M294 210 Q286 360 322 528');
  });
});
