import { keys, type Refinements } from './shop-filters';
export interface CurrentFilters {
  refinements?: Refinements;
  search: string;
  category: string;
  brand: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
  editorsPick?: boolean;
  trending?: boolean;
}

// Commit the full form at once. In particular, clearing "search" must also
// remove the header's "q" alias, or a previous search comes back to life.
export function catalogueHref(search: string, draft: CurrentFilters) {
  const params = new URLSearchParams(search);
  if (draft.refinements) {
    for (const key of keys) {
      const value=draft.refinements[key];
      if(value)params.set(key,value);
      else params.delete(key);
    }
  }
  if(params.get('search')!==draft.search.trim() || draft.category!=='fashion')params.delete('atelier');
  params.delete('q');
  params.delete('page');
  const values = {
    search: draft.search.trim(), category: draft.category, brand: draft.brand,
    min_price: draft.minPrice, max_price: draft.maxPrice, min_rating: draft.minRating,
    editors_pick: draft.editorsPick ? 'true' : '', trending: draft.trending ? 'true' : '',
  };
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return params.size ? '/products?' + params.toString() : '/products';
}

// Avoid eagerly rendering a thousand native <option> nodes on every mobile
// catalogue visit. Every published brand remains reachable by initial or
// Show more. This is a facet selector, not a second product-search box.
// The active brand stays in the list even if its initial is not selected.
export type CatalogueBrand = {name:string;slug:string};
export type CatalogueCategory = {name:string;slug:string;parent_name:string|null};

/** The storefront filters work entirely with public slugs and labels.
 * Project once at the server/client boundary: database UUIDs and parent IDs
 * are not used for navigation, filtering or the desktop/mobile menu.
 * Preserve the complete ordering, count and selected long-tail choices. */
export function catalogueFilterChoices(facets: {
  brands: readonly CatalogueBrand[];
  categories: readonly CatalogueCategory[];
}): {brands: CatalogueBrand[]; categories: CatalogueCategory[]} {
  return {
    brands: facets.brands.map(({name,slug})=>({name,slug})),
    categories: facets.categories.map(({name,slug,parent_name})=>({name,slug,parent_name})),
  };
}
export const BRAND_PAGE_SIZE=60;
const brandInitial=(name:string)=>name.normalize('NFKD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]/u)?.[0].toUpperCase()||'Other';
export function catalogueBrandInitials(brands:readonly CatalogueBrand[]){
  return [...new Set(brands.map(brand=>brandInitial(brand.name)))].sort();
}
export function catalogueBrandChoices(brands:readonly CatalogueBrand[],initial:string,selected:string,limit=BRAND_PAGE_SIZE){
  const matches=initial?brands.filter(brand=>brandInitial(brand.name)===initial):brands;
  const choices=matches.slice(0,limit);
  const active=selected&&brands.find(brand=>brand.slug===selected);
  if(active&&!choices.some(brand=>brand.slug===selected))choices.unshift(active);
  return {choices,total:matches.length,shown:Math.min(limit,matches.length)};
}
