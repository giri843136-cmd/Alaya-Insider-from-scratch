/**
 * Search accessibility guards for the header search bar and the results page.
 * These are structural guards, not claims of real screen-reader or browser
 * testing.
 *
 * The ⌘K overlay these guards originally covered was deleted by the owner ruling
 * of 2026-11-26 ("only one search box, and it is the header bar"), so its dialog
 * and listbox semantics no longer describe anything on the site. The a11y
 * requirements follow the surface that survived: the header bar itself, the
 * keyboard shortcut that reaches it, and the results page's live regions.
 */
import fs from 'fs';
import path from 'path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('search accessibility guards', () => {
  it('the one search bar is a labelled search landmark with a labelled scope', () => {
    const source = read('src/components/public/Header.tsx');
    expect(source).toContain('role="search"');
    // The visible placeholder is not a label: both controls carry one. The
    // query field moved into SearchSuggest (2026-11-26 autocomplete) and takes
    // its id from the header; the scope dropdown stayed inline.
    expect(source).toContain('<SearchSuggest idPrefix={idPrefix}');
    expect(source).toContain('htmlFor={`${idPrefix}-dept`}');
    expect(source).toContain('name="dept"');

    const field = read('src/components/public/SearchSuggest.tsx');
    expect(field).toContain('<label htmlFor={inputId}');
    expect(field).toContain('id={inputId}');
    expect(field).toContain("name = 'q'");
    expect(field).toContain('role="combobox"');
    expect(field).toContain('aria-activedescendant');
    // The submit control has an accessible name rather than an icon alone.
    expect(source).toContain('aria-label="Search"');
  });

  it('the keyboard shortcut reaches that bar and announces nothing it does not do', () => {
    const source = read('src/components/public/Header.tsx');
    expect(source).toContain("event.key.toLowerCase() === 'k'");
    expect(source).toContain('focusHeaderSearch()');
    // No second surface exists to open, close or trap focus in.
    expect(source).not.toContain('role="dialog"');
  });

  it('the full search page exposes loading and result regions accessibly', () => {
    const source = read('src/app/(public)/search/SearchClient.tsx');
    expect(source).toContain('aria-live="polite"');
    expect(source).toContain('aria-busy={loading}');
    expect(source).toContain('role="alert"');
    expect(source).toContain('role="status"');
  });

  it('the results page renders no input of its own', () => {
    const source = read('src/app/(public)/search/SearchClient.tsx');
    expect(source).not.toMatch(/<input/);
    expect(source).not.toMatch(/autoFocus/);
  });
});
