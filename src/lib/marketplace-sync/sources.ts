/**
 * MARKETPLACE SYNC — WHICH sources sync, and where each one's feed lives.
 *
 * WHY THIS FILE EXISTS (owner, 2026-12-11: "go ahead" on multi-source sync).
 *
 * The sync was written for one source: `ajio`, campaign 10364, one feed id, one
 * URL constant baked into the adapter. The moment a second campaign was imported
 * (`tatacliq`, 83 products, `sync_source='tatacliq'`), the tick had a real blind
 * spot that no error message would ever surface: it counted tracked rows for
 * `ajio` only, fetched Ajio's feed only, and reconciled with `source: 'ajio'`.
 * The Tata CLiQ rows were therefore TRACKED AND NEVER UPDATED — one source's code
 * quietly standing for all of them.
 *
 * So the per-source facts are now DATA, in one table, and every consumer (the
 * in-process tick, the cron endpoint, the admin page) reads the same table. The
 * one thing that stays per-source code is the FEED SHAPE, because "how does this
 * network lay out a CSV" is not configuration.
 *
 * ADDING A SOURCE is two steps and no route change:
 *   1. a row here (slug, campaign id, feed id, env var, column naming the id);
 *   2. an adapter, if the network's file shape differs from vCommission's.
 */

/**
 * The id column our product rows carry that matches this network's feed id.
 *
 * `sku` is what the import writes for a vCommission campaign: the supplier's own
 * catalogue id (`MP000000004163256` for Tata CLiQ, `700343094_yellow` for Ajio).
 * It is the ONLY stable join key, because `asin` is Amazon's and `slug` is ours.
 */
export type ExternalIdColumn = 'sku' | 'asin' | 'india_asin' | 'us_asin';

export type MarketplaceSource = {
  /** Exactly what `products.sync_source` holds; the join key for everything. */
  slug: string;
  /** What the admin page calls it. */
  label: string;
  /** The shop the products come from. */
  store: string;
  /** The affiliate network that issues the feed. */
  network: 'vcommission' | 'amazon' | 'trackier';
  /** Campaign the feed belongs to, as the network prints it. */
  campaignId: string | null;
  /** The network's feed identifier, when it has one. */
  feedId: string | null;
  /**
   * The environment variable that overrides the feed address, if any.
   *
   * A feed address can carry a token (the dashboard's Download control does), so
   * the address must be settable without a code deploy. It is NEVER logged: the
   * run report prints an origin LABEL, not a URL.
   */
  feedUrlEnvVar?: string;
  /** Where a price file the owner downloaded is placed (see feed-mirror.ts). */
  mirrorBase?: string;
  /** The id column that joins feed ids to our rows. */
  idColumn: ExternalIdColumn;
  /** What a shopper sees when the destination store has no regional split. */
  storeLabel: string;
};

/**
 * Every source the sync knows how to handle.
 *
 * `amazon` reads a cache another loop fills (no feed, no campaign); it is listed
 * so the health page and the "tracked" arithmetic cover it in the same language
 * as the feed sources.
 */
export const MARKETPLACE_SOURCES: readonly MarketplaceSource[] = [
  {
    slug: 'ajio',
    label: 'Ajio',
    store: 'Ajio',
    network: 'vcommission',
    campaignId: '10364',
    feedId: '6a72d8e89dbc0b703c55df37',
    feedUrlEnvVar: 'VCOMMISSION_FEED_URL',
    idColumn: 'sku',
    storeLabel: 'Ajio',
  },
  {
    slug: 'tatacliq',
    label: 'Tata CLiQ',
    store: 'Tata CLiQ',
    network: 'vcommission',
    /**
     * READ FROM THE FEED ITSELF (2026-12-11), not guessed.
     *
     * Every row of the delivered Tata CLiQ file carries `campaign_id=10240`,
     * `campaign_title="Tatacliq.com Ecommerce CPS - India"` and a click URL on
     * publisher `pub_id=134252` — the same publisher account as the Ajio
     * campaign. That is the campaign number this row was missing, and it matches
     * the deeplinks the 83-product batch already used (`cid=340004` is the
     * Admitad-side account for the same shop).
     *
     * `feedId` stays null: campaign 10240's own feed-download id is a different
     * value from campaign 10364's and is not printed in a product file. Without
     * it there is no published DEFAULT address to build — so this source still
     * refuses by name until `VCOMMISSION_TATACLIQ_FEED_URL` (or a feed upload)
     * supplies one. A guessed feed id would build a URL that looks configured and
     * fetches the wrong campaign's file, which is the failure this guard exists
     * to prevent.
     */
    campaignId: '10240',
    feedId: null,
    feedUrlEnvVar: 'VCOMMISSION_TATACLIQ_FEED_URL',
    mirrorBase: 'https://raw.githubusercontent.com/giri843136-cmd/Alaya-Insider-from-scratch/feeds',
    idColumn: 'sku',
    storeLabel: 'Tata CLiQ',
  },
  {
    slug: 'amazon',
    label: 'Amazon',
    store: 'Amazon',
    network: 'amazon',
    campaignId: null,
    feedId: null,
    idColumn: 'india_asin',
    storeLabel: 'amazon.in',
  },
] as const;

/** The source whose feed shape every vCommission campaign shares. */
export const VCOMMISSION_SAMPLE_SOURCE = 'ajio';

export function findSource(slug: string): MarketplaceSource | undefined {
  return MARKETPLACE_SOURCES.find((s) => s.slug === String(slug || '').toLowerCase());
}

/** Sources that pull a product feed (i.e. everything except a cache reader). */
export function feedSources(): MarketplaceSource[] {
  return MARKETPLACE_SOURCES.filter((s) => s.network === 'vcommission');
}

export function knownSourceSlugs(): string[] {
  return MARKETPLACE_SOURCES.map((s) => s.slug);
}

/**
 * The campaign ids a vCommission feed address is built from.
 *
 * Used by the adapter so the DEFAULT address and the registry cannot drift: the
 * adapter's published constant has to agree with the `ajio` row here, and a guard
 * test checks exactly that.
 */
export function vcommissionCampaign(source: MarketplaceSource): { campaignId: string; feedId: string } | null {
  if (source.network !== 'vcommission') return null;
  if (!source.campaignId || !source.feedId) return null;
  return { campaignId: source.campaignId, feedId: source.feedId };
}

/**
 * Why a source cannot sync, in words an operator can act on — or null when it can.
 *
 * Every reason here is a state the tick must handle WITHOUT a network call and
 * without writing anything. Returning `null` early (rather than fetching and
 * failing) is what keeps a misconfigured source from polluting the snapshot
 * journal with errors every hour.
 */
export function sourceBlockedReason(
  source: MarketplaceSource,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (source.network === 'amazon') return null; // reads a cache, not a feed
  const envValue = source.feedUrlEnvVar ? String(env[source.feedUrlEnvVar] || '').trim() : '';
  if (envValue) {
    // An env override that is not a real feed address must block loudly, not
    // fetch a tracking placeholder and reconcile the wrong file.
    let parsed: URL | null = null;
    try { parsed = new URL(envValue); } catch { /* invalid below */ }
    if (!parsed || !/^https?:$/.test(parsed.protocol) || /\/t\//.test(parsed.pathname) || /url=null/.test(parsed.search)) {
      return `${source.feedUrlEnvVar} is not a usable feed address (expected an https feed file, not a tracking link) — fix the environment value`;
    }
    return null;
  }
  if (source.campaignId && source.feedId) return null;
  const where = source.campaignId
    ? `the download link vCommission prints on campaign ${source.campaignId}'s feed row`
    : `the feed's download link from the vCommission dashboard (campaign id not yet recorded)`;
  return `no feed address is configured for ${source.label} — set ${source.feedUrlEnvVar || 'the feed URL'} (Environment) to ${where}`;
}
