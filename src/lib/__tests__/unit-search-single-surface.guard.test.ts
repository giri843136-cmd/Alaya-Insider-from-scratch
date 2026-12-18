import fs from 'fs';
import path from 'path';

// OWNER RULING (2026-11-26): "i want only one search box that is only on
// header's search bar that's it."
//
// History: /search had its own form (a second box), and the ⌘K palette was a
// third (its own input). Both are gone. The header bar — one markup path,
// rendered once for desktop and once for mobile, never both visible — is the
// only search box in the storefront.
//
// These are source-level guarantees: the property is structural ("no other file
// may define a search input"), which is exactly what a file scan can prove.

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

function findSourceFilesContaining(roots: string[], needle: string): string[] {
  const matches: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        if (content.includes(needle)) {
          matches.push(path.relative(process.cwd(), full).replace(/\\/g, '/'));
        }
      }
    }
  };
  for (const root of roots) walk(path.join(process.cwd(), root));
  return matches.sort();
}

describe('one search box, and it is the header bar', () => {
  it('the /search page renders no input of its own', () => {
    const page = read('src/app/(public)/search/SearchClient.tsx');
    expect(page).not.toMatch(/<input/);
    expect(page).not.toMatch(/<select/);
    expect(page).not.toMatch(/type="search"/);
    expect(page).not.toMatch(/autoFocus/);
  });

  it('the /search page is driven by the URL the header submits', () => {
    const page = read('src/app/(public)/search/SearchClient.tsx');
    expect(page).toContain("searchParams.get('q')");
    expect(page).toContain("searchParams.get('dept')");
  });

  it('the ⌘K palette no longer exists', () => {
    expect(fs.existsSync(path.join(process.cwd(), 'src/components/public/SearchOverlay.tsx'))).toBe(false);
    const header = read('src/components/public/Header.tsx');
    expect(header).not.toContain('SearchOverlay');
    expect(header).not.toContain('searchOpen');
  });

  it('no storefront file other than the header declares a search input', () => {
    const files = findSourceFilesContaining(['src/components/public', 'src/app/(public)'], 'type="search"')
      // The admin panel is a separate surface, behind the login.
      .filter((f) => !f.startsWith('src/app/admin/'))
      // ONE deliberate exception, and it is not a search: the catalogue facet
      // panel on /products filters the grid already on screen by name (it writes
      // ?search= alongside sort/brand/price). It never searches the site and it
      // is not reachable as a search entry point. Named here so it cannot grow
      // into a second search box unnoticed.
      .filter((f) => f !== 'src/app/(public)/products/ProductsControls.tsx');

    // The header no longer declares the field inline: it renders SearchSuggest
    // (2026-11-26 autocomplete), which owns the one `type="search"` input and
    // receives the `hdr`/`mob` id prefix from the header. That single file is
    // the whole search surface — anything else appearing here is a second box.
    expect(files).toEqual(['src/components/public/SearchSuggest.tsx']);

    // ...and the exception is only the header's own field, not a new surface:
    // nothing else mounts it.
    // Tests import it too; a test is not a mount site.
    const mountSites = findSourceFilesContaining(['src/components/public', 'src/app/(public)'], 'SearchSuggest')
      .filter((f) => !f.endsWith('src/components/public/SearchSuggest.tsx'));
    expect(mountSites).toEqual(['src/components/public/Header.tsx']);
  });

  it('⌘K moves the cursor into that box instead of opening anything', () => {
    const header = read('src/components/public/Header.tsx');
    const block = header.slice(header.indexOf('⌘K / Ctrl+K'));
    expect(block).toContain('focusHeaderSearch()');
    expect(block).not.toContain('setSearchOpen');
  });

  it('the shortcut targets whichever of the two renderings is displayed', () => {
    const header = read('src/components/public/Header.tsx');
    expect(header).toContain("['hdr-q', 'mob-q']");
    expect(header).toContain('offsetParent !== null');
  });
});
