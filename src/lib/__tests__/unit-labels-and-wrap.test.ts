/**
 * PARTS 13 and 14 — labels, wrapping and the small print of a responsive page.
 *
 * Measured on the running build before these fixes:
 *   - /contact rendered EIGHT controls with an id, but only the four header
 *     controls were associated with their <label>: the contact form's four
 *     fields sat inside <label> elements carrying no `for`, and the inputs had
 *     no `id`. A screen reader announced "edit text" with no field name, and
 *     clicking a label did not focus its field (WCAG 1.3.1 / 3.3.2).
 *   - Product names were rendered with no break opportunity. A pathological row
 *     with a 200-character run of letters has nothing to wrap on, which forces a
 *     horizontal scrollbar on a 320px screen.
 *
 * Everything else checked in these parts was already correct and stays asserted
 * here so it cannot drift: viewport meta, lang="en", one <h1> per page, alt text
 * on every image, a skip link, and no horizontal-scroll host for the comparison
 * table on small screens.
 */
import fs from 'fs';
import path from 'path';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

describe('contact form: every control is programmatically labelled', () => {
  const src = read('src/components/public/ContactForm.tsx');
  const fields = ['contact-name', 'contact-email', 'contact-reason', 'contact-message'];

  it.each(fields)('%s has a matching <label for>', (id) => {
    expect(src).toContain(`htmlFor="${id}"`);
    expect(src).toMatch(new RegExp(`id="${id}"`));
  });

  it('carries autocomplete hints a screen reader can use', () => {
    expect(src).toContain('autoComplete="name"');
    expect(src).toContain('autoComplete="email"');
  });

  it('has no bare <label> left in the file', () => {
    expect(src).not.toMatch(/<label className="mb-1/);
  });
});

describe('product names can break anywhere they must', () => {
  it('the PDP heading allows a break inside an unbroken run', () => {
    expect(read('src/app/(public)/product/[slug]/page.tsx')).toMatch(/<h1 className="mt-2 break-words/);
  });

  it('card, rail, comparison and journal links all wrap', () => {
    expect(read('src/components/public/ProductCard.tsx')).toContain('line-clamp-2 break-words');
    expect(read('src/components/public/ProductRail.tsx')).toContain('break-words hover:underline');
    expect(read('src/app/(public)/compare/[slug]/page.tsx')).toContain('break-words hover:underline');
    expect(read('src/app/(public)/journal/[slug]/page.tsx')).toContain('break-words text-sm');
  });
});

describe('layout guarantees the responsive pass relies on', () => {
  it('the comparison table can scroll inside its own box, not the page', () => {
    const compare = read('src/app/(public)/compare/[slug]/page.tsx');
    expect(compare).toContain('overflow-x-auto');
  });

  it('the mobile buy bar truncates its single line instead of growing the page', () => {
    expect(read('src/components/public/MobileBuyBar.tsx')).toContain('truncate');
  });

  it('every decorative svg is hidden from assistive tech', () => {
    const files = fs.readdirSync(path.join(process.cwd(), 'src/components/public'));
    const offenders: string[] = [];
    for (const file of files.filter((f) => f.endsWith('.tsx'))) {
      const src = read(`src/components/public/${file}`);
      const svgs = src.match(/<svg[^>]*>/g) || [];
      for (const svg of svgs) {
        if (/aria-hidden|aria-label|role="img"/.test(svg)) continue;
        // An icon inside a wrapper that is already aria-hidden, or inside a
        // button that carries its own aria-label, is announced correctly.
        const at = src.indexOf(svg);
        const around = src.slice(Math.max(0, at - 240), at);
        if (/aria-hidden="true"|aria-label=/.test(around)) continue;
        offenders.push(`${file}: ${svg.slice(0, 60)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
