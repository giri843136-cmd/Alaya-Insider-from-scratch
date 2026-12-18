import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BibaStoreLink from '../BibaStoreLink';

const start = Date.parse('2026-08-01T11:30:00Z');
const end = Date.parse('2027-12-31T18:30:00Z');
const render = (country: string, geoMethod: 'test-header' | 'cf-ipcountry' | 'maxmind' | 'default', now: number) =>
  renderToStaticMarkup(createElement(BibaStoreLink, { country, geoMethod, now }));

test('shows the supplied BIBA offer and link to a confirmed India visitor', () => {
  const html = render('IN', 'cf-ipcountry', start);
  expect(html).toContain('href="https://www.tkqlhce.com/click-101934675-17243221"');
  expect(html).toContain('target="_top"');
  expect(html).toContain('rel="nofollow sponsored"');
  expect(html).toContain('LNF10');
  expect(html).toContain('above ₹3,000');
  expect(html).toContain('Terms and conditions apply');
  expect(html).toContain('may earn a commission');
  expect(html).not.toContain('EOSS5');
  expect(html).not.toContain('<img');
});

test('only renders within the provided UTC schedule', () => {
  expect(render('IN', 'maxmind', start - 1)).toBe('');
  expect(render('IN', 'maxmind', start)).not.toBe('');
  expect(render('IN', 'maxmind', end)).not.toBe('');
  expect(render('IN', 'maxmind', end + 1)).toBe('');
  expect(render('IN', 'maxmind', NaN)).toBe('');
});

test('excludes non-India and unknown visitor location', () => {
  expect(render('US', 'cf-ipcountry', start)).toBe('');
  expect(render('IN', 'default', start)).toBe('');
});
