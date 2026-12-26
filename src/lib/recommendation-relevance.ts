import { foldWords } from './fuzzy-match';
import { productTypeIntent } from './product-search-relevance';

// Explicit shopper audience only. Do not infer gender or age from a colour,
// name, image, or brand. Unisex and unspecified products remain eligible.
export function recommendationAudience(name: string): string {
  const terms = new Set(foldWords(name));
  if (terms.has('unisex')) return '';
  const groups: Array<[string,string[]]> = [
    ['women',['women','womens','woman','ladies','female']],
    ['men',['men','mens','man','male','gents']],
    ['girls',['girl','girls']], ['boys',['boy','boys']],
    ['children',['kid','kids','child','children','junior','baby','infant','toddler']],
  ];
  const matches = groups.filter(([, names]) => names.some(word => terms.has(word)));
  return matches.length === 1 ? matches[0][0] : '';
}

export function sameRecommendationAudience(anchor: string, candidate: string): boolean {
  if (!anchor || !candidate || anchor === candidate) return true;
  return (anchor === 'children' && ['girls','boys'].includes(candidate))
    || (candidate === 'children' && ['girls','boys'].includes(anchor));
}

// Full retail titles include brand, colour, size and model codes. Recommendations
// should share the product class and, for footwear, the explicit intended use,
// rather than requiring the same brand/model or suggesting another shoe type.
export function recommendationClass(name: string, brand?: string | null): string {
  const title = brand && name.toLowerCase().startsWith(brand.toLowerCase()+' ') ? name.slice(brand.length+1) : name;
  const intent = productTypeIntent(title);
  if (!intent) return '';
  const kind = intent.type[0];
  const terms = new Set(foldWords(title));
  if (['shoe','sneakers','boots'].includes(kind)) {
    const usage = ['running','training','walking','hiking','basketball','football','soccer','tennis'].find(word=>terms.has(word));
    if (usage) return usage+' '+kind;
  }
  return kind;
}
