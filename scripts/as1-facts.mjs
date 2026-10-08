import fs from 'fs';
import { parse } from 'csv-parse/sync';

const rows = parse(fs.readFileSync('seeds/alaya-taxonomy-v1.csv', 'utf8'), { columns: true, skip_empty_lines: true, bom: true });
const byId = new Map(rows.map((r) => [r.node_id, r]));
const chain = (r) => { const parts = [r.slug]; let c = r; while (c.parent_id && c.parent_id !== 'ROOT') { c = byId.get(c.parent_id); parts.unshift(c.slug); } return parts.join('/'); };

console.log('=== rows whose current_site_route carries a real /category/ path that differs from the suggested path ===');
const pathRe = /\/category\/[a-z0-9\/-]+/g;
const routed = rows.filter((r) => {
  const m = (r.current_site_route || '').match(pathRe);
  return m && m.length === 1 && m[0] !== r.suggested_url_path;
});
console.log('count:', routed.length);
for (const r of routed) {
  const key = r.current_site_route.match(pathRe)[0];
  console.log(`${key} => ${r.suggested_url_path} | L${r.level} | ${chain(r)} | ${r.department_name}`);
}
const multi = rows.filter((r) => ((r.current_site_route || '').match(pathRe) || []).length > 1);
console.log('\nrows with MULTIPLE /category/ paths in route cell (prose):', multi.length);
for (const r of multi) console.log(`${r.current_site_route} => ${r.suggested_url_path} | ${r.level} | ${chain(r)}`);
const same = rows.filter((r) => { const m = (r.current_site_route || '').match(pathRe); return m && m.length === 1 && m[0] === r.suggested_url_path; });
console.log('\nrows whose route == suggested (preserve, no entry needed):', same.length);
for (const r of same) console.log(`${r.current_site_route} | L${r.level} | ${chain(r)}`);

console.log('\n=== fashion dept L2 (slug | sort | childCount) ===');
for (const r of rows.filter((r) => r.level === '2' && r.department_name === 'Fashion & Apparel')) console.log(`${r.slug} | ${r.sort_order} | ${r.direct_child_count}`);
const fL2 = rows.filter((r) => r.level === '2' && r.department_name === 'Fashion & Apparel').map((r) => r.slug);
console.log('by sort:', fL2.join(', '));
console.log('alpha  :', [...fL2].sort().join(', '));
console.log('alpha + baby:', [...fL2, 'baby-little-ones'].sort().join(', '));

console.log('\n=== first L2 by sort per dept (mapped L2 home) ===');
const depts = rows.filter((r) => r.level === '1');
for (const d of depts) {
  const l2 = rows.filter((r) => r.level === '2' && r.department_name === d.department_name).sort((a, b) => +a.sort_order - +b.sort_order);
  console.log(`${d.slug} -> ${l2[0]?.slug} (name: ${l2[0]?.category_name}) [${l2.length}]`);
}

console.log('\n=== beauty + electronics + home-kitchen + sports L2 lists ===');
for (const dn of ['Beauty', 'Electronics', 'Home, Furniture & Kitchen', 'Sports & Outdoors', 'Luggage & Travel']) {
  const l2 = rows.filter((r) => r.level === '2' && r.department_name === dn).sort((a, b) => +a.sort_order - +b.sort_order);
  console.log(`${dn}: ${l2.map((r) => `${r.slug}(${r.sort_order})`).join(', ')}`);
}

// overlaps: parse fashion-taxonomy.ts by regex (ts file, no import needed)
const ftSrc = fs.readFileSync('src/lib/fashion-taxonomy.ts', 'utf8');
const childRe = /\{ parent: '([a-z]+)', name: '[^']*', slug: '([a-z0-9-]+)', sort: \d+ \}/g;
const fChildren = [...ftSrc.matchAll(childRe)].map((m) => ({ parent: m[1], slug: m[2] }));
console.log('\nFASHION_CHILDREN parsed:', fChildren.length);
const planSlugs = new Set(rows.map((r) => r.slug));
const overlap = fChildren.filter((c) => planSlugs.has(c.slug));
console.log('AP-1 children ∩ plan:', overlap.length, JSON.stringify(overlap));

const demoSlugs = ['fashion','home','beauty','electronics','travel','lifestyle','dresses','tops','co-ords','workwear','shoes','bags','accessories','living-room','bedroom','kitchen','decor','lighting','organization','furniture','skincare','makeup','haircare','body-care','fragrance','beauty-tools','beauty-wellness','headphones','smart-home','computers','phone-accessories','wearables','home-tech','audio','luggage','carry-on','travel-bags','travel-accessories','packing','travel-tech','weekend-essentials','lifestyle-wellness','fitness','everyday-essentials','desk-office','gifts','self-care','outdoor-living'];
const demoOverlap = demoSlugs.filter((s) => planSlugs.has(s));
console.log('demo ∩ plan:', demoOverlap.length, JSON.stringify(demoOverlap));

const ae14 = ['little-rooms','the-kitchen-table','dreamland-essentials','bath-rituals','decor-styling','wall-art','light-ventilation','festive-decor','party-essentials','air-climate','fabric-care','floor-care','organised-living','the-cleaning-cupboard'];
console.log('AE14 ∩ plan:', ae14.filter((s) => planSlugs.has(s)).length, JSON.stringify(ae14.filter((s) => planSlugs.has(s))));
console.log('AE14 NOT plan:', JSON.stringify(ae14.filter((s) => !planSlugs.has(s))));

console.log('\n=== legacy class homes needed: plan L2 under fashion by content ===');
for (const s of ['footwear','jewellery-watches','accessories-bags','women-s-wardrobe','men-s-wardrobe','girls-boys-clothing']) {
  const r = rows.find((x) => x.slug === s);
  console.log(s, r ? `L${r.level} sort=${r.sort_order} child=${r.direct_child_count} parent=${byId.get(r.parent_id)?.slug ?? 'ROOT'}` : 'MISSING');
}
console.log('\n=== plan nodes matching legacy demo slugs detail ===');
for (const s of ['skincare','makeup','travel','fashion','beauty','electronics']) {
  const r = rows.find((x) => x.slug === s);
  console.log(s, r ? `L${r.level} dept=${r.department_name} sort=${r.sort_order} parent=${byId.get(r.parent_id)?.slug ?? 'ROOT'} name=${r.category_name ?? r.department_name}` : 'MISSING');
}
