/**
 * A SUPPLIER'S OWN CDN, SHOWN BY THE BROWSER — ONE CSV, NO PICTURE DOWNLOADS.
 *
 * The situation this exists for (2026-12-09). Tata CLiQ has given written
 * permission for its listing photographs, and the feed carries one per product.
 * But `img.tatacliq.com` sits behind hotlink protection: it serves the file to a
 * browser and answers this SERVER with HTTP 403. Every import path that stores
 * a copy — the panel's upload, the CLI, the image archive — therefore needs the
 * pictures downloaded somewhere else first, and for 53,487 photographs that is
 * hours of work the owner rightly refused to do.
 *
 * The permission was never only "store a copy". It is "show the supplier's own
 * photograph on this site". So the CSV can carry the supplier's URL and the
 * visitor's browser fetches it — which is the one client the CDN does answer,
 * because it is, in fact, a browser showing a shop's own public image.
 *
 * WHAT THIS MODULE IS NOT
 *
 * It does not relax the rule that a product image must be OURS or PERMITTED. It
 * narrows it: only a host in `SUPPLIER_PERMISSIONS` — each of which records who
 * granted what and when — may appear in an image cell, and only with
 * `image_source=supplier-permissioned`. Any other external host is still refused
 * by the parser, unchanged. A link is never rewritten, guessed or scraped.
 *
 * WHAT IT COSTS, SAID PLAINLY
 *
 * A linked image is not on this site. The shop can rotate or remove it, and the
 * product would then show no photograph. That is the trade for having 53,487
 * photographs without downloading 53,487 files, and each row's provenance says
 * so. Its mitigation is that restoring the copy is one command (`npm run
 * import:feed … --images <dir>`) whenever the pictures are obtained.
 *
 * Mechanism: `parseImportCsv({ allowSupplierImageLinks: true, ... })`. The
 * default stays OFF, so nothing that was refused before becomes allowed by
 * accident — a caller has to ask for it, on one import.
 */
import { SUPPLIER_HOSTS } from './supplier-permissions';

/** The provenance value a linked supplier image MUST carry. */
export const LINKED_IMAGE_SOURCE = 'supplier-permissioned';

/**
 * Is this URL a supplier CDN link this site is permitted to display?
 *
 * Exact-host match, https only — the same test the download path uses, so a host
 * cannot be allowed to display while being refused to fetch, or the reverse.
 */
export function isPermittedSupplierImageLink(value: unknown): boolean {
  const raw = String(value ?? '').trim().replace(/&amp;/g, '&');
  if (!raw) return false;
  let url: URL;
  try {
    url = new URL(raw.startsWith('//') ? `https:${raw}` : raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  // Exact host, same rule the download path applies — an allowlist that meant
  // "any subdomain" would be a different permission from the one granted.
  return SUPPLIER_HOSTS.has(url.hostname.toLowerCase());
}

/**
 * How many image cells in this CSV are permitted supplier links?
 *
 * Counted BEFORE a parse so the panel and the CLI can say "this file needs no
 * downloads, because every picture is a permitted CDN link" instead of
 * projecting an image pass that will not happen.
 */
export function countPermittedSupplierLinks(
  rows: Array<Record<string, unknown>>,
  cells: string[] = ['primary_image', 'thumbnail', 'gallery_images', 'image_url'],
): number {
  let found = 0;
  for (const row of rows) {
    for (const cell of cells) {
      const raw = row?.[cell];
      if (typeof raw !== 'string' || !raw.trim()) continue;
      for (const piece of raw.split('|')) {
        const url = piece.trim();
        if (!url) continue;
        if (isPermittedSupplierImageLink(url)) found += 1;
      }
    }
  }
  return found;
}

/**
 * The refusal text when a row carries a permitted link but no provenance.
 *
 * A linked photograph is indistinguishable, in the database, from every other
 * URL — so the row must SAY where it came from. Without this the site would be
 * displaying a shop's picture with no recorded basis for doing so, which is the
 * exact failure the provenance column exists to prevent.
 */
export function missingProvenanceError(field: string): string {
  return `${field} is a permitted supplier CDN link, but image_source is not "${LINKED_IMAGE_SOURCE}" — a linked photograph must record the permission it relies on`;
}

/**
 * A permitted supplier link, as a rendering decision.
 *
 * `next/image` serves a URL through the site's own optimizer, which is a request
 * from THIS server's address — exactly the request the supplier's CDN refuses.
 * So these images are plain `<img>` elements the visitor's browser fetches from
 * the shop, and everything else keeps the optimizer unchanged.
 *
 * One function, so the card, the rail and any future surface agree on which
 * images those are.
 */
export function isLinkedSupplierImage(src: unknown): boolean {
  return typeof src === 'string' && /^https?:\/\//i.test(src) && isPermittedSupplierImageLink(src);
}
