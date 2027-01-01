import fs from 'fs';
import path from 'path';
import { safeOutboundUrl, withAffiliateTracking } from '../outbound-url';
import { comparisonDestination } from '../retailer-destination';
import { inspectAffiliateUrl } from '../affiliate-health';
import { publicFunnelId } from '../shopping-metrics';
import { reconcile } from '../commission-match';

const FLAG = 'NEXT_PUBLIC_VCOMMISSION_SUBID';
const TATA = 'https://track.vcommission.com/click?campaign_id=10240&pub_id=134252&url=https%3A%2F%2Fwww.tatacliq.com%2Fsofa-3%2B2-seater%2Fp-mp000000017547188%3Fcid%3Dsm%3Adpa%3Afacebook%3Aremarketing%3A20261124';
const AJIO = 'https://track.vcommission.com/click?campaign_id=10364&pub_id=134252&url=https%3A%2F%2Fwww.ajio.com%2Fnivea-lip-balm%2Fp%2F4901801370_multi';
const CID_FLAG = 'NEXT_PUBLIC_TATACLIQ_DROP_FACEBOOK_CID';
const TAG = '%3Fcid%3Dsm%3Adpa%3Afacebook%3Aremarketing%3A20261124';
const original = { ...process.env };
beforeEach(() => { process.env[FLAG] = 'p1'; delete process.env[CID_FLAG]; });
afterEach(() => { process.env = { ...original }; });

test.each([undefined, '', 'true', 'p2', 'SOURCE', 'sub'])('flag value %s leaves links as stored', (value) => {
  if (value === undefined) delete process.env[FLAG]; else process.env[FLAG] = value;
  expect(withAffiliateTracking(TATA, 'sofa')).toBe(TATA);
});

test('uses the field the vCommission SubID Report groups by', () => {
  process.env[FLAG] = 'source';
  const out = withAffiliateTracking(TATA, 'sofa');
  expect(out).toBe(`${TATA}&source=sofa`);
  expect(withAffiliateTracking(out, 'another')).toBe(out);
});

describe('Tata CLiQ Facebook tag', () => {
  it('is kept unless the separate setting is exactly 1', () => {
    for (const value of ['', '0', 'true']) {
      process.env[CID_FLAG] = value;
      expect(withAffiliateTracking(TATA, 'sofa')).toContain(TAG);
    }
  });
  it('is removed on its own, leaving every other character', () => {
    process.env[CID_FLAG] = '1';
    delete process.env[FLAG];
    const out = withAffiliateTracking(TATA, 'sofa');
    expect(out).toBe(TATA.replace(TAG, ''));
    expect(new URL(out).searchParams.get('url')).toBe('https://www.tatacliq.com/sofa-3+2-seater/p-mp000000017547188');
    expect(withAffiliateTracking(out, 'sofa')).toBe(out);
    expect(inspectAffiliateUrl(out)).toMatchObject({ tracked: true, destinationOk: true, programId: '10240' });
  });
  it('combines with the sub-ID', () => {
    process.env[CID_FLAG] = '1';
    process.env[FLAG] = 'source';
    expect(withAffiliateTracking(TATA, 'sofa')).toBe(`${TATA.replace(TAG, '')}&source=sofa`);
  });
  it.each([
    ['another tag', TATA.replace('facebook', 'email')],
    ['extra parameters after the tag', `${TATA}%26size%3DM`],
    ['another campaign', TATA.replace('10240', '10999')],
    ['another store', TATA.replace('www.tatacliq.com', 'www.example.com')],
    ['a signed link', `${TATA}&sig=abc`],
    ['AJIO', AJIO],
  ])('leaves %s alone', (_name, raw) => {
    process.env[CID_FLAG] = '1';
    delete process.env[FLAG];
    expect(withAffiliateTracking(raw, 'sofa')).toBe(raw);
  });
});

test.each([TATA, AJIO])('appends the product id and changes nothing else', (raw) => {
  const out = withAffiliateTracking(raw, 'sofa');
  expect(out).toBe(`${raw}&p1=sofa`);
  expect(new URL(out).searchParams.get('url')).toBe(new URL(raw).searchParams.get('url'));
  expect(withAffiliateTracking(out, 'another')).toBe(out);
  expect(safeOutboundUrl(out)).toBe(out);
  expect(inspectAffiliateUrl(out)).toMatchObject({ network: 'vcommission', tracked: true });
});

test.each([
  ['existing sub-ID', `${TATA}&p1=mine`],
  ['empty sub-ID', `${TATA}&p1=`],
  ['signature', `${TATA}&sig=abc`],
  ['other sub-ID field', `${TATA}&source=site`],
  ['duplicate campaign', `${TATA}&campaign_id=1`],
  ['duplicate destination', `${TATA}&url=https%3A%2F%2Fexample.com`],
  ['missing publisher', TATA.replace('&pub_id=134252', '')],
  ['non-numeric publisher', TATA.replace('134252', 'x')],
  ['http', TATA.replace('https://track', 'http://track')],
  ['other path', TATA.replace('/click?', '/t/abc?')],
  ['lookalike host', TATA.replace('track.vcommission.com', 'track.vcommission.com.evil.test')],
  ['fragment', `${TATA}#x`],
  ['unsafe destination', 'https://track.vcommission.com/click?campaign_id=1&pub_id=1&url=javascript%3Aalert(1)'],
  ['placeholder destination', 'https://track.vcommission.com/click?campaign_id=1&pub_id=1&url=null'],
  ['malformed', 'not a url'],
])('fails closed: %s', (_name, raw) => {
  expect(withAffiliateTracking(raw, 'sofa')).toBe(raw);
});

test('an invalid slug adds nothing', () => {
  for (const slug of ['', 'a b', 'x&url=evil', 'name@example.com']) expect(withAffiliateTracking(TATA, slug)).toBe(TATA);
});

test('products sharing a long prefix keep separate ids and both reconcile', () => {
  const stem = 'a-very-long-product-name-that-carries-on-well-past-the-old-limit-of-sixty-four-characters';
  const [one, two] = [`${stem}-red`, `${stem}-blue`];
  const ids = [one, two].map((slug) => new URL(withAffiliateTracking(TATA, slug)).searchParams.get('p1')!);
  expect(ids).toEqual([publicFunnelId(one), publicFunnelId(two)]);
  expect(new Set(ids).size).toBe(2);
  ids.forEach((id) => expect(id).toMatch(/^[a-z0-9-]{1,80}$/));
  const row = (transaction_id: string, product_slug: string) => ({
    network: 'vcommission', transaction_id, status: 'approved', commission: '10.00', currency: 'INR', product_slug,
  });
  const report = reconcile([row('1', ids[0]), row('2', two), row('3', one.slice(0, 64))], [one, two]);
  expect(report.byProduct.get(one)).toEqual(['INR 10.00']);
  expect(report.byProduct.get(two)).toEqual(['INR 10.00']);
  expect(report.unmatched).toBe(1);
});

test('comparison buttons get the id and stay India-routed', () => {
  const shop = comparisonDestination({ slug: 'sofa', india_active: 1, india_affiliate_url: TATA });
  expect(shop).toEqual({ href: `${TATA}&p1=sofa`, store: 'in', destination_type: 'india' });
});

test('every outbound surface goes through the shared helper', () => {
  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
  for (const file of ['src/components/public/DestinationSelector.tsx', 'src/app/go/[slug]/route.ts', 'src/lib/retailer-destination.ts', 'src/lib/agent-markdown.ts']) {
    expect(read(file)).toMatch(/withAffiliateTracking\(/);
  }
});
