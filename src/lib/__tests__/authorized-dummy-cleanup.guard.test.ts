import {
  DUMMY_PRODUCT_SLUGS,
  GENUINE_PRODUCT_SLUG,
  planAuthorizedDummyPurge,
} from '@/lib/authorized-dummy-cleanup';

const counts = { categories: 452, brands: 6, collections: 3 };
const rows = [
  { id: 'kenhao-id', slug: GENUINE_PRODUCT_SLUG, status: 'published', deleted_at: null },
  ...DUMMY_PRODUCT_SLUGS.map((slug, index) => ({
    id: `dummy-id-${index + 1}`,
    slug,
    status: 'published',
    deleted_at: null,
  })),
];

describe('authorized dummy product cleanup plan', () => {
  it('selects exactly the 20 allow-listed dummy IDs and never selects Kenhao', () => {
    const plan = planAuthorizedDummyPurge(rows, counts);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.targets).toHaveLength(20);
    expect(plan.targets.map((row) => row.slug)).toEqual([...DUMMY_PRODUCT_SLUGS].sort());
    expect(plan.targets.some((row) => row.slug === GENUINE_PRODUCT_SLUG)).toBe(false);
    expect(plan.genuine).toEqual(rows[0]);
  });

  it('refuses a missing or extra product instead of guessing the deletion set', () => {
    expect(planAuthorizedDummyPurge(rows.slice(1), counts).ok).toBe(false);
    expect(planAuthorizedDummyPurge([...rows, {
      id: 'unexpected-id', slug: 'unexpected-product', status: 'published', deleted_at: null,
    }], counts).ok).toBe(false);
  });

  it('refuses the wrong category, brand or collection baseline', () => {
    expect(planAuthorizedDummyPurge(rows, { ...counts, categories: 451 }).ok).toBe(false);
    expect(planAuthorizedDummyPurge(rows, { ...counts, brands: 7 }).ok).toBe(false);
    expect(planAuthorizedDummyPurge(rows, { ...counts, collections: 2 }).ok).toBe(false);
  });

  it('refuses a non-published, soft-deleted or duplicate-ID product', () => {
    const draft = rows.map((row, index) => index === 1 ? { ...row, status: 'draft' } : row);
    const deleted = rows.map((row, index) => index === 2 ? { ...row, deleted_at: '2026-11-27' } : row);
    const duplicate = rows.map((row, index) => index === 1 ? { ...row, id: 'kenhao-id' } : row);
    expect(planAuthorizedDummyPurge(draft, counts).ok).toBe(false);
    expect(planAuthorizedDummyPurge(deleted, counts).ok).toBe(false);
    expect(planAuthorizedDummyPurge(duplicate, counts).ok).toBe(false);
  });

  it('requires the genuine Kenhao product and exact 20-slug allow-list', () => {
    const noKenhao = rows.filter((row) => row.slug !== GENUINE_PRODUCT_SLUG);
    const replaced = rows.map((row, index) => index === 1 ? { ...row, slug: 'different-dummy' } : row);
    expect(planAuthorizedDummyPurge(noKenhao, counts).ok).toBe(false);
    expect(planAuthorizedDummyPurge(replaced, counts).ok).toBe(false);
    expect(DUMMY_PRODUCT_SLUGS).toHaveLength(20);
  });
});
