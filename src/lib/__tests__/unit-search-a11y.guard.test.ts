/**
 * Search accessibility guards for the header search overlay and full search page.
 * These are structural guards, not claims of real screen-reader or browser testing.
 */
import fs from 'fs';
import path from 'path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('search accessibility guards', () => {
  it('the overlay implements dialog semantics and a focus trap', () => {
    const source = read('src/components/public/SearchOverlay.tsx');
    expect(source).toContain('role="dialog"');
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain("event.key === 'Tab'");
  });

  it('the overlay exposes loading, error, and keyboard suggestion semantics', () => {
    const source = read('src/components/public/SearchOverlay.tsx');
    expect(source).toContain('aria-live="polite"');
    expect(source).toContain('role="alert"');
    expect(source).toContain('role="listbox"');
    expect(source).toContain('aria-activedescendant');
  });

  it('the full search page exposes loading and result regions accessibly', () => {
    const source = read('src/app/(public)/search/SearchClient.tsx');
    expect(source).toContain('aria-live="polite"');
    expect(source).toContain('aria-busy={loading}');
    expect(source).toContain('role="alert"');
  });
});
