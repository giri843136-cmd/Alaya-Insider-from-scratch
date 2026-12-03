/**
 * ADMITAD → ALAYA BRIDGE (owner, 2026-12-02).
 *
 * Approved for AliExpress WW in Admitad, the owner asked how products get onto
 * the site. The feed cannot be imported as it arrives: different column names,
 * its own category ids, CDN image URLs, and — the part that matters most — no
 * editorial content at all. These guards pin the conversion AND the refusal
 * rules, because a bridge that quietly hot-links a listing image or invents a
 * category would be worse than no bridge.
 *
 * The last test is the one that counts: the converter's output is fed straight
 * into the site's real importer, and must come back with zero row errors.
 */
import { parseImportCsv } from '@/lib/product-import';
import {
  convertFeed,
  parseFeed,
  describeMapping,
  sniffDelimiter,
  stripHtml,
  shorten,
  parseSpecPairs,
  clampName,
  isDeeplink,
  slugifyName,
  buildDeeplink,
  toSiteCsv,
  toImageReviewCsv,
  SITE_COLUMNS,
  SITE_COLUMNS_WITH_IMAGES,
  looksLikeXml,
  parseXmlFeed,
  decodeEntities,
} from '@/lib/admitad-feed';

const FEED = `name;vendor;categoryId;price;currencyId;picture;url;description;param;rating;reviews
"Kitchen Spatula Set; 6 Pieces";KitchenPro;12001;8.99;USD;"https://ae01.alicdn.com/kf/S1.jpg,https://ae01.alicdn.com/kf/S2.jpg";"https://ad.admitad.com/g/abc/?ulp=x";"<p>Heat-resistant
silicone spatulas.</p>";"Material=Silicone;Colour=Red";4.7;1832
"Floral Summer Dress";Dressy;12002;14.50;USD;"https://ae01.alicdn.com/kf/S3.jpg";"https://www.aliexpress.com/item/2.html";"<p>Light dress.</p>";Material=Polyester;4.2;512
No Link Widget;Acme;12003;5.00;USD;https://ae01.alicdn.com/kf/S4.jpg;;nothing;Material=Wood;;
`;

const parse = (text = FEED) => convertFeed(parseFeed(text), {
  department: 'Home & Kitchen',
  category: 'Storage & Organisation',
});

describe('reading a feed', () => {
  test('the delimiter is sniffed — Admitad ships comma, semicolon or tab', () => {
    expect(sniffDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(sniffDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(sniffDelimiter('a\tb\tc')).toBe('\t');
  });

  test('quoted cells survive: embedded delimiter, newline and doubled quotes', () => {
    const feed = parseFeed('name;description\n"Set; 6";"line one\nline ""two"""\n');
    expect(feed.rows[0].name).toBe('Set; 6');
    expect(feed.rows[0].description).toBe('line one\nline "two"');
  });

  test('a byte-order mark does not become part of the first column name', () => {
    expect(parseFeed('\uFEFFname,url\nA,https://x.example/1').header[0]).toBe('name');
  });

  test('the run report names which real column fed each site field', () => {
    const mapping = describeMapping(parseFeed(FEED).header);
    expect(mapping.name).toBe('name');
    expect(mapping.brand).toBe('vendor');
    expect(mapping.currency).toBe('currencyid');
    expect(mapping.category).toBe('categoryid');
    expect(mapping.pictures ?? mapping.picture).toBe('picture');
  });
});

describe('shaping a cell', () => {
  test('html is stripped, entities decoded, blocks become newlines', () => {
    expect(stripHtml('<p>Silk &amp; cotton</p><p>Second</p>')).toBe('Silk & cotton\nSecond');
    expect(stripHtml('<p>a</p>')).toBe('a');
    expect(stripHtml('<script>alert(1)</script>Text')).toBe('Text');
  });

  test('a description is cut at a sentence, never mid-word', () => {
    const text = 'One short sentence. ' + 'word '.repeat(200);
    const cut = shorten(text, 60);
    expect(cut.endsWith('.')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(60);
  });

  test('specifications are rebuilt in the importer’s own format', () => {
    expect(parseSpecPairs('Material=Silicone;Colour=Red')).toBe('Material: Silicone|Colour: Red');
    expect(parseSpecPairs('Material: Silk|Colour: Red')).toBe('Material: Silk|Colour: Red');
    expect(parseSpecPairs('')).toBe('');
  });

  test('a 240-character feed title is truncated at a word boundary', () => {
    const long = 'Super '.repeat(60);
    const name = clampName(long);
    expect(name.length).toBeLessThanOrEqual(200);
    expect(name.endsWith('Super')).toBe(true);
  });

  test('only a deeplink counts as a link that pays', () => {
    expect(isDeeplink('https://ad.admitad.com/g/abc/?ulp=x')).toBe(true);
    expect(isDeeplink('https://www.aliexpress.com/item/2.html')).toBe(false);
    expect(isDeeplink('https://aliexpress.com/item/2.html')).toBe(false);
    expect(isDeeplink('not a url')).toBe(false);
  });

  test('slugs are url-safe and never start or end with a dash', () => {
    expect(slugifyName("4471 Women's Summer Dress, Floral")).toBe('4471-women-s-summer-dress-floral');
    expect(slugifyName('  — Café  Crema —  ')).toBe('cafe-crema');
  });
});

describe('making a feed link pay (the owner’s deeplink base)', () => {
  const BASE = 'https://rzekl.com/g/1e8d11449455b15ccae616525dc3e8/';
  const RAW = 'https://www.aliexpress.com/item/1005006.html';

  test('a raw store page is wrapped into the deeplink base', () => {
    const out = buildDeeplink(RAW, BASE);
    expect(out).toBe(`${BASE}?ulp=${encodeURIComponent(RAW)}`);
    expect(out).toContain('%3A%2F%2F');
  });

  test('a placeholder template is substituted instead of appended', () => {
    const out = buildDeeplink(RAW, 'https://rzekl.com/g/abc/?subid=site&ulp={url}');
    expect(out).toBe(`https://rzekl.com/g/abc/?subid=site&ulp=${encodeURIComponent(RAW)}`);
  });

  test('a base that already has a query gets an ampersand, not a second question mark', () => {
    expect(buildDeeplink(RAW, 'https://rzekl.com/g/abc/?sub=1')).toContain('&ulp=');
  });

  test('a link that is already a network deeplink is left exactly as it is', () => {
    const already = 'https://ad.admitad.com/g/abc123/?ulp=x';
    expect(buildDeeplink(already, BASE)).toBe(already);
  });

  test('a template that is not an absolute http(s) URL is ignored, never guessed', () => {
    expect(buildDeeplink(RAW, 'rzekl.com/g/abc')).toBe(RAW);
    expect(buildDeeplink(RAW, '')).toBe(RAW);
    expect(buildDeeplink('', BASE)).toBe('');
  });

  test('converting with the template leaves NO link that earns nothing', () => {
    const result = convertFeed(parseFeed(FEED), {
      category: 'Storage & Organisation',
      deeplinkTemplate: BASE,
    });
    expect(result.linkWarnings).toHaveLength(0);
    // Every destination is now a paying link — the one that was already a
    // network deeplink is untouched, the raw store page is wrapped.
    for (const row of result.rows) {
      expect(isDeeplink(row.global_affiliate_url)).toBe(true);
    }
    const wrapped = result.rows.find((r) => r.name === 'Floral Summer Dress');
    expect(wrapped?.global_affiliate_url.startsWith(BASE)).toBe(true);
  });
});

describe('converting a feed', () => {
  test('a row carries the site’s fields and lands as a draft', () => {
    const row = parse().rows[0];
    expect(row.name).toBe('Kitchen Spatula Set; 6 Pieces');
    expect(row.slug).toBe('kitchen-spatula-set-6-pieces');
    expect(row.status).toBe('draft');
    expect(row.department).toBe('Home & Kitchen');
    expect(row.category).toBe('Storage & Organisation');
    expect(row.global_store_label).toBe('AliExpress');
    expect(row.global_affiliate_network).toBe('Admitad');
    expect(row.global_cta_label).toBe('Shop on AliExpress');
    expect(row.current_price).toBe('8.99');
    expect(row.currency).toBe('USD');
  });

  test('NO image URL from the feed is ever stored', () => {
    const row = parse().rows[0];
    expect('primary_image' in row).toBe(false);
    expect('image_source' in row).toBe(false);
    expect(JSON.stringify(row)).not.toContain('alicdn.com');
  });

  test('the image URLs are collected for the operator instead', () => {
    const { imagesToReview } = parse();
    expect(imagesToReview[0].urls).toEqual([
      'https://ae01.alicdn.com/kf/S1.jpg',
      'https://ae01.alicdn.com/kf/S2.jpg',
    ]);
  });

  test('alt text is never invented and evidence is only what the feed says', () => {
    const [first, second] = parse().rows;
    expect(first.rating).toBe('4.7');
    expect(first.review_count).toBe('1832');
    expect(second.rating).toBe('4.2');
    expect('image_source' in first).toBe(false);
  });

  test('a row with no link is refused, and says why', () => {
    const result = parse();
    expect(result.skipped).toEqual([{ line: 4, name: 'No Link Widget', reason: 'no affiliate link' }]);
  });

  test('a raw store page imports but is named, because it earns nothing', () => {
    const result = parse();
    expect(result.linkWarnings).toHaveLength(1);
    expect(result.linkWarnings[0].name).toBe('Floral Summer Dress');
    expect(result.linkWarnings[0].url).toContain('aliexpress.com');
  });

  test('the brands a feed names are listed, so a new one is never a surprise', () => {
    // The importer creates a missing brand from the owner's own file and
    // reports it back (src/lib/import-apply.ts ensureBrand); it never creates
    // a category. Listing them here keeps the two rules distinct.
    expect(parse().brands).toEqual(['Acme', 'Dressy', 'KitchenPro']);
  });

  /**
   * Two rows with the same title are a refusal waiting to happen: the importer
   * refuses the second product whose normalised title already exists. The
   * converter resolves it with a fact the feed supplied — the colour — and
   * otherwise drops the later row as a duplicate listing. Both outcomes are
   * reported; neither is silent.
   */
  test('identical titles with no distinguishing colour: the later row is skipped', () => {
    const feed = parseFeed('name;url\nSame Lamp;https://ad.admitad.com/g/1\nSame Lamp;https://ad.admitad.com/g/2\n');
    const { rows, skipped, renamedTitles } = convertFeed(feed, { category: 'Lighting' });
    expect(rows).toHaveLength(1);
    expect(rows[0].slug).toBe('same-lamp');
    expect(renamedTitles).toEqual([]);
    expect(skipped).toEqual([
      { line: 3, name: 'Same Lamp', reason: 'duplicate listing — same title, colour and sizes as an earlier row' },
    ]);
  });

  test('identical titles that differ by colour are kept, and the name says which', () => {
    const feed = parseFeed(
      'name;url;param\nRibbed Tee;https://ad.admitad.com/g/1;Color=white|Size=S,M\n'
      + 'Ribbed Tee;https://ad.admitad.com/g/2;Color=blue|Size=S,M\n',
    );
    const { rows, skipped, renamedTitles } = convertFeed(feed, { category: 'Tops' });
    expect(skipped).toEqual([]);
    expect(rows.map((r) => r.name)).toEqual(['Ribbed Tee', 'Ribbed Tee — Blue']);
    expect(rows.map((r) => r.slug)).toEqual(['ribbed-tee', 'ribbed-tee-blue']);
    expect(renamedTitles).toEqual([{ line: 3, from: 'Ribbed Tee', to: 'Ribbed Tee — Blue', why: 'colour Blue' }]);
    // the colour is still in the specification pairs, unchanged
    expect(rows[1].specifications).toBe('Color: blue|Size: S,M');
  });

  test('a mapping file can place rows the operator did not place by hand', () => {
    const feed = parseFeed('name;url;category\nA;https://ad.admitad.com/g/1;12001\nB;https://ad.admitad.com/g/2;99999\n');
    const { rows, skipped } = convertFeed(feed, {
      category: 'Fallback',
      categoryMap: { '12001': 'Home & Kitchen>Storage & Organisation>Baskets' },
    });
    expect(rows[0].department).toBe('Home & Kitchen');
    expect(rows[0].subcategory).toBe('Baskets');
    expect(rows[1].category).toBe('Fallback');
    expect(skipped).toHaveLength(0);
  });

  test('a row with no placement at all is refused rather than guessed', () => {
    const feed = parseFeed('name;url\nA;https://ad.admitad.com/g/1\n');
    const { rows, skipped } = convertFeed(feed, { category: '' });
    expect(rows).toHaveLength(0);
    expect(skipped[0].reason).toContain('no placement');
  });

  test('--limit stops at N rows so a 10k feed cannot be imported wholesale', () => {
    expect(parse().stats.written).toBe(2);
    const limited = convertFeed(parseFeed(FEED), { category: 'Storage & Organisation', limit: 1 });
    expect(limited.stats.written).toBe(1);
  });

  test('a missing link is kept only when the operator asks for it', () => {
    const feed = parseFeed('name;url\nA;\n');
    expect(convertFeed(feed, { category: 'X' }).rows).toHaveLength(0);
    expect(convertFeed(feed, { category: 'X', allowNoLink: true }).rows).toHaveLength(1);
  });
});

describe('writing the file', () => {
  test('the header is the site’s columns, store label included', () => {
    const header = toSiteCsv([]).trim();
    expect(header.split(',')).toContain('global_store_label');
    expect(header.split(',')).toContain('global_affiliate_url');
    expect(SITE_COLUMNS).not.toContain('primary_image');
  });

  test('quotes, commas and newlines are escaped for a spreadsheet', () => {
    const csv = toSiteCsv([{ name: 'Set, 6 "pieces"', slug: 's', category: 'C' } as never]);
    expect(csv).toContain('"Set, 6 ""pieces"""');
  });

  test('the image review sheet is one row per product, urls pipe-separated', () => {
    const csv = toImageReviewCsv(parse().imagesToReview);
    expect(csv.split('\n')[0]).toBe('slug,name,image_urls');
    expect(csv).toContain('https://ae01.alicdn.com/kf/S1.jpg|https://ae01.alicdn.com/kf/S2.jpg');
  });

  /**
   * END TO END — the point of the whole file.
   */
  test('the converted file is accepted by the site’s own importer', () => {
    const result = parse();
    const csv = toSiteCsv(result.rows);
    const imported = parseImportCsv(csv);

    expect(imported.rows).toHaveLength(result.rows.length);
    for (const row of imported.rows) {
      expect(row.errors).toEqual([]);
    }
    expect(imported.unknownColumns).toEqual([]);
    expect(imported.rows[0].global_store_label).toBe('AliExpress');
    expect(imported.rows[0].status).toBe('draft');
    expect(imported.rows[0].primary_image).toBe('');
  });
});

/**
 * XML FEEDS (owner, 2026-12-03).
 *
 * The owner's ChicMe WW export link ends `&format=xml&feed_id=25178`, so the
 * converter has to read Admitad's marketplace XML as well as CSV. These guards
 * pin that the XML path lands in exactly the same Record<string,string> the CSV
 * path produces — same aliases, same link rule, same image rule — because two
 * parsers that drift would mean two sets of promises.
 */
describe('Admitad XML feeds', () => {
  const CHICME_XML = `<?xml version="1.0" encoding="UTF-8"?>
<products>
  <product>
    <id>900123</id>
    <name>ChicMe <![CDATA[Floral Wrap Midi Dress & Belt]]></name>
    <vendor>ChicMe</vendor>
    <description><![CDATA[<p>Soft floral wrap dress.</p><ul><li>V-neck</li></ul>]]></description>
    <price>24.99</price>
    <oldprice>39.99</oldprice>
    <currencyId>USD</currencyId>
    <url>https://www.chicme.com/product/900123</url>
    <picture>https://cdn.chicme.com/900123-1.jpg</picture>
    <picture>https://cdn.chicme.com/900123-2.jpg</picture>
    <categories>
      <category><name>Women > Dresses</name></category>
    </categories>
    <param name="Color">Floral</param>
    <param name="Size">M, L, XL</param>
  </product>
  <product>
    <id>900124</id>
    <name>Ribbed Knit Bodycon Dress</name>
    <vendor>ChicMe</vendor>
    <price>19.5</price>
    <currencyId>USD</currencyId>
    <url>https://www.chicme.com/product/900124</url>
  </product>
</products>`;

  test('an XML feed is detected, a CSV is not', () => {
    expect(looksLikeXml(CHICME_XML)).toBe(true);
    expect(looksLikeXml('name,url\nDress,https://x')).toBe(false);
    expect(looksLikeXml('')).toBe(false);
  });

  test('parseFeed routes XML to the XML reader without a delimiter hint', () => {
    const feed = parseFeed(CHICME_XML);
    expect(feed.delimiter).toBe('xml');
    expect(feed.rows).toHaveLength(2);
    expect(feed.header).toContain('name');
    expect(feed.header).toContain('url');
  });

  test('CDATA, entities and nested tags are decoded, not leaked', () => {
    expect(decodeEntities('A &amp; B &lt;c&gt; &#8217; &#x27;s')).toBe("A & B <c> ’ 's");
    const feed = parseFeed(CHICME_XML);
    const row = feed.rows[0];
    expect(row.name).toBe('ChicMe Floral Wrap Midi Dress & Belt');
    // The raw value keeps the supplier's HTML, exactly as the CSV path does;
    // stripping it is convertFeed's job (stripHtml → short_description).
    expect(row.description).toContain('Soft floral wrap dress.');
    expect(row.description).toContain('V-neck');
    const converted = convertFeed(feed, { category: 'Dresses', limit: 1 });
    expect(converted.rows[0].short_description).not.toContain('<');
  });

  test('repeated <picture> tags become one pipe-separated list', () => {
    const feed = parseFeed(CHICME_XML);
    expect(feed.rows[0].picture).toBe(
      'https://cdn.chicme.com/900123-1.jpg|https://cdn.chicme.com/900123-2.jpg',
    );
  });

  test('nested <categories><category> feeds the site’s `category` alias', () => {
    const feed = parseFeed(CHICME_XML);
    expect(feed.rows[0].category).toBe('Women > Dresses');
    const mapping = describeMapping(feed.header);
    expect(mapping.category).toBe('category');
  });

  test('<param name> becomes the specification pairs the site expects', () => {
    const feed = parseFeed(CHICME_XML);
    expect(feed.rows[0].param).toBe('Color: Floral | Size: M, L, XL');
    expect(parseSpecPairs(feed.rows[0].param)).toBe('Color: Floral|Size: M, L, XL');
  });

  test('the XML path obeys the same link, image and draft rules', () => {
    const feed = parseFeed(CHICME_XML);
    const result = convertFeed(feed, {
      department: 'Fashion',
      category: 'Dresses',
      storeLabel: 'ChicMe',
      ctaLabel: 'Shop on ChicMe',
      deeplinkTemplate: 'https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/',
      limit: 10,
    });

    expect(result.rows).toHaveLength(2);
    expect(result.skipped).toHaveLength(0);
    expect(result.linkWarnings).toHaveLength(0);
    for (const row of result.rows) {
      expect(isDeeplink(row.global_affiliate_url)).toBe(true);
      expect(row.global_affiliate_url.startsWith('https://rzekl.com/g/gf807z8tar')).toBe(true);
      expect(row.global_affiliate_url).toContain('ulp=');
      expect(row.global_store_label).toBe('ChicMe');
      expect(row.global_cta_label).toBe('Shop on ChicMe');
      expect(row.status).toBe('draft');
      expect(row).not.toHaveProperty('primary_image');
    }
    expect(result.brands).toEqual(['ChicMe']);
    expect(result.imagesToReview[0].urls).toHaveLength(2);
  });

  test('the XML path’s output is accepted by the site’s own importer', () => {
    const result = convertFeed(parseFeed(CHICME_XML), {
      department: 'Fashion',
      category: 'Dresses',
      storeLabel: 'ChicMe',
      deeplinkTemplate: 'https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/',
    });
    const imported = parseImportCsv(toSiteCsv(result.rows));
    expect(imported.rows).toHaveLength(2);
    for (const row of imported.rows) expect(row.errors).toEqual([]);
    expect(imported.rows[0].primary_image).toBe('');
    expect(imported.rows[0].global_store_label).toBe('ChicMe');
  });

  test('malformed or empty XML yields no rows instead of throwing', () => {
    expect(() => parseFeed('<products>')).not.toThrow();
    expect(parseFeed('<products>').rows).toHaveLength(0);
    expect(parseFeed('<products><product><name>Half a row').rows).toHaveLength(0);
    expect(parseFeed('<products></products>').rows).toHaveLength(0);
  });
});

/**
 * YML / YANDEX-MARKET FEEDS (owner's real ChicMe file, 2026-12-03).
 *
 * The owner uploaded the actual export: `main-es_products_20261203_191747.xml`,
 * 3.1 MB, root `<yml_catalog>`, offers under `<offers>`, a shop-level category
 * dictionary and only a hash id on each offer. These guards pin the three
 * things that shape depends on, because getting any of them wrong would import
 * 2,000 products into the wrong place:
 *
 *   1. a hash `categoryId` must become the dictionary's NAME, or `--map` keys
 *      are unreadable and placement is a guess;
 *   2. `<offer available="false">` must not be imported as a live product;
 *   3. the feed's own `url` is already a deeplink carrying `f_id=25178`, so it
 *      must pass through untouched and need no `--deeplink-template`.
 */
describe('ChicMe YML feed (yml_catalog / offers)', () => {
  const YML = `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE yml_catalog SYSTEM "shops.dtd">
<yml_catalog date="03 Dec 2026 11:32:51">
  <shop>
    <categories>
      <category id="347cf3d17a">Jeans</category>
      <category id="152406fa2d">T-shirt &amp; Tees</category>
    </categories>
    <currencies><currency id="EUR" rate="1"/></currencies>
    <offers>
      <offer id="10314925047865" available="true">
        <categoryId>152406fa2d</categoryId>
        <currencyId>EUR</currencyId>
        <description>FABRIC - Soft Stretch Knit: 90% polyester, 10% elastane.</description>
        <name>Women's Floral Print Long Sleeve Top</name>
        <param name="Color">Multicolor</param>
        <param name="Size">S,XL,L,XXL,M</param>
        <picture>https://cdn.shopify.com/s/files/1/0748/9457/3625/files/tee.jpg?v=1</picture>
        <price>18.0</price>
        <url>https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/?f_id=25178&amp;ulp=https%3A%2F%2Fwww.chicme.com%2Fproducts%2Ftee</url>
        <vendor>chicme</vendor>
      </offer>
      <offer id="10314929963065" available="false">
        <categoryId>347cf3d17a</categoryId>
        <currencyId>EUR</currencyId>
        <name>Sold out jeans</name>
        <price>30.0</price>
        <url>https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/?f_id=25178&amp;ulp=https%3A%2F%2Fwww.chicme.com%2Fproducts%2Fjeans</url>
        <vendor>chicme</vendor>
      </offer>
    </offers>
  </shop>
</yml_catalog>`;

  test('yml_catalog is recognised, and the category dictionary is kept', () => {
    expect(looksLikeXml(YML)).toBe(true);
    const feed = parseFeed(YML);
    expect(feed.delimiter).toBe('xml');
    expect(feed.rows).toHaveLength(2);
    expect(feed.categories).toEqual([
      { id: '347cf3d17a', name: 'Jeans' },
      { id: '152406fa2d', name: 'T-shirt & Tees' },
    ]);
  });

  test('a hash categoryId is resolved to the dictionary name', () => {
    const feed = parseFeed(YML);
    expect(feed.rows[0].category).toBe('T-shirt & Tees');
    expect(feed.rows[0].categoryid).toBe('152406fa2d');
    expect(feed.rows[1].category).toBe('Jeans');
  });

  test('the feed\'s own deeplink is passed through, f_id and all', () => {
    const feed = parseFeed(YML);
    const url = feed.rows[0].url;
    expect(url.startsWith('https://rzekl.com/g/gf807z8tar')).toBe(true);
    expect(url).toContain('f_id=25178');
    expect(buildDeeplink(url, undefined)).toBe(url);
    expect(buildDeeplink(url, 'https://rzekl.com/g/other/')).toBe(url);
  });

  test('available="false" is skipped, not imported as a live product', () => {
    const result = convertFeed(parseFeed(YML), {
      department: 'Fashion',
      category: 'Dresses',
      brand: 'ChicMe',
      storeLabel: 'ChicMe',
      ctaLabel: 'Shop on ChicMe',
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].name).toBe("Women's Floral Print Long Sleeve Top");
    expect(result.skipped).toEqual([
      { line: 3, name: 'Sold out jeans', reason: 'unavailable at the source' },
    ]);
    expect(result.linkWarnings).toEqual([]);
  });

  test('--brand overrides the feed\'s lower-case vendor, and EUR survives', () => {
    const result = convertFeed(parseFeed(YML), {
      department: 'Fashion',
      category: 'Dresses',
      brand: 'ChicMe',
      storeLabel: 'ChicMe',
    });
    expect(result.rows[0].brand).toBe('ChicMe');
    expect(result.brands).toEqual(['ChicMe']);
    expect(result.rows[0].currency).toBe('EUR');
    expect(result.rows[0].status).toBe('draft');
    expect(result.rows[0].specifications).toBe('Color: Multicolor|Size: S,XL,L,XXL,M');
    expect(result.imagesToReview[0].urls[0]).toContain('cdn.shopify.com');
  });

  test('a YML feed produces a file the site\'s importer accepts', () => {
    const result = convertFeed(parseFeed(YML), {
      department: 'Fashion',
      category: 'Dresses',
      brand: 'ChicMe',
      storeLabel: 'ChicMe',
      ctaLabel: 'Shop on ChicMe',
    });
    const imported = parseImportCsv(toSiteCsv(result.rows));
    expect(imported.rows).toHaveLength(1);
    expect(imported.rows[0].errors).toEqual([]);
    expect(imported.rows[0].global_store_label).toBe('ChicMe');
    expect(imported.rows[0].primary_image).toBe('');
  });
});

/**
 * SUPPLIER IMAGES ON PERMISSION (owner, 2026-12-03).
 *
 * "you can use real images we have permission from this brand." The rule that a
 * product image is a file on this site does not move — what changes is that the
 * feed URL becomes a SOURCE the importer copies from, with the permission
 * recorded on the same row. Without the explicit option, nothing changes: no
 * image column is emitted at all.
 */
describe('supplier images, with the brand’s permission', () => {
  const FEED = parseFeed(
    'name;url;vendor;picture;param\n'
    + 'Striped Tee;https://ad.admitad.com/g/1;ChicMe;https://cdn.shopify.com/x/tee.jpg;Color=white|Size=S,M\n',
  );

  test('by default no image column exists, so nothing can be hot-linked', () => {
    const row = convertFeed(FEED, { category: 'Tops' }).rows[0];
    expect(row).not.toHaveProperty('primary_image');
    expect(row).not.toHaveProperty('image_source');
    expect(SITE_COLUMNS).not.toContain('primary_image');
  });

  test('with supplierImages the row carries the source URL and the permission', () => {
    const row = convertFeed(FEED, { category: 'Tops', supplierImages: true }).rows[0];
    expect(row.primary_image).toBe('https://cdn.shopify.com/x/tee.jpg');
    expect(row.image_source).toBe('supplier-permissioned');
    expect(SITE_COLUMNS_WITH_IMAGES).toContain('primary_image');
    expect(toSiteCsv([row], SITE_COLUMNS_WITH_IMAGES).split('\n')[0]).toContain('primary_image,image_source');
  });

  test('the supplier URL is only a source: the image sheet still lists it', () => {
    const result = convertFeed(FEED, { category: 'Tops', supplierImages: true });
    expect(result.imagesToReview).toHaveLength(1);
    expect(result.imagesToReview[0].urls).toEqual(['https://cdn.shopify.com/x/tee.jpg']);
  });
});
