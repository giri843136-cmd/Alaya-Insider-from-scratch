import { deepStrictEqual } from 'node:assert';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FiltersSidebar, MobileFilters } from '../../app/(public)/products/ProductsControls';

jest.mock('next/navigation',()=>({useRouter:()=>({push:jest.fn()})}));
import { catalogueBrandChoices, catalogueBrandInitials, catalogueFilterChoices, catalogueHref, BRAND_PAGE_SIZE } from '../catalogue-controls';

test('filter changes replace the old form and keep the sort and unrelated settings', () => {
  let checked = 0;
  for (const search of ['', '  ', 'B&O + 20%', '  blue jeans ', 'कुर्ता']) {
    for (const category of ['', 'electronics', 'fashion', 'children']) {
      for (const brand of ['', 'a', 'b', 'a-b']) {
        for (const [minPrice, maxPrice] of [['', ''], ['0', '100'], ['', '40'], ['12.50', '']]) {
          for (const minRating of ['', '3', '4']) {
            for (const flags of [0, 1, 2, 3]) {
              for (const sort of ['popular', 'name_asc', 'featured']) {
                const editorsPick = Boolean(flags & 1);
                const trending = Boolean(flags & 2);
                const stale = '?page=19&q=ghost&search=old&category=old&brand=x&brand=y&min_price=5&max_price=6&min_rating=5&editors_pick=true&trending=true&gender=women&sort=' + sort;
                const href = catalogueHref(stale, {search, category, brand, minPrice, maxPrice, minRating, editorsPick, trending});
                const expected = new URLSearchParams({gender: 'women', sort});
                if (search.trim()) expected.append('search', search.trim());
                if (category) expected.append('category', category);
                if (brand) expected.append('brand', brand);
                if (minPrice) expected.append('min_price', minPrice);
                if (maxPrice) expected.append('max_price', maxPrice);
                if (minRating) expected.append('min_rating', minRating);
                if (editorsPick) expected.append('editors_pick', 'true');
                if (trending) expected.append('trending', 'true');
                const actual = new URL(href, 'https://example.org');
                deepStrictEqual([...actual.searchParams].sort(), [...expected].sort());
                checked++;
              }
            }
          }
        }
      }
    }
  }
  expect(checked).toBe(11520);
  expect(catalogueHref('?q=old&page=2', {search:'', category:'', brand:'', minPrice:'', maxPrice:'', minRating:''})).toBe('/products');
});


test('the brand control bounds initial options without hiding the active brand or long-tail labels',()=>{
  const brands=Array.from({length:1179},(_,i)=>({id:i,slug:'brand-'+i,name:'Brand '+i}));
  brands.push({id:2000,slug:'cafe-atelier',name:'Café Atelier'});
  const initial=catalogueBrandChoices(brands,'','');
  expect(initial.choices).toHaveLength(BRAND_PAGE_SIZE);
  expect(initial.total).toBe(1180);
  expect(catalogueBrandChoices(brands,'','brand-1150').choices[0].slug).toBe('brand-1150');
  expect(catalogueBrandInitials(brands)).toEqual(['B','C']);
  expect(catalogueBrandChoices(brands,'C','').choices.map(b=>b.slug)).toEqual(['cafe-atelier']);
  expect(catalogueBrandChoices(brands,'C','brand-0').choices.map(b=>b.slug)).toEqual(['brand-0','cafe-atelier']);
  expect(catalogueBrandChoices(brands,'Z','brand-0')).toEqual({choices:[brands[0]],total:0,shown:0});
  expect(catalogueBrandInitials([{slug:'accent',name:'Élan'},{slug:'digit',name:'3M'},{slug:'other',name:'♡'}])).toEqual(['3','E','Other']);
  expect(catalogueBrandChoices(brands,'', '',120).choices).toHaveLength(120);
});


test('a real server render sends at most 61 brand choices while retaining the selected long-tail brand',()=>{
  const brands=Array.from({length:1179},(_,i)=>({id:i,slug:'brand-'+i,name:'Brand '+i}));
  const current={search:'',category:'',brand:'brand-1178',minPrice:'',maxPrice:'',minRating:''};
  const props={categories:[],brands,current};
  const desktop=renderToStaticMarkup(createElement(FiltersSidebar,props));
  const select=desktop.match(/<select[^>]*id="desktop-filter-brand"[^>]*>[\s\S]*?<\/select>/)?.[0];
  expect(select).toBeTruthy();
  // The extra choices are the selected brand and "All brands".
  expect(select?.match(/<option\b/g)).toHaveLength(BRAND_PAGE_SIZE+2);
  expect(select).toMatch(/<option value="brand-1178" selected="">Brand 1178<\/option>/);
  expect(select).not.toContain('Brand 900<');
  expect(desktop).toContain('Filter brands by initial');
  expect(desktop).not.toContain('type="search"');
  expect(desktop).toContain('Showing 60 of 1179 brands');
  expect(desktop).toContain('Show more');
  const mobile=renderToStaticMarkup(createElement(MobileFilters,props));
  expect(mobile).toContain('Filters');
  expect(mobile).not.toContain('Brand 900');
});


test('public filter choices omit database ids without losing brands, categories or ordering',()=>{
  const brands=Array.from({length:1178},(_,i)=>({id:'private-db-id-'+i,slug:'brand-'+i,name:i===1177?'Élan':'Brand '+i}));
  const categories=[{id:'root-id',name:'Fashion',slug:'fashion',parent_id:null,parent_name:null},
    {id:'child-id',name:'Socks',slug:'socks',parent_id:'root-id',parent_name:'Fashion'}];
  const projected=catalogueFilterChoices({brands,categories});
  expect(projected.brands).toHaveLength(brands.length);
  expect(projected.brands).toEqual(brands.map(({name,slug})=>({name,slug})));
  expect(projected.categories).toEqual(categories.map(({name,slug,parent_name})=>({name,slug,parent_name})));
  expect(JSON.stringify(projected)).not.toMatch(/private-db-id|root-id|child-id|parent_id/);
  expect(catalogueBrandInitials(projected.brands)).toEqual(catalogueBrandInitials(brands));
  expect(catalogueBrandChoices(projected.brands,'B','brand-1177').choices[0].slug).toBe('brand-1177');
  expect(catalogueBrandChoices(projected.brands,'E','').choices.map(b=>b.slug)).toEqual(['brand-1177']);
  const current={search:'',category:'socks',brand:'brand-1177',minPrice:'',maxPrice:'',minRating:''};
  const markup=renderToStaticMarkup(createElement(FiltersSidebar,{...projected,current}));
  expect(markup).toContain('Fashion · Socks');
  expect(markup).toContain('value="socks" selected=""');
  expect(markup).toContain('value="brand-1177" selected=""');
  expect(markup).toContain('Showing 60 of 1178 brands');
});
