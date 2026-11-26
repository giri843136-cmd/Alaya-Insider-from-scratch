export interface SearchResponse {
  products: unknown[];
  articles: unknown[];
  categories: unknown[];
  fuzzy: boolean;
  suggestion: string | null;
}

/** Validate untrusted API JSON before the search UI consumes its fields. */
export function isSearchResponse(value: unknown): value is SearchResponse {
  if (!value || typeof value !== 'object') return false;
  const response = value as Record<string, unknown>;
  return Array.isArray(response.products)
    && Array.isArray(response.articles)
    && Array.isArray(response.categories)
    && typeof response.fuzzy === 'boolean'
    && (response.suggestion === null || typeof response.suggestion === 'string');
}
