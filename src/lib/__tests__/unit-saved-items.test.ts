/**
 * SAVED ITEMS — the one piece of shopper state the site owns.
 *
 * Part 5 of the 2026-11-26 audit: saving must survive a refresh, a second tab, a
 * full quota, a disabled store and a corrupted value. There were no tests for any
 * of it; the module was correct but unpinned, so any future edit could have
 * reintroduced a crash on a bad localStorage.
 *
 * The suite runs in jest's node environment, so `window` is a stub — which is
 * also the harshest case: a store that throws on read and write.
 */
import {
  SAVED_KEY,
  SAVED_EVENT,
  getSaved,
  isSaved,
  toggleSaved,
  clearSaved,
  subscribeSaved,
  type SavedProduct,
} from '@/lib/wishlist';

type Listeners = Record<string, Array<(event: unknown) => void>>;

function makeWindow(initial: Record<string, string> = {}, opts: { throwOnRead?: boolean; throwOnWrite?: boolean } = {}) {
  const store: Record<string, string> = { ...initial };
  const listeners: Listeners = {};
  const win = {
    localStorage: {
      getItem(key: string) {
        if (opts.throwOnRead) throw new Error('SecurityError');
        return key in store ? store[key] : null;
      },
      setItem(key: string, value: string) {
        if (opts.throwOnWrite) throw new Error('QuotaExceededError');
        store[key] = value;
      },
      removeItem(key: string) {
        delete store[key];
      },
    },
    addEventListener(type: string, handler: (event: unknown) => void) {
      (listeners[type] ||= []).push(handler);
    },
    removeEventListener(type: string, handler: (event: unknown) => void) {
      listeners[type] = (listeners[type] || []).filter((h) => h !== handler);
    },
    dispatchEvent(event: { type: string }) {
      for (const handler of listeners[event.type] || []) handler(event);
      return true;
    },
  };
  return { win, store, listeners };
}

const product = (slug: string) => ({ slug, name: `Product ${slug}`, brand: 'Brand', image: '/x.svg' });

describe('saved items', () => {
  let g: { win: any; store: Record<string, string>; listeners: Listeners };

  beforeEach(() => {
    g = makeWindow();
    (globalThis as any).window = g.win;
    (globalThis as any).CustomEvent = class {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
  });

  afterEach(() => {
    delete (globalThis as any).window;
    delete (globalThis as any).CustomEvent;
  });

  it('saves a product and reports it as saved', () => {
    expect(toggleSaved(product('muji-aroma-diffuser'))).toBe(true);
    expect(isSaved('muji-aroma-diffuser')).toBe(true);
    expect(getSaved()).toHaveLength(1);
  });

  it('saving the same product twice removes it instead of duplicating', () => {
    toggleSaved(product('a'));
    expect(toggleSaved(product('a'))).toBe(false);
    expect(getSaved()).toHaveLength(0);
  });

  it('keeps the newest save first', () => {
    toggleSaved(product('first'));
    toggleSaved(product('second'));
    expect(getSaved().map((p: SavedProduct) => p.slug)).toEqual(['second', 'first']);
  });

  it('clears the list', () => {
    toggleSaved(product('a'));
    clearSaved();
    expect(getSaved()).toEqual([]);
  });

  it('survives a corrupted value instead of throwing', () => {
    (globalThis as any).window = makeWindow({ [SAVED_KEY]: '{not json' }).win;
    expect(getSaved()).toEqual([]);
  });

  it('ignores a value that is not an array', () => {
    (globalThis as any).window = makeWindow({ [SAVED_KEY]: '{"slug":"a"}' }).win;
    expect(getSaved()).toEqual([]);
  });

  it('drops entries that do not look like saved products', () => {
    (globalThis as any).window = makeWindow({
      [SAVED_KEY]: JSON.stringify([
        { slug: 'keep', name: 'Keep me', savedAt: 1 },
        { slug: 42, name: 'bad slug' },
        { name: 'no slug' },
        null,
        'nope',
      ]),
    }).win;
    expect(getSaved().map((p: SavedProduct) => p.slug)).toEqual(['keep']);
  });

  it('does not crash when the store throws on read (private mode)', () => {
    (globalThis as any).window = makeWindow({}, { throwOnRead: true }).win;
    expect(getSaved()).toEqual([]);
    expect(isSaved('a')).toBe(false);
  });

  it('does not crash when the store throws on write (quota)', () => {
    (globalThis as any).window = makeWindow({}, { throwOnWrite: true }).win;
    expect(() => toggleSaved(product('a'))).not.toThrow();
    expect(isSaved('a')).toBe(true);
    toggleSaved(product('a'));
    expect(getSaved()).toEqual([]);
  });

  it('caps the list so a runaway store cannot fill the quota', () => {
    for (let i = 0; i < 260; i++) toggleSaved(product(`p-${i}`));
    expect(getSaved().length).toBe(200);
  });

  it('notifies this tab through its own event', () => {
    let calls = 0;
    const off = subscribeSaved(() => calls++);
    toggleSaved(product('a'));
    expect(calls).toBe(1);
    off();
    toggleSaved(product('b'));
    expect(calls).toBe(1);
  });

  it('notifies this tab when ANOTHER tab writes the key', () => {
    let calls = 0;
    const off = subscribeSaved(() => calls++);
    g.win.dispatchEvent({ type: 'storage', key: SAVED_KEY });
    expect(calls).toBe(1);
    // A different key is not a saved-items change.
    g.win.dispatchEvent({ type: 'storage', key: 'something-else' });
    expect(calls).toBe(1);
    off();
  });

  it('reports the event name consumers listen for', () => {
    expect(SAVED_EVENT).toBe('alaya:saved-changed');
  });
});
