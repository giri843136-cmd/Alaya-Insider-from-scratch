/**
 * A VALIDATION MUST NOT MEAN "MATCHES THE ONE CAMPAIGN I HAVE SEEN".
 *
 * scripts/vcommission-feed-to-import.py required every product_id to start with
 * "MP" — Myntra's form, campaign 10240. Ajio (campaign 10364) mints IDs like
 * "700343094_yellow", so the real Ajio feed converted to nothing:
 *
 *     feed: 0 distinct products (92 corrupt rows, 0 extra rows)
 *
 * 92 rows, all well-formed, all thrown away, and the report blamed the feed. The
 * owner's own committed file is that feed — data/imports/ajio-10364/
 * source-feed-ajio.csv — which is why the gate cost nothing visible until
 * someone tried to run it.
 *
 * The gate is now a contract (a plausible supplier id) rather than a prefix, and
 * this pins both forms so neither campaign can be silently zeroed again.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolvePython3 } from '../../../testing/find-python';

const SCRIPT = path.join(process.cwd(), 'scripts/vcommission-feed-to-import.py');
const PYTHON = resolvePython3();

/** Run the converter against a tiny feed and read its one-line summary. */
function convert(ids: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'supplier-id-'));
  const feed = path.join(dir, 'feed.csv');
  const out = path.join(dir, 'out.csv');
  const header =
    'product_id,name,description,image_url,url,price,brand,product_type,google_product_category,color,size,gender,availability,campaign_id\n';
  const rows = ids
    .map(
      (id, i) =>
        `${id},Item ${i},A description,https://example.com/i${i}.jpg,https://example.com/p/${id},100,Brand,Women > Western Wear > Dresses,2271,Black,M,female,in stock,10364\n`,
    )
    .join('');
  fs.writeFileSync(feed, header + rows);
  return execFileSync(PYTHON, [SCRIPT, feed, out], { encoding: 'utf8' });
}

describe('the supplier-id gate accepts a real feed, not one campaign', () => {
  it('accepts Ajio ids (vendor number + variant)', () => {
    const summary = convert(['700343094_yellow', '700248482_black']);
    expect(summary).toContain('2 distinct products');
    expect(summary).not.toContain('2 corrupt rows');
  });

  it('still accepts Myntra ids', () => {
    const summary = convert(['MP00000000123456', 'MP00000000654321']);
    expect(summary).toContain('2 distinct products');
  });

  it('mixed campaigns in one feed both parse', () => {
    const summary = convert(['MP00000000123456', '700343094_yellow']);
    expect(summary).toContain('2 distinct products');
  });

  it('still refuses a row with no usable id', () => {
    // The gate must keep rejecting genuinely unusable ids, or the fix becomes a
    // blanket acceptance and a blank row imports as a product.
    const summary = convert(['', '   ']);
    expect(summary).toContain('0 distinct products');
    expect(summary).toContain('2 corrupt rows');
  });
});

it('routes Indian offers to their actual store and rejects uncertain feed rows', () => {
  const check = String.raw`
import sys, runpy
from urllib.parse import quote
m = runpy.run_path(sys.argv[1])
for campaign, store, host in [('10364','AJIO','ajio.com'), ('10240','Tata CLiQ','tatacliq.com')]:
    target = 'https://www.' + host + '/p/example'
    track = 'https://track.vcommission.com/click?campaign_id=' + campaign + '&pub_id=134252&url=' + quote(target, safe='')
    item = dict(campaign_id=campaign, name='Blue Dress', url=target, tracking_url=track,
                availability='in stock', image_url='https://example.com/a.jpg', price='1,450.50',
                product_type='Women > Western Wear > Dresses', google_product_category='Apparel & Accessories > Clothing > Dresses')
    def convert(**change):
        return next(m['build_rows']({'700343094_yellow':dict(item, **change)}))
    row, reason = convert()
    assert not reason and row['status'] == 'draft'
    assert row['india_store_label'] == store and row['india_affiliate_url'] == track
    assert row['global_active'] == 'no' and row['india_active'] == 'yes'
    assert row['current_price'] == '1450.50'
    for bad in [dict(price='-40'), dict(currency='USD'), dict(image_url=''), dict(availability='out of stock'),
                dict(url=target+'2'), dict(tracking_url=track.replace('134252','111111')),
                dict(tracking_url=track+'&pub_id=134252'), dict(tracking_url=''), dict(campaign_id='unknown')]:
        assert convert(**bad)[0] is None, bad
`;
  execFileSync(PYTHON, ['-c', check, SCRIPT]);
});
