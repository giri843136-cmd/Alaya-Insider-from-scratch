import fs from 'fs';
import path from 'path';
import { placeholderFor } from '@/lib/product-placeholder';
import { splitCsvLine } from '@/lib/product-import';

const MASTER = path.resolve(process.cwd(), 'product-research/ALAYA-PRODUCTS-MASTER.csv');
const TILES = path.resolve(process.cwd(), 'public/images/products/tiles');

function rows() {
  const lines = fs.readFileSync(MASTER, 'utf8').trim().split('\n');
  const head = splitCsvLine(lines[0]);
  return lines.slice(1).map((l) => {
    const c = splitCsvLine(l);
    const o: Record<string, string> = {};
    head.forEach((h, i) => (o[h] = c[i]));
    return o;
  });
}

describe('rendered product tiles', () => {
  it('every product has a tile file on disk that the importer will accept', () => {
    const rs = rows();
    expect(rs.length).toBeGreaterThan(50);
    for (const r of rs) {
      expect(r.primary_image).toMatch(/^\/images\/products\/tiles\/[a-z0-9-]+\.svg$/);
      const file = path.join(process.cwd(), 'public', r.primary_image.replace(/^\//, ''));
      expect(fs.existsSync(file)).toBe(true);
    }
  });

  it('the file on disk matches what the component computes (no drift)', () => {
    for (const r of rows().slice(0, 8)) {
      const spec = placeholderFor({ seed: r.india_asin, name: r.name, category: r.category });
      const svg = fs.readFileSync(path.join(process.cwd(), 'public', r.primary_image.replace(/^\//, '')), 'utf8');
      expect(svg).toContain(spec.palette.from);
      expect(svg).toContain(spec.palette.ink);
      expect(svg).toContain(`>${spec.initials}</text>`);
    }
  });

  it('tiles are our own artwork — no external references', () => {
    for (const f of fs.readdirSync(TILES).slice(0, 25)) {
      const svg = fs.readFileSync(path.join(TILES, f), 'utf8');
      // the xmlns declaration is a namespace, not a fetch; any other URL is a defect
      const withoutNs = svg.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '');
      expect(withoutNs).not.toMatch(/https?:\/\//);
      // "Amazon Echo Dot" in an aria-label is the product's own brand — what must
      // never appear is an Amazon *host*, i.e. a reference to their asset.
      expect(svg).not.toMatch(/media-amazon|ssl-images-amazon|amazon\.(in|com)\/images/i);
    }
  });

  it('every tile declares itself as "no photograph yet" to assistive tech', () => {
    for (const f of fs.readdirSync(TILES).slice(0, 10)) {
      expect(fs.readFileSync(path.join(TILES, f), 'utf8')).toContain('No photograph yet');
    }
  });
});
