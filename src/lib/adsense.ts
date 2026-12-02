/**
 * AdSense configuration — one place, read by both layouts.
 *
 * 2026-12-02: the owner wants ads ONLY in the left and right gutters, the way
 * Amazon does it, and nothing inside the content. That is not something Auto
 * ads can promise: Google's "Side rail" format decides for itself which side
 * (usually one) and how many, and any other auto format may inject units into
 * the page. Two fixed 160×600 slots outside a capped content column is the
 * only layout that guarantees "left and right, nowhere else".
 *
 * The publisher tag lives in the root layout. The two rails appear only when
 * their slot ids are configured (Ads → By ad unit → Display ads, size
 * "Vertical — Wide skyscraper 160×600"), so nothing about today's page changes
 * until the owner creates those two units. `NEXT_PUBLIC_ADS_RAIL_PREVIEW=1`
 * draws labelled placeholders instead, for layout approval.
 */

export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? 'ca-pub-7090503841398350';

/** AdSense slot ids for the two rail units. Empty until the owner creates them. */
export const RAIL_LEFT_SLOT = process.env.NEXT_PUBLIC_ADSENSE_SLOT_LEFT ?? '';
export const RAIL_RIGHT_SLOT = process.env.NEXT_PUBLIC_ADSENSE_SLOT_RIGHT ?? '';

/** Draw labelled boxes where the ads will sit (approval builds only). */
export const RAIL_PREVIEW = process.env.NEXT_PUBLIC_ADS_RAIL_PREVIEW === '1';

/**
 * Auto ads' own "Side rail" format needs free margin to draw in, and Google
 * decides the side. With this flag the shell reserves both margins and leaves
 * them empty — no manual units, no slot ids — so Auto ads has somewhere to put
 * its rails. Route 1 in docs/ADSENSE-2026-12-02.md.
 */
export const SIDE_RAIL_SHELL = process.env.NEXT_PUBLIC_ADS_SIDE_RAIL === '1';

/**
 * The narrow shell — content capped, two 160px rails either side — is only
 * worth its cost (a visibly narrower page on wide screens) when an ad can
 * actually appear in it. With no slot ids and no preview flag, the public
 * layout renders exactly as it did before.
 */
export const RAILS_ENABLED = Boolean(
  RAIL_LEFT_SLOT || RAIL_RIGHT_SLOT || RAIL_PREVIEW || SIDE_RAIL_SHELL,
);
