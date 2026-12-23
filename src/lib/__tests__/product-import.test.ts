import { parseImportCsv, amazonUrl, splitCsvLine, IMPORT_COLUMNS, SAMPLE_CSV } from '@/lib/product-import';

describe('splitCsvLine', () => {
  it('handles quoted fields with commas', () => {
    expect(splitCsvLine('a,"b,c",d')).toEqual(['a', 'b,c', 'd']);
  });
  it('handles escaped quotes', () => {
    expect(splitCsvLine('"say ""hi""",x')).toEqual(['say "hi"', 'x']);
  });
  it('handles CRLF and trailing spaces', () => {
    expect(parseImportCsv('name,category\n  Foo,Bar  \r\n').rows[0].name).toBe('Foo');
  });
});

describe('parseImportCsv', () => {
  const header = 'name,category,brand,india_asin,us_asin,pros,tags,status';

  it('parses a valid row and builds amazon URLs', () => {
    const { rows } = parseImportCsv(`${header}\nKurti Set,Women,KurtiBrand,B0AAAA1111,B0BBBB2222,Comfy|Breathable,tag1|tag2,published`);
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r.errors).toEqual([]);
    expect(r.pros).toEqual(['Comfy', 'Breathable']);
    expect(r.tags).toEqual(['tag1', 'tag2']);
    expect(r.status).toBe('published');
    expect(amazonUrl('in', 'B0AAAA1111')).toBe('https://www.amazon.in/dp/B0AAAA1111?tag=alayainsider-21');
    expect(amazonUrl('com', 'B0AAAA1111')).toBe('https://www.amazon.com/dp/B0AAAA1111?tag=alayainsider-20');
  });

  it('flags rows missing required columns', () => {
    const { rows } = parseImportCsv(`${header}\n,,,B0AAAA1111,\n`);
    expect(rows[0].errors).toContain('missing name');
    // Category is auto-classified at apply time now, so a missing cell is
    // not a parse refusal.
    expect(rows[0].errors).not.toContain('missing category');
  });

  it('rejects malformed ASINs', () => {
    const { rows } = parseImportCsv(`${header}\nKurti,Women,,abc123,,`);
    expect(rows[0].errors.some(e => e.includes('india_asin'))).toBe(true);
  });

  it('requires at least one ASIN or affiliate destination', () => {
    const { rows } = parseImportCsv(`${header}\nKurti,Women,,\n`);
    expect(rows[0].errors).toContain('needs at least one ASIN or affiliate URL (Global, India, or US)');
  });

  it('parses the complete product editor contract, extracting marketplace ASINs from URLs', () => {
    const columns = [
      'name','slug','brand','category','subcategory','sku',
      'current_price','previous_price','currency','rating','review_count',
      'is_featured','is_trending','is_editors_pick','status',
      'short_description','why_we_recommend','best_for','benefits','specifications',
      'pros','cons','buying_advice','full_description',
      'test_period','reviewer_name','reviewer_date','test_method','verdict',
      'global_active','global_affiliate_url','global_affiliate_network','global_tracking_id','global_cta_label',
      'us_affiliate_url',
      'india_active','india_affiliate_url','india_affiliate_network','india_tracking_id','india_cta_label',
      'seo_title','seo_description','canonical_url','focus_keyword',
      'primary_image','image_source','gallery_images','thumbnail','image_alt',
    ];
    const values = [
      'Full Editor Product','full-editor-product','Test Brand','Electronics','Audio','CSV-001',
      '79.95','99.95','INR','4.7','123',
      'yes','no','true','ready',
      'Short description','Why we recommend it','Best for commuters','Fast charging;Compact body',
      'Material: Aluminum|Warranty: 2 years','Reliable|Compact','No wall charger included',
      'Use a 30W adapter','<p>Full <strong>HTML</strong> description.</p>',
      '4 weeks','Actual Reviewer','2026-11-20','Measured charging speed on two devices','A useful compact charger',
      'yes','https://partner.example/global/full-editor-product','Impact','global-123','Shop Globally',
      'https://www.amazon.com/dp/B0USASIN01?tag=sample-20',
      'yes','https://www.amazon.in/dp/B0INASIN01?tag=sample-21','Amazon Associates','india-123','Shop in India',
      'Full Editor Product review','Detailed product meta description','https://alayainsider.com/product/full-editor-product',
      'full editor product','/images/products/full-editor-product/main.webp','owner-generated',
      '/images/products/full-editor-product/side.webp|/images/products/full-editor-product/detail.webp',
      '/images/products/full-editor-product/thumb.webp','Front view of the product',
    ];
    const csvCell = (v: string) => /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const { rows, unknownColumns } = parseImportCsv(
      columns.map(csvCell).join(',') + '\n' + values.map(csvCell).join(',') + '\n',
    );
    expect(unknownColumns).toEqual([]);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row.errors).toEqual([]);
    expect(row.slug).toBe('full-editor-product');
    expect(row.subcategory).toBe('Audio');
    expect(row.sku).toBe('CSV-001');
    expect(row.current_price).toBe(79.95);
    expect(row.previous_price).toBe(99.95);
    expect(row.currency).toBe('INR');
    expect(row.rating).toBe(4.7);
    expect(row.review_count).toBe(123);
    expect(row.is_featured).toBe(true);
    expect(row.is_trending).toBe(false);
    expect(row.is_editors_pick).toBe(true);
    expect(row.status).toBe('ready');
    expect(row.benefits).toEqual(['Fast charging', 'Compact body']);
    expect(row.specifications).toEqual({ Material: 'Aluminum', Warranty: '2 years' });
    expect(row.pros).toEqual(['Reliable', 'Compact']);
    expect(row.cons).toEqual(['No wall charger included']);
    expect(row.full_description).toContain('<strong>HTML</strong>');
    expect(row.test_period).toBe('4 weeks');
    expect(row.reviewer_name).toBe('Actual Reviewer');
    expect(row.reviewer_date).toBe('2026-11-20');
    expect(row.test_method).toContain('Measured charging speed');
    expect(row.verdict).toBe('A useful compact charger');
    expect(row.global_active).toBe(true);
    expect(row.global_affiliate_url).toBe('https://partner.example/global/full-editor-product');
    expect(row.global_affiliate_network).toBe('Impact');
    expect(row.global_tracking_id).toBe('global-123');
    expect(row.global_cta_label).toBe('Shop Globally');
    expect(row.us_affiliate_url).toContain('amazon.com/dp/B0USASIN01');
    expect(row.india_affiliate_url).toContain('amazon.in/dp/B0INASIN01');
    expect(row.india_asin).toBe('B0INASIN01');
    expect(row.us_asin).toBe('B0USASIN01');
    expect(row.seo_title).toBe('Full Editor Product review');
    expect(row.canonical_url).toBe('https://alayainsider.com/product/full-editor-product');
    expect(row.focus_keyword).toBe('full editor product');
    expect(row.image_source).toBe('owner-generated');
    expect(row.gallery_images).toHaveLength(2);
    expect(row.thumbnail).toContain('/thumb.webp');
    expect(row.image_alt).toBe('Front view of the product');
  });

  it('allows a valid non-Amazon affiliate destination without inventing an ASIN', () => {
    const { rows } = parseImportCsv([
      'name,category,global_affiliate_url,global_affiliate_network',
      'Network Only Product,Electronics,https://partner.example/products/item-42,Impact',
    ].join('\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].global_affiliate_url).toBe('https://partner.example/products/item-42');
    expect(rows[0].global_affiliate_network).toBe('Impact');
    expect(rows[0].india_asin).toBeNull();
    expect(rows[0].us_asin).toBeNull();
  });

  it('refuses untrusted product image URLs, and DROPS a non-Amazon US link instead of the row', () => {
    // Contract change, owner decision 2026-11-29: one wrong marketplace cell is
    // not a reason to lose the product. The field is left out and named; the row
    // imports on its other links. The image rule is unchanged — a listing CDN is
    // still a refusal, because the product would carry someone else's image.
    const csv = [
      'name,category,primary_image,image_source,us_affiliate_url,global_affiliate_url',
      'Invalid Image Product,Electronics,https://images.example/listing.jpg,owner-generated,https://shop.example/product,https://partner.example/click',
    ].join('\n');
    const { rows } = parseImportCsv(csv);
    expect(rows[0].errors.join(' ')).toMatch(/primary_image.*external absolute URL/i);
    expect(rows[0].errors.join(' ')).not.toMatch(/us_affiliate_url must be an Amazon\.com URL/i);
    expect(rows[0].warnings.join(' ')).toMatch(/us_affiliate_url .* is not an Amazon\.com URL/i);
    expect(rows[0].us_affiliate_url).toBe('');
  });

  it('keeps a valid Amazon.com US link untouched (no warning)', () => {
    const csv = [
      'name,category,asin,us_affiliate_url',
      'Fine Product,Electronics,B07K2SWBB6,https://www.amazon.com/dp/B07K2SWBB6?tag=alaya-20',
    ].join('\n');
    const { rows } = parseImportCsv(csv);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].us_affiliate_url).toContain('amazon.com/dp/B07K2SWBB6');
    expect(rows[0].warnings.join(' ')).not.toMatch(/us_affiliate_url/);
  });

  it('drops an over-long prose field but keeps the product, naming the field', () => {
    const long = 'a'.repeat(1897);
    const csv = ['name,category,asin,why_we_recommend', `Long Copy Product,Electronics,B07K2SWBB7,${long}`].join('\n');
    const { rows } = parseImportCsv(csv);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].why_we_recommend).toBe('');
    expect(rows[0].warnings.join(' ')).toMatch(/why_we_recommend is 1897 characters \(limit 1000\) — it was left out/);
  });

  it('keeps quoted multiline Full Description HTML inside one product row', () => {
    const csv = [
      'name,category,asin,full_description',
      'Multiline HTML Product,Electronics,B0MULTI001,"<p>First paragraph.</p>',
      '<p>Second paragraph with <strong>markup</strong>.</p>"',
    ].join('\n');
    const { rows } = parseImportCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].line).toBe(2);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].full_description).toBe(
      '<p>First paragraph.</p>\n<p>Second paragraph with <strong>markup</strong>.</p>',
    );
  });

  it('refuses an unterminated quoted CSV cell with a row-level explanation', () => {
    const { rows } = parseImportCsv([
      'name,category,asin,full_description',
      'Broken HTML Product,Electronics,B0MULTI001,"<p>Never closed',
    ].join('\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0].errors.join(' ')).toMatch(/unterminated quoted cell/i);
  });

  it('normalises ASINs to upper case and skips blank lines', () => {
    const { rows } = parseImportCsv(`${header}\nLower Kurti,Women,,b0aaaa1111,,,,\n\n\nUpper Kurti,Men,,B0BBBB2222,,,,\n`);
    expect(rows).toHaveLength(2);
    expect(rows[0].india_asin).toBe('B0AAAA1111');
    expect(rows[1].india_asin).toBe('B0BBBB2222');
  });

  it('reports unknown columns as warnings, not errors', () => {
    const { rows, unknownColumns } = parseImportCsv('name,category,not_a_column,india_asin\nFoo,Bar,whatever,B0AAAA1111\n');
    expect(unknownColumns).toContain('not_a_column');
    expect(rows[0].errors).toEqual([]);
  });

  it('rejects invalid status', () => {
    const { rows } = parseImportCsv(`${header}\nFoo,Bar,,B0AAAA1111,,,,live\n`);
    expect(rows[0].errors.some(e => e.includes('status'))).toBe(true);
  });

  it('defaults unknown rows to draft and parses pipe lists defensively', () => {
    const { rows } = parseImportCsv(`${header}\nFoo,Bar,,B0AAAA1111,,|  |,,\n`);
    expect(rows[0].status).toBe('draft');
    expect(rows[0].pros).toEqual([]);
  });

  it('sample download header exactly matches every parser column and its fake row is refused', () => {
    const lines = SAMPLE_CSV.trim().split('\n');
    const headerLine = splitCsvLine(lines[0]).map((value) => value.toLowerCase());
    expect(headerLine).toEqual([...IMPORT_COLUMNS]);
    const { rows, unknownColumns } = parseImportCsv(SAMPLE_CSV);
    expect(unknownColumns).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].errors).toContain(
      'SAMPLE ROW REFUSED — this is the downloadable example. Replace every cell with real product data.',
    );
  });

  it('exposes the documented column set', () => {
    expect(IMPORT_COLUMNS).toContain('name');
    expect(IMPORT_COLUMNS).toContain('category');
    expect(IMPORT_COLUMNS).toContain('us_asin');
    expect(IMPORT_COLUMNS).toContain('sku');
    expect(IMPORT_COLUMNS).toContain('test_method');
    expect(IMPORT_COLUMNS).toContain('global_affiliate_url');
    expect(IMPORT_COLUMNS).toContain('india_affiliate_url');
    expect(IMPORT_COLUMNS).toContain('us_affiliate_url');
  });
});
