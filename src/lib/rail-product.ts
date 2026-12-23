type ProductSummary = {
  id: string;
  slug: string;
  name: string;
  primary_image?: string | null;
  image_alt?: string | null;
  brand_name?: string | null;
  category_name?: string | null;
  india_asin?: string | null;
};

// Some imported titles contain a broken standalone separator. Leave characters
// inside words and measurements alone, since their original meaning is unknown.
export function railLabel(text: string) {
  // Correct this recurring earbud title typo without rewriting the model code.
  text = text.replace(/\bIn Ear Bubs\b/gi, 'In-Ear Buds');
  if (!text.includes('\uFFFD')) return text;
  return text.replace(/(^|\s)\uFFFD+(?=\s|$)/gu, '$1').replace(/ {2,}/g, ' ').trim();
}

// Only send the fields used by the client rail. Full product rows contain
// editorial copy and retailer configuration that a navigation tile never uses.
export function railProduct(p: ProductSummary) {
  return {
    id: p.id,
    slug: p.slug,
    name: railLabel(p.name),
    primary_image: p.primary_image,
    image_alt: railLabel(p.image_alt ?? ''),
    brand_name: railLabel(p.brand_name ?? ''),
    category_name: railLabel(p.category_name ?? ''),
    india_asin: p.india_asin,
  };
}
