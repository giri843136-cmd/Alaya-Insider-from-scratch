import { parseImportCsv } from '@/lib/product-import';
const csv = (at: string) => `name,category,current_price,currency,price_checked_at\nCup,Home,100,INR,${at}\n`;
it('takes the date a price was read, and refuses one that is old or in the future', () => {
  const day = 86_400_000;
  const fresh = new Date(Date.now() - day).toISOString();
  expect(parseImportCsv(csv(fresh)).rows[0]).toMatchObject({ price_checked_at: fresh });
  expect(parseImportCsv(csv(fresh)).rows[0].errors.join()).not.toMatch(/price_checked_at/);
  for (const bad of [new Date(Date.now() - 8 * day).toISOString(), new Date(Date.now() + day).toISOString(), 'yesterday']) {
    expect(parseImportCsv(csv(bad)).rows[0].errors.join()).toMatch(/price_checked_at/);
  }
  expect(parseImportCsv(csv('')).rows[0].price_checked_at).toBeUndefined();
});
