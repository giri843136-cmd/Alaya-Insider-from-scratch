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
  expect(checkedPrice({ ...row, current_price: 31.49, currency: 'USD', india_active: 0, global_active: 1 }, now)?.text).toBe('$31.49');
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
  ['two markets', { global_active: 1 }],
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
