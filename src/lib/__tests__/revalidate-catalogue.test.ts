/**
 * `invalidateContent()` is called at the tail of a write that has ALREADY
 * committed. Its own contract: "A failed invalidation must not turn a successful
 * save into a 500 for the operator."
 *
 * That is a promise about failure handling, so it is tested by making every step
 * fail. Nothing here touches a real cache: revalidatePath throws outside a
 * request scope (what a script or test sees) and the revision bump can throw if
 * the shared DB is unreachable. Neither may escape.
 *
 * The second property is the one the owner asked for in plain words — "when i
 * delete it should delete from everywhere" — and it is a data-integrity property,
 * not a caching one: a catalogue area schedules a rewrite of the shipped seed, so
 * a deleted row cannot return on the next deploy that replaces the database.
 */
const revalidatePath = jest.fn();
const clearSitemapCache = jest.fn();
const queueSeedRefresh = jest.fn();
const bumpCatalogueRevision = jest.fn();

jest.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
jest.mock('@/lib/sitemap-entries', () => ({ clearSitemapCache: () => clearSitemapCache() }));
jest.mock('@/lib/persisted-seed', () => ({ queueSeedRefresh: (area: string) => queueSeedRefresh(area) }));
jest.mock('@/lib/catalogue-revision', () => ({
  bumpCatalogueRevision: () => bumpCatalogueRevision(),
}));

import { CONTENT_AREAS, invalidateContent, revalidateCatalogue } from '@/lib/revalidate';

describe('revalidateCatalogue', () => {
  beforeEach(() => jest.clearAllMocks());

  it('purges the whole route tree so an open tab stops serving its cached copy', () => {
    revalidateCatalogue();
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(bumpCatalogueRevision).toHaveBeenCalled();
  });

  it('also purges the specific paths it is given', () => {
    revalidateCatalogue(['/products/example', '/shop']);
    expect(revalidatePath).toHaveBeenCalledWith('/products/example');
    expect(revalidatePath).toHaveBeenCalledWith('/shop');
  });

  it('swallows a throwing revalidatePath (outside a request scope)', () => {
    revalidatePath.mockImplementation(() => {
      throw new Error('static generation store missing');
    });
    expect(() => revalidateCatalogue(['/x'])).not.toThrow();
  });
});

describe('invalidateContent', () => {
  beforeEach(() => jest.clearAllMocks());

  it('drops the sitemap cache so the panel stays the truth', () => {
    invalidateContent('product');
    expect(clearSitemapCache).toHaveBeenCalled();
  });

  it('purges every public path the area can move', () => {
    invalidateContent('product', { slug: 'some-product' });
    for (const path of CONTENT_AREAS.product) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
    // The detail page is added explicitly, with or without a leading slash.
    expect(revalidatePath).toHaveBeenCalledWith('/some-product');
    invalidateContent('article', { slug: '/journal/some-post' });
    expect(revalidatePath).toHaveBeenCalledWith('/journal/some-post');
  });

  it('schedules a seed rewrite for catalogue areas, so a delete survives the next deploy', () => {
    for (const area of ['product', 'category', 'brand', 'collection', 'article', 'comparison'] as const) {
      queueSeedRefresh.mockClear();
      invalidateContent(area);
      expect(`${area}: ${queueSeedRefresh.mock.calls.length}`).toBe(`${area}: 1`);
    }
  });

  it('does not rewrite the seed for settings and navigation, which are not catalogue rows', () => {
    for (const area of ['navigation', 'settings', 'page', 'homepage', 'media'] as const) {
      queueSeedRefresh.mockClear();
      invalidateContent(area);
      expect(`${area}: ${queueSeedRefresh.mock.calls.length}`).toBe(`${area}: 0`);
    }
  });

  it('never fails the save when the seed rewrite cannot be scheduled', () => {
    queueSeedRefresh.mockImplementation(() => {
      throw new Error('seed writer unavailable');
    });
    expect(() => invalidateContent('product')).not.toThrow();
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('never fails the save when the shared DB is unreachable', () => {
    bumpCatalogueRevision.mockImplementation(() => {
      throw new Error('SQLITE_BUSY');
    });
    expect(() => invalidateContent('product')).not.toThrow();
    // The Next.js purge is independent of the DB and must still be attempted.
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('survives every step failing at once', () => {
    const boom = () => {
      throw new Error('gone');
    };
    revalidatePath.mockImplementation(boom);
    bumpCatalogueRevision.mockImplementation(boom);
    clearSitemapCache.mockImplementation(boom);
    queueSeedRefresh.mockImplementation(boom);
    expect(() => invalidateContent('product', { slug: 'x', extra: ['/a', '/b'] })).not.toThrow();
  });
});
