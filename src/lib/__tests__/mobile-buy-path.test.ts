/** @jest-environment jsdom */
/**
 * A first-time phone visitor must be able to reach the shop in one tap
 * (2027-01-02: the analytics bar covered the buy bar completely).
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MobileBuyBar from '@/components/public/MobileBuyBar';
import ConsentAnalytics from '@/components/analytics/ConsentAnalytics';
import { announcementInSeason } from '@/lib/announcement-season';
import { productTypeIntent } from '@/lib/product-search-relevance';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const HREF = 'https://track.vcommission.com/click?campaign_id=10240&pub_id=134252&url=https%3A%2F%2Fwww.tatacliq.com%2Fx%2Fp-mp1';

let fire: (ratio: number) => void;
let root: Root;
let host: HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
  (globalThis as any).IntersectionObserver = class {
    constructor(cb: any) { fire = (ratio) => cb([{ intersectionRatio: ratio }]); }
    observe() {} disconnect() {}
  };
  host = document.createElement('div');
});
afterEach(() => act(() => root.unmount()));

const mount = (shops: number) => {
  document.body.innerHTML = `<div id="buy">${`<a data-store="Tata CLiQ" href="${HREF}"><div data-buy-action></div></a>`.repeat(shops)}</div>`;
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(createElement(MobileBuyBar, { product: { slug: 'x', name: 'X' } })));
};

it('appears only while the real button is off screen', () => {
  mount(1);
  act(() => fire(0));
  expect(host.textContent).toContain('Check price');
  act(() => fire(1));
  expect(host.textContent).toBe('');
});

it('uses the panel link unchanged, labels it, and forwards the tap once', () => {
  mount(1);
  const source = document.querySelector<HTMLAnchorElement>('#buy a')!;
  const clicked = jest.fn((e: Event) => e.preventDefault());
  source.addEventListener('click', clicked);
  act(() => fire(0));
  const link = host.querySelector<HTMLAnchorElement>('a.btn')!;
  expect(link.getAttribute('href')).toBe(HREF);
  expect(link.rel).toContain('sponsored');
  expect(host.textContent).toContain('(paid link)');
  act(() => link.click());
  expect(clicked).toHaveBeenCalledTimes(1);
});

it('lets the shopper choose when there is more than one shop', () => {
  mount(2);
  act(() => fire(0));
  expect(host.querySelector('a.btn')!.getAttribute('href')).toBe('#buy');
});

it('docks above the analytics bar, and drops down once a choice is made', () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 61 });
  mount(1);
  act(() => fire(0));
  expect(host.querySelector<HTMLElement>('.bar-in')!.style.bottom).toBe('var(--consent-bar-h, 0px)');
  act(() => root.render(createElement(ConsentAnalytics, { gaId: 'G-TEST' })));
  const height = () => document.documentElement.style.getPropertyValue('--consent-bar-h');
  expect(height()).toBe('61px');
  act(() => host.querySelector<HTMLButtonElement>('button')!.click());
  expect(height()).toBe('');
});

it('hides a seasonal announcement out of season and leaves others alone', () => {
  root = createRoot(host);
  const summer = 'New: Summer essentials now curated — Explore the collection';
  expect(announcementInSeason(summer, new Date('2027-01-02T06:00:00Z'))).toBe(false);
  expect(announcementInSeason(summer, new Date('2027-04-15T06:00:00Z'))).toBe(true);
  expect(announcementInSeason('Winter layers', new Date('2027-01-02T06:00:00Z'))).toBe(true);
  expect(announcementInSeason('New arrivals', new Date('2027-01-02T06:00:00Z'))).toBe(true);
});

it('a dress search excludes watches, and a dress watch search still finds them', () => {
  root = createRoot(host);
  expect(productTypeIntent('dress')!.excluded).toEqual(expect.arrayContaining(['watch', 'watches']));
  expect(productTypeIntent('dress watch')!.type).toContain('watch');
});
