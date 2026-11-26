import fs from 'fs';
import path from 'path';

// Owner report (2026-11-26): "why another search is opening — we have it on the
// top right?" On /search the header palette could open ON TOP of the page's own
// search field, and the page field also stole focus on load, which reads as a
// second search appearing by itself.
//
// The ruling: /search keeps its own field; the header never stacks a second
// search over it; nothing grabs focus on arrival. These are source-level
// guarantees because the fix is structural, not a runtime branch a unit test can
// drive without a browser.

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const header = read('src/components/public/Header.tsx');
const searchPage = read('src/app/(public)/search/SearchClient.tsx');

describe('one search on /search', () => {
  it('the page field is the only thing that may take focus on arrival', () => {
    expect(searchPage).not.toMatch(/autoFocus/);
  });

  it('the page field exposes the hook the header focuses', () => {
    expect(searchPage).toContain('id="page-search-input"');
  });

  it('the header recognises the search page', () => {
    expect(header).toMatch(/pathname === '\/search'/);
  });

  it('the header focuses the page field instead of opening the palette there', () => {
    expect(header).toContain('page-search-input');
    expect(header).toMatch(/onSearchPage && focusPageSearch\(\)/);
  });

  it('the palette is never rendered over /search, whatever the open flag says', () => {
    expect(header).toMatch(/\{searchOpen && !onSearchPage && \(/);
  });

  it('⌘K on /search focuses the field too — it does not toggle a second search', () => {
    const block = header.slice(header.indexOf('⌘K / Ctrl+K opens search'));
    expect(block).toContain('focusPageSearch()');
    expect(block.indexOf('focusPageSearch()')).toBeLessThan(block.indexOf('setSearchOpen'));
  });

  it('the mobile trigger goes through the same guard, not straight to setSearchOpen', () => {
    expect(header).toContain('onClick={openSearch}');
    expect(header).not.toMatch(/onClick=\{\(\) => setSearchOpen\(true\)\}/);
  });
});
