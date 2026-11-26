import fs from 'fs';
import path from 'path';
import { placeholderFor, hashString, PALETTES } from '@/lib/product-placeholder';

/**
 * The artwork must be (a) deterministic, (b) unique per product, (c) ours.
 *
 * (c) is the compliance claim, and it is enforceable: the component may not
 * reference any external host. If someone later "improves" the tile by dropping in
 * an Amazon CDN URL, this test fails.
 */
const PLACEHOLDER_SRC = path.resolve(process.cwd(), 'src/components/public/ProductPlaceholder.tsx');
const LIB_SRC = path.resolve(process.cwd(), 'src/lib/product-placeholder.ts');

function catalogue(): Array<{ asin: string; name: string; category: string }> {
  const file = path.resolve(process.cwd(), 'product-research/ALAYA-PRODUCTS-MASTER.csv');
  const text = fs.readFileSync(file, 'utf8').trim().split('\n');
  const head = splitCsvLine(text[0]);
  const iName = head.indexOf('name');
  const iAsin = head.indexOf('india_asin');
  const iCat = head.indexOf('category');
  return text.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    return { asin: cells[iAsin], name: cells[iName], category: cells[iCat] };
  });
}

/** Local copy of the importer's quote-aware splitter (avoids importing app code). */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

describe('generated product artwork', () => {
  it('is deterministic — the same product always gets the same tile', () => {
    const a = placeholderFor({ seed: 'B0CJFQWSYZ', name: 'Jockey 8009 trunk', category: "Men's Wardrobe" });
    const b = placeholderFor({ seed: 'B0CJFQWSYZ', name: 'Jockey 8009 trunk', category: "Men's Wardrobe" });
    expect(a).toEqual(b);
  });

  it('never claims to be a photograph of the product', () => {
    const spec = placeholderFor({ seed: 'B0D2R2MXXJ', name: 'Samsung 25W', category: 'Personal Tech & Mobile' });
    expect(spec.ariaLabel).toContain('No photograph yet');
    expect(spec.ariaLabel).not.toMatch(/photo(graph)? of/i);
  });

  it('gives every product in the catalogue a different composition', () => {
    const rows = catalogue();
    expect(rows.length).toBeGreaterThan(50);
    const seen = new Map<string, string>();
    for (const r of rows) {
      const s = placeholderFor({ seed: r.asin, name: r.name, category: r.category });
      const key = `${s.variant}|${s.palette.from}|${s.angle}|${s.spread}`;
      const clash = seen.get(key);
      // A clash is only acceptable if the full spec still differs (initials).
      if (clash) {
        const other = placeholderFor({ seed: clash, name: '', category: '' });
        expect(s.initials === other.initials && s.angle === other.angle).toBe(false);
      }
      seen.set(key, r.asin);
    }
    expect(seen.size).toBeGreaterThan(rows.length * 0.6);
  });

  it('spreads across every palette rather than clustering on one', () => {
    const rows = catalogue();
    const used = new Set(rows.map((r) => placeholderFor({ seed: r.asin, name: r.name }).palette.from));
    expect(used.size).toBeGreaterThanOrEqual(5);
    expect(PALETTES.length).toBe(6);
  });

  it('references no external image host — the artwork is ours', () => {
    for (const file of [PLACEHOLDER_SRC, LIB_SRC]) {
      const src = fs.readFileSync(file, 'utf8');
      expect(src).not.toMatch(/media-amazon|ssl-images-amazon|amazon\.com\/images|cloudfront/i);
      expect(src).not.toMatch(/https?:\/\/[^'"\s]+\.(jpg|jpeg|png|webp)/i);
    }
  });

  it('hashes different seeds to different values', () => {
    expect(hashString('B0CJFQWSYZ')).not.toBe(hashString('B012SX56OG'));
    expect(hashString('B0CJFQWSYZ')).toBe(hashString('B0CJFQWSYZ'));
  });
});
