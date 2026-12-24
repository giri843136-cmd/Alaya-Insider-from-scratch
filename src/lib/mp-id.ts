/**
 * MP-ID CONSISTENCY — a listing's photo must belong to the listing.
 *
 * Marketplace rows arrive with an MP id baked into BOTH the title
 * ("…-mp000000030237645") and the image URL
 * ("…/MP000000030237652_437Wx649H_….jpeg"). Occasionally the two carry
 * NEIGHBOURING ids — the photo is of a different product than the page
 * that shows it (seen live on /looks: dress photo …37652 linked to a
 * slug ending …37645). The engine pairs slug and image from one DB row,
 * so this is bad source data, not a join bug.
 *
 * Rule: when BOTH an image URL and a slug carry an MP id and they
 * disagree, the image is not this product's. Callers drop it rather than
 * show another product's photograph. Local /api/uploads and
 * site-relative images carry no MP id and are never affected.
 */

export function mpIdFromUrl(url: string): string | null {
  const m = /(?:MP|mp)(\d{6,})/.exec(String(url || ''));
  return m ? m[1] : null;
}

export function mpIdFromSlug(slug: string): string | null {
  const m = /(?:^|-)mp(\d{6,})(?:-|$)/i.exec(String(slug || ''));
  return m ? m[1] : null;
}

/** True when the image is provably this product's (or unprovable either way). */
export function imageMatchesSlug(imageUrl: string, slug: string): boolean {
  const imageId = mpIdFromUrl(imageUrl);
  const slugId = mpIdFromSlug(slug);
  return !imageId || !slugId || imageId === slugId;
}
