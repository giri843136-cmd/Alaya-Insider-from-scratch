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
