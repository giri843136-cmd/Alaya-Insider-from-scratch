import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'checked-price-'));
process.env.DATABASE_PATH = path.join(tmp, 'db.sqlite');
process.env.AUTH_SECRET = 'test-secret-123456789012345678901234';
process.env.ADMIN_SEED_PASSWORD = 'QA-Only-123456789';

const { checkedPrice, withCheckedPrices, checkedPricesEnabled, CHECKED_PRICE_DAYS } = require('../checked-price');
const now = Date.parse('2027-01-02T12:00:00Z');
const row = { current_price: 2999, currency: 'INR', price_updated_at: '2027-01-02 09:00:00', india_active: 1, global_active: 0, india_affiliate_url: 'https://track.example.com/click?url=https%3A%2F%2Fwww.wonderchef.com%2Fx' };
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('shows the amount only with the day it was confirmed', () => {
  expect(checkedPrice(row, now)).toEqual({ text: '₹2,999', date: '2 Jan' });
  expect(checkedPrice({ ...row, current_price: 31.49, currency: 'USD', india_active: 0, global_active: 1, india_affiliate_url: '', global_affiliate_url: 'https://shop.test/p' }, now)?.text).toBe('$31.49');
});

test.each([
  ['an Amazon product', { india_affiliate_url: 'https://www.amazon.in/dp/B000000000?tag=x' }],
  ['an Amazon short link', { india_affiliate_url: 'https://link.amazon/abc' }],
  ['an Amazon link in a second column', { us_affiliate_url: 'https://www.amazon.com/dp/B000000000' }],
  ['an old check', { price_updated_at: new Date(now - (CHECKED_PRICE_DAYS + 1) * 86400000).toISOString() }],
  ['no check date', { price_updated_at: null }],
  ['a future date', { price_updated_at: '2027-02-02T00:00:00Z' }],
  ['a sold out item', { availability: 'out_of_stock' }],
  ['a zero price', { current_price: 0 }],
  ['another currency', { currency: 'EUR' }],
  ['two different shops', { global_active: 1, global_affiliate_url: 'https://other.test/p' }],
  ['no link to open', { india_affiliate_url: '' }],
  ['a conflicting listing', { conflict: true }],
])('shows no number for %s', (_label, change) => {
  expect(checkedPrice({ ...row, ...change }, now)).toBeNull();
});

test('stays off until the owner turns it on', () => {
  require('../schema').initializeDatabase();
  const fresh = { ...row, price_updated_at: new Date().toISOString() };
  expect(checkedPricesEnabled()).toBe(false);
  expect(withCheckedPrices([fresh])[0].checked_price).toBeNull();
  require('../db').default().prepare("INSERT INTO site_settings (key, value, group_name) VALUES ('show_checked_prices', '1', 'general')").run();
  expect(withCheckedPrices([fresh])[0].checked_price?.text).toBe('₹2,999');
});

test('a replayed feed shows the day the file was downloaded, not the day it was processed', () => {
  const synced = { ...row, sync_source: 'tatacliq', india_affiliate_url: 'https://x.test/c?url=https%3A%2F%2Fwww.tatacliq.com%2Fp' };
  const feeds = new Map([['tatacliq', Date.parse('2026-12-31T11:01:00Z')]]);
  expect(checkedPrice(synced, now, feeds)?.date).toBe('31 Dec');
  expect(checkedPrice({ ...synced, india_affiliate_url: row.india_affiliate_url }, now, feeds)?.date).toBe('2 Jan');
});

test('a check date moves only with evidence', () => {
  const { nextPriceDate } = require('../price-check-date');
  const old = { current_price: 100, currency: 'INR', india_affiliate_url: 'https://a.test/1', price_updated_at: '2027-01-01T00:00:00Z' };
  expect(nextPriceDate(old, { name: 'x' }, now).value).toBe(old.price_updated_at);
  expect(nextPriceDate(old, { current_price: 100 }, now).value).toBe(old.price_updated_at);
  expect(nextPriceDate(old, { current_price: 120 }, now).value).toBeNull();
  expect(nextPriceDate(old, { india_affiliate_url: 'https://b.test/1' }, now).value).toBeNull();
  expect(nextPriceDate(old, { current_price: 120, price_checked_at: '2027-01-02T10:00:00Z' }, now).value).toBe('2027-01-02T10:00:00.000Z');
  expect(nextPriceDate(old, { price_checked_at: '2027-01-02T10:00:00Z' }, now).error).toBeTruthy();
  expect(nextPriceDate(old, { current_price: 1, price_checked_at: '2026-01-02T10:00:00Z' }, now).error).toBeTruthy();
});

test('a market flag without a link does not hide the price', () => {
  expect(checkedPrice({ ...row, global_active: 1, global_affiliate_url: '' }, now)?.text).toBe('₹2,999');
});

test('one shop page listed for both markets is still one price', () => {
  const link = (sub: string) => `https://go.test/g/1?sub=${sub}&ulp=${encodeURIComponent('https://www.chicme.com/products/a?utm=1')}`;
  expect(checkedPrice({ ...row, currency: 'USD', current_price: 35.99, global_active: 1, india_affiliate_url: link('in'), global_affiliate_url: link('us') }, now)?.text).toBe('$35.99');
});
