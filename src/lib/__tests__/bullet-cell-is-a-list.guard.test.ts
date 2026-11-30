/**
 * GUARD — a bullet cell is a list, whichever separator the sheet used.
 *
 * The live pyjama page (2026-11-30) showed "Key benefits" as one run-on bullet:
 * the sheet held four benefits separated by `|`, and the importer only split on
 * newlines and semicolons. The row is already in the database, so the page
 * splits too — the fix must land for stored copy, not only for the next import.
 */
import { splitBullets, toBulletList } from '@/lib/bullets';

const SHEET_CELL =
  'Button-down top with notch collar and chest pocket, hip length with short sleeves|Shorts with a chiffon drawstring elastic waist|XS to 3XL across 41 prints, from plain navy to Christmas patterns|Machine washable and cut generously through the body';

describe('splitBullets', () => {
  it('splits the pipes the sheet actually used', () => {
    const bullets = splitBullets(SHEET_CELL);
    expect(bullets).toHaveLength(4);
    expect(bullets[0]).toMatch(/^Button-down top/);
    expect(bullets[3]).toMatch(/^Machine washable/);
    expect(bullets.join(' ')).not.toContain('|');
  });

  it('splits newlines and semicolons as before', () => {
    expect(splitBullets('One; Two\nThree')).toEqual(['One', 'Two', 'Three']);
  });

  it('treats an escaped pipe the same way and drops list markers', () => {
    expect(splitBullets('One\\|Two')).toEqual(['One', 'Two']);
    expect(splitBullets('- One\n• Two\n* Three')).toEqual(['One', 'Two', 'Three']);
  });

  it('drops blank fragments rather than emitting empty bullets', () => {
    expect(splitBullets('One||Two|  |')).toEqual(['One', 'Two']);
    expect(splitBullets('')).toEqual([]);
  });
});

describe('toBulletList', () => {
  it('splits inside stored array elements — the shape already in the database', () => {
    expect(toBulletList([SHEET_CELL])).toHaveLength(4);
  });

  it('leaves a clean array alone', () => {
    expect(toBulletList(['Soft', 'Washable'])).toEqual(['Soft', 'Washable']);
  });

  it('accepts the raw string form and survives junk', () => {
    expect(toBulletList('One|Two')).toEqual(['One', 'Two']);
    expect(toBulletList(null)).toEqual([]);
    expect(toBulletList(undefined)).toEqual([]);
  });
});
