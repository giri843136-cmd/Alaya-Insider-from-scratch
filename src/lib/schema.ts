import getDb from './db';
import bcryptjs from 'bcryptjs';
import { v4 as uuid } from 'uuid';
import { applyCategoryTaxonomy } from './category-taxonomy';
import { ensureOwnerRequestedCategories } from './owner-requested-categories';
import { refreshHeroSlideCtas } from './hero-slide-ctas';

export function initializeDatabase() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, permissions TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, first_name TEXT DEFAULT '', last_name TEXT DEFAULT '',
      role_id TEXT NOT NULL, avatar TEXT DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0, two_factor_secret TEXT DEFAULT '',
      last_login TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );
    CREATE TABLE IF NOT EXISTS api_rate_limits (
      bucket_hash TEXT PRIMARY KEY,
      request_count INTEGER NOT NULL DEFAULT 0,
      reset_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_api_rate_limits_reset_at ON api_rate_limits(reset_at);
    CREATE TABLE IF NOT EXISTS backup_verification_leases (
      singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
      lease_token TEXT NOT NULL,
      lease_until BIGINT NOT NULL
    );
        CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '', image TEXT DEFAULT '', parent_id TEXT,
      sort_order INTEGER DEFAULT 0, is_featured INTEGER DEFAULT 0,
      seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      show_in_nav INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      logo TEXT DEFAULT '', description TEXT DEFAULT '', website_url TEXT DEFAULT '',
      is_featured INTEGER DEFAULT 0, seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      brand_id TEXT, category_id TEXT, subcategory_id TEXT, sku TEXT DEFAULT '',
      current_price REAL DEFAULT 0, previous_price REAL, currency TEXT DEFAULT 'USD',
      price_updated_at TEXT, rating REAL DEFAULT 0, review_count INTEGER DEFAULT 0,
      primary_image TEXT DEFAULT '', gallery_images TEXT DEFAULT '[]',
      thumbnail TEXT DEFAULT '', image_alt TEXT DEFAULT '',
      short_description TEXT DEFAULT '', full_description TEXT DEFAULT '',
      why_we_recommend TEXT DEFAULT '', best_for TEXT DEFAULT '',
      benefits TEXT DEFAULT '[]', pros TEXT DEFAULT '[]', cons TEXT DEFAULT '[]',
      buying_advice TEXT DEFAULT '', specifications TEXT DEFAULT '{}',
      tags TEXT DEFAULT '[]',
      status TEXT DEFAULT 'draft' CHECK(status IN ('draft','in_review','ready','published','archived','out_of_stock','expired')),
      is_featured INTEGER DEFAULT 0, is_trending INTEGER DEFAULT 0, is_editors_pick INTEGER DEFAULT 0,
      -- DUAL DESTINATION SYSTEM
      global_affiliate_url TEXT DEFAULT '', global_affiliate_network TEXT DEFAULT '',
      global_tracking_id TEXT DEFAULT '', global_cta_label TEXT DEFAULT 'Explore Global Options',
      global_store_label TEXT DEFAULT '',
      global_market_scope TEXT NOT NULL DEFAULT 'worldwide' CHECK(global_market_scope IN ('worldwide','us_only')),
      global_active INTEGER DEFAULT 1,
      india_affiliate_url TEXT DEFAULT '', india_affiliate_network TEXT DEFAULT '',
      india_tracking_id TEXT DEFAULT '', india_cta_label TEXT DEFAULT 'Explore India',
      india_store_label TEXT DEFAULT '',
      india_active INTEGER DEFAULT 1,
      -- Legacy single-link fields kept for backward compat
      affiliate_url TEXT DEFAULT '', marketplace TEXT DEFAULT '',
      affiliate_network TEXT DEFAULT '', tracking_id TEXT DEFAULT '',
      cta_text TEXT DEFAULT 'Check Price',
      additional_retailers TEXT DEFAULT '[]',
      seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      canonical_url TEXT DEFAULT '', focus_keyword TEXT DEFAULT '',
      schema_type TEXT DEFAULT 'Product',
      click_count INTEGER DEFAULT 0, view_count INTEGER DEFAULT 0,
      global_click_count INTEGER DEFAULT 0, india_click_count INTEGER DEFAULT 0,
      created_by TEXT, updated_by TEXT, published_at TEXT, archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')), deleted_at TEXT,
      FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE SET NULL,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
      FOREIGN KEY (subcategory_id) REFERENCES categories(id) ON DELETE SET NULL
    );
    -- Private merchant proof is separated from every public SELECT p.* surface.
    CREATE TABLE IF NOT EXISTS cj_us_source_evidence (
      product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
      evidence TEXT NOT NULL,
      reviewed_by TEXT NOT NULL,
      reviewed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
    CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
    CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
    -- Autocomplete prefix search (owner, 2026-11-27). A RANGE comparison on
    -- lower(name) uses this index: 0.01 ms over 2,00,000 products, measured.
    -- LIKE 'be%' cannot use it (SQLite's LIKE optimisation needs a plain
    -- column), which is why the search compares ranges instead.
    -- Additive: an expression index, no column, no rewrite, reversible by
    -- dropping it.
    CREATE INDEX IF NOT EXISTS idx_products_name_lower ON products(lower(name));
    CREATE INDEX IF NOT EXISTS idx_products_featured ON products(is_featured);
    CREATE INDEX IF NOT EXISTS idx_products_trending ON products(is_trending);
    -- CAPACITY (2 lakh products): the catalogue's own queries all start from
    -- "live published row" and then group/sort by one column. Ordinary indexes
    -- on the bare column cannot serve that, so every facet, count and listing
    -- sorted 200,000 rows through a temporary B-tree. These partial indexes carry
    -- only live rows — smaller than the table, index-only for the predicates the
    -- site actually uses.
    CREATE INDEX IF NOT EXISTS idx_products_live_category ON products(category_id)  WHERE status = 'published' AND deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_products_live_subcategory ON products(subcategory_id) WHERE status = 'published' AND deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_products_live_brand ON products(brand_id)    WHERE status = 'published' AND deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_products_live_created ON products(created_at, id) WHERE status = 'published' AND deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS idx_products_live_updated ON products(updated_at) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL, url TEXT NOT NULL,
      alt_text TEXT DEFAULT '', caption TEXT DEFAULT '', sort_order INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '', cover_image TEXT DEFAULT '', sort_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1, seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS collection_products (
      collection_id TEXT NOT NULL, product_id TEXT NOT NULL, sort_order INTEGER DEFAULT 0,
      PRIMARY KEY (collection_id, product_id),
      FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS article_categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      subtitle TEXT DEFAULT '', featured_image TEXT DEFAULT '', category_id TEXT,
      author_id TEXT, content TEXT DEFAULT '', excerpt TEXT DEFAULT '',
      reading_time INTEGER DEFAULT 0,
      status TEXT DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
      is_featured INTEGER DEFAULT 0, seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      canonical_url TEXT DEFAULT '', tags TEXT DEFAULT '[]',
      related_products TEXT DEFAULT '[]', related_articles TEXT DEFAULT '[]',
      published_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')), deleted_at TEXT,
      FOREIGN KEY (category_id) REFERENCES article_categories(id) ON DELETE SET NULL,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status);
    CREATE INDEX IF NOT EXISTS idx_articles_slug ON articles(slug);

    CREATE TABLE IF NOT EXISTS comparisons (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '', product_ids TEXT DEFAULT '[]',
      comparison_fields TEXT DEFAULT '[]', status TEXT DEFAULT 'draft',
      seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS affiliate_links (
      id TEXT PRIMARY KEY, product_id TEXT, slug TEXT NOT NULL UNIQUE,
      destination_url TEXT NOT NULL, destination_type TEXT DEFAULT 'global',
      marketplace TEXT DEFAULT '', affiliate_network TEXT DEFAULT '',
      tracking_id TEXT DEFAULT '', utm_source TEXT DEFAULT '', utm_medium TEXT DEFAULT '',
      utm_campaign TEXT DEFAULT '', is_active INTEGER DEFAULT 1, click_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_affiliate_links_slug ON affiliate_links(slug);

    CREATE TABLE IF NOT EXISTS affiliate_clicks (
      id TEXT PRIMARY KEY, link_id TEXT, product_id TEXT,
      destination_type TEXT DEFAULT 'global',
      source_page TEXT DEFAULT '', device TEXT DEFAULT '', country TEXT DEFAULT '',
      utm_source TEXT DEFAULT '', utm_medium TEXT DEFAULT '', utm_campaign TEXT DEFAULT '',
      ip_hash TEXT DEFAULT '', user_agent TEXT DEFAULT '', referrer TEXT DEFAULT '',
      clicked_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (link_id) REFERENCES affiliate_links(id) ON DELETE SET NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_clicks_date ON affiliate_clicks(clicked_at);
    CREATE INDEX IF NOT EXISTS idx_clicks_product ON affiliate_clicks(product_id);
    CREATE INDEX IF NOT EXISTS idx_clicks_dest ON affiliate_clicks(destination_type);

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, first_name TEXT DEFAULT '',
      source TEXT DEFAULT 'website', is_active INTEGER DEFAULT 1,
      subscribed_at TEXT NOT NULL DEFAULT (datetime('now')), unsubscribed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY, filename TEXT NOT NULL, original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL, file_size INTEGER DEFAULT 0,
      width INTEGER DEFAULT 0, height INTEGER DEFAULT 0, alt_text TEXT DEFAULT '',
      url TEXT NOT NULL, thumbnail_url TEXT DEFAULT '', uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS seo_metadata (
      id TEXT PRIMARY KEY, page_type TEXT NOT NULL, page_id TEXT DEFAULT '',
      seo_title TEXT DEFAULT '', meta_description TEXT DEFAULT '',
      canonical_url TEXT DEFAULT '', og_title TEXT DEFAULT '', og_description TEXT DEFAULT '',
      og_image TEXT DEFAULT '', robots TEXT DEFAULT 'index,follow', schema_type TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS homepage_sections (
      id TEXT PRIMARY KEY, section_key TEXT NOT NULL UNIQUE, title TEXT DEFAULT '',
      subtitle TEXT DEFAULT '', content TEXT DEFAULT '{}', sort_order INTEGER DEFAULT 0,
      is_visible INTEGER DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY, value TEXT DEFAULT '', group_name TEXT DEFAULT 'general',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS catalogue_revision (
      singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
      revision INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO catalogue_revision (singleton, revision) VALUES (1, 0);
    -- Amazon Creators API price cache — dual-store (composite key store+asin).
    -- ok=1 payload cached 1h (Amazon hourly-refresh policy), ok=0 failures 60s.
    CREATE TABLE IF NOT EXISTS amazon_price_cache (
      store TEXT NOT NULL DEFAULT 'in',
      asin TEXT NOT NULL,
      ok INTEGER NOT NULL DEFAULT 0,
      payload TEXT NOT NULL DEFAULT '{}',
      error_code TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      fetched_at TEXT NOT NULL,
      PRIMARY KEY (store, asin)
    );
    CREATE TABLE IF NOT EXISTS amazon_clicks (
      id TEXT PRIMARY KEY, product_id TEXT, store TEXT DEFAULT '', country TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_amazon_clicks_date ON amazon_clicks(created_at);
    CREATE INDEX IF NOT EXISTS idx_amazon_clicks_store ON amazon_clicks(store);

    -- OWNER RULING 2026-09-24: the PERMANENT-delete tombstone. Exactly four
    -- facts survive a purge: which row (id), which URL (slug, reserved
    -- forever so it can never be reused), when, and how many clicks it
    -- gathered (the only reason to keep anything). No title, no copy, no
    -- price, no images, no Amazon identifiers. Raw click rows are aggregated
    -- into this table and then deleted, not retained.
    -- ── ADMIN DELETIONS THE SEEDER MUST OBEY (owner incident, 2026-11-27) ──
    -- The owner deleted 20 products in the panel; twenty-odd minutes later they
    -- were back. They were SOFT-deleted (deleted_at + archived), which left no
    -- tombstone, and the host's database lives INSIDE the deployment
    -- (database.external:false), so the next deploy replaced it, the products
    -- table came up empty, and the boot loader re-imported the build-time
    -- catalogue — including everything the owner had just deleted.
    --
    -- purged_products only covers permanent purges, where the slug may never
    -- be reused. This table covers ordinary deletes: the slug is remembered so
    -- the shipped-catalogue loader skips it, and an explicit admin RESTORE (or a
    -- deliberate re-create with the same slug) removes the row again. Authority
    -- stays with the administrator in both directions.
    CREATE TABLE IF NOT EXISTS product_deletions (
      slug TEXT PRIMARY KEY,
      deleted_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_by TEXT
    );
    -- SUPPLIER DEMAND SIGNALS (owner, 2026-12-04). ChicMe publishes ranked
    -- collections ("Best Sellers", "Best seller-Trending", seasonal sets); this
    -- remembers where each of our rows sits in them, so the catalogue can be
    -- curated on evidence instead of a guess. Rewritten wholesale on every sync.
    CREATE TABLE IF NOT EXISTS supplier_signals (
      product_id TEXT NOT NULL,
      rail TEXT NOT NULL,
      rank INTEGER NOT NULL,
      synced_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (product_id, rail)
    );
    CREATE TABLE IF NOT EXISTS purged_products (
      product_id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      purged_at TEXT NOT NULL DEFAULT (datetime('now')),
      clicks INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS menus (
      id TEXT PRIMARY KEY, location TEXT NOT NULL, items TEXT NOT NULL DEFAULT '[]',
      title TEXT DEFAULT '', meta TEXT DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- TASK 18 unit 3 (owner ruling 2026-09-24): click-data integrity.
    -- click_rejections: refused events, counted silently. NO event payload
    -- and NO identifier beyond the salted client_hash (see click-integrity.ts).
    CREATE TABLE IF NOT EXISTS click_rejections (
      id TEXT PRIMARY KEY,
      reason TEXT NOT NULL,
      client_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_click_rejections_reason ON click_rejections(reason);
    CREATE INDEX IF NOT EXISTS idx_click_rejections_created ON click_rejections(created_at);
    -- click_rate_limits: fixed-window counters on the same salted client_hash.
    -- Not visitor identity: a non-reversible keyed hash, 60-second lifetime.
    CREATE TABLE IF NOT EXISTS click_rate_limits (
      client_hash TEXT PRIMARY KEY,
      window_start TEXT NOT NULL,
      hits INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY, user_id TEXT, action TEXT NOT NULL,
      entity_type TEXT DEFAULT '', entity_id TEXT DEFAULT '', details TEXT DEFAULT '',
      ip_address TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_activity_date ON activity_logs(created_at);
    CREATE TABLE IF NOT EXISTS contact_submissions (
      id TEXT PRIMARY KEY, name TEXT DEFAULT '', email TEXT NOT NULL,
      reason TEXT DEFAULT '', message TEXT NOT NULL, is_read INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS redirects (
      id TEXT PRIMARY KEY, from_path TEXT NOT NULL UNIQUE, to_url TEXT NOT NULL,
      status_code INTEGER DEFAULT 301, is_active INTEGER DEFAULT 1, hit_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
      content TEXT DEFAULT '', seo_title TEXT DEFAULT '', seo_description TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS page_views (
      id TEXT PRIMARY KEY, page_path TEXT NOT NULL, page_type TEXT DEFAULT '',
      entity_id TEXT DEFAULT '', referrer TEXT DEFAULT '', device TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_pageviews_date ON page_views(created_at);
    CREATE TABLE IF NOT EXISTS search_logs (
      id TEXT PRIMARY KEY, query TEXT NOT NULL, results_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_search_logs_created_at ON search_logs(created_at);

    -- Hero Carousel Slides
    CREATE TABLE IF NOT EXISTS hero_slides (
      id TEXT PRIMARY KEY,
      eyebrow TEXT DEFAULT '',
      headline TEXT DEFAULT '',
      description TEXT DEFAULT '',
      primary_cta_label TEXT DEFAULT '',
      primary_cta_url TEXT DEFAULT '',
      secondary_cta_label TEXT DEFAULT '',
      secondary_cta_url TEXT DEFAULT '',
      desktop_image TEXT DEFAULT '',
      tablet_image TEXT DEFAULT '',
      mobile_image TEXT DEFAULT '',
      background_color TEXT DEFAULT '#f8f6f3',
      text_alignment TEXT DEFAULT 'left',
      text_color TEXT DEFAULT 'dark',
      overlay_strength REAL DEFAULT 0,
      layout TEXT DEFAULT 'text-left',
      status TEXT DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
      sort_order INTEGER DEFAULT 0,
      start_date TEXT,
      end_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_hero_slides_status ON hero_slides(status);

    -- Hero Settings
    CREATE TABLE IF NOT EXISTS hero_settings (
      key TEXT PRIMARY KEY,
      value TEXT DEFAULT ''
    );

    -- Bulk background job & failure tracking
    CREATE TABLE IF NOT EXISTS bulk_jobs (
      kind       TEXT PRIMARY KEY,
      status     TEXT NOT NULL DEFAULT 'idle',
      state      TEXT NOT NULL DEFAULT '{}',
      note       TEXT NOT NULL DEFAULT '',
      started_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS bulk_job_failures (
      kind    TEXT NOT NULL,
      reason  TEXT NOT NULL,
      count   INTEGER NOT NULL DEFAULT 0,
      sample  TEXT NOT NULL DEFAULT '',
      last_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (kind, reason)
    );

    -- Click maintenance & login lockout tables
    CREATE TABLE IF NOT EXISTS click_maintenance (
      key TEXT PRIMARY KEY,
      last_run_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS login_lockouts (
      identifier TEXT PRIMARY KEY,
      fail_count INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_failure_at TEXT
    );
  `);

  // Migration: add 2FA columns if missing (for existing databases)
  try { db.exec(`ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { db.exec(`ALTER TABLE users ADD COLUMN two_factor_secret TEXT DEFAULT ''`); } catch {}

  /**
   * MARKETPLACE SYNC (owner, 2026-12-10: "whatever changes happens in any
   * marketplaces it should automatically updated in my website").
   *
   * Three columns on the row, one ledger beside it.
   *
   *   availability    what the marketplace last told us: 'in_stock',
   *                   'out_of_stock', or '' (unknown — the honest default, and
   *                   what every existing row keeps). NOT the same thing as
   *                   `status`: status is the owner's publication decision,
   *                   availability is a FACT about somebody else's shop, and
   *                   the two must never overwrite each other. A product that
   *                   runs out is still published — it just says so.
   *   price_updated_at  when the price we hold was last confirmed (not when the
   *                   row was edited). NULL until a sync confirms it.
   *   sync_source       the marketplace slug the facts came from ('ajio').
   *
   * The ledger, `product_market_sync`, holds one row per product per source:
   * the supplier's own product id, the last price seen, the previous price, the
   * timestamp, and the last error. It is what makes a price DROP provable —
   * "was 4,999, now 1,190" is a fact only if you kept the 4,999 — and what lets
   * a run resume after a partial failure without inventing state.
   */
  try { db.exec(`ALTER TABLE products ADD COLUMN availability TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE products ADD COLUMN sync_source TEXT DEFAULT ''`); } catch {}
  // price_updated_at already exists on fresh databases (schema above); older
  // hosts may lack it.
  try { db.exec(`ALTER TABLE products ADD COLUMN price_updated_at TEXT`); } catch {}
  /*
   * THE FEED SNAPSHOT.
   *
   * vCommission regenerates the campaign feed every 24 hours (dashboard, feed
   * 6a72d8e8…, 2026-12-10). If the download fails at 03:17 the right answer is
   * NOT to skip the day and NOT to keep writing from an arbitrarily old file —
   * it is to run from the last complete download and SAY how old it is, then
   * refuse once it is older than SYNC_CADENCE.maxSnapshotAgeHours.
   *
   * The file is stored gzip-compressed (a campaign feed is tens of megabytes of
   * text; compressed it is a few), so one kept download is cheap and the audit
   * trail is real rather than a promise. `complete` exists because a truncated
   * download parses as a smaller catalogue, which would otherwise look exactly
   * like a mass delisting.
   */
  db.exec(`
    CREATE TABLE IF NOT EXISTS product_market_sync (
      product_id TEXT NOT NULL,
      source TEXT NOT NULL,
      external_id TEXT DEFAULT '',
      /** The price we held BEFORE the most recent change. */
      previous_price REAL,
      /** What the marketplace said on the last successful check. */
      last_price REAL,
      last_availability TEXT DEFAULT '',
      currency TEXT DEFAULT '',
      /** Outcome of the most recent attempt: ok | failed | unavailable. */
      last_result TEXT DEFAULT '',
      last_error TEXT DEFAULT '',
      changed_at TEXT,
      checked_at TEXT,
      PRIMARY KEY (product_id, source)
    );
    CREATE INDEX IF NOT EXISTS idx_market_sync_source ON product_market_sync(source, last_result);

    CREATE TABLE IF NOT EXISTS marketplace_feed_snapshot (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      origin TEXT DEFAULT '',
      bytes INTEGER NOT NULL DEFAULT 0,
      row_count INTEGER NOT NULL DEFAULT 0,
      /** gzip of the exact bytes that were parsed — never a re-serialisation. */
      body BLOB,
      complete INTEGER NOT NULL DEFAULT 1,
      fetched_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_feed_snapshot_source
      ON marketplace_feed_snapshot(source, fetched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_products_availability ON products(availability) WHERE deleted_at IS NULL;
  `);

  // Migration: add the US affiliate URL column for the dual-store system
  // (amazon.com listing alongside the existing amazon.in one).
  try { db.exec(`ALTER TABLE products ADD COLUMN us_affiliate_url TEXT DEFAULT ''`); } catch {}
  // STORE NAME (owner, 2026-11-30): what the buy panel calls the shop behind
  // each destination. '' = derive it (the marketplace the URL names, or the
  // storefront the column serves for an opaque Amazon short link) — never
  // "Retailer", never the short-link host. See src/lib/store-labels.ts.
  try { db.exec(`ALTER TABLE products ADD COLUMN global_store_label TEXT DEFAULT ''`); } catch {}
  // Explicit merchant scope; publication is separately guarded by private evidence triggers below.
  try { db.exec(`ALTER TABLE products ADD COLUMN global_market_scope TEXT NOT NULL DEFAULT 'worldwide' CHECK(global_market_scope IN ('worldwide','us_only'))`); } catch {}
  try { db.exec(`ALTER TABLE products ADD COLUMN india_store_label TEXT DEFAULT ''`); } catch {}

  // UNIT J (owner, 2026-09-26): recorded image provenance. '' = UNVERIFIED —
  // flagged in the admin, never blocked. One of owner-photographed /
  // owner-generated / supplier-permissioned when recorded (validated by
  // normalizeImageSource in src/lib/image-provenance.tsx).
  try { db.exec(`ALTER TABLE products ADD COLUMN image_source TEXT DEFAULT ''`); } catch {}
  // COLLECTION RULES (owner 2026-12-11). A curated collection may be stocked by
  // hand (`rule_json` empty) or by a rule that selects from the live catalogue.
  // The rule is stored on the collection so the cron, the panel and a rebuild
  // all read the same definition — there is no second copy of "quiet luxury"
  // living in code that a hand-edit could drift from.
  try { db.exec(`ALTER TABLE collections ADD COLUMN rule_json TEXT DEFAULT ''`); } catch {}
  // When a rule last filled this collection, and how many it kept. Written on
  // every run so an empty collection can be told apart from one that has never
  // been run — those are different problems and used to look identical.
  try { db.exec(`ALTER TABLE collections ADD COLUMN last_filled_at TEXT`); } catch {}
  try { db.exec(`ALTER TABLE collections ADD COLUMN last_filled_count INTEGER DEFAULT 0`); } catch {}
  // UNIT P (owner ruling 2026-09-26): articles carry the SAME five basis
  // fields the product path uses — claim governance now extends to article
  // titles and excerpts (validateArticleClaims in src/lib/seo.ts refuses the
  // publish; the metadata path is the second net).
  try { db.exec(`ALTER TABLE articles ADD COLUMN test_period TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE articles ADD COLUMN test_method TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE articles ADD COLUMN reviewer_name TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE articles ADD COLUMN reviewer_date TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE articles ADD COLUMN verdict TEXT DEFAULT ''`); } catch {}
  // UNIT R (owner ruling 2026-09-26): products carry the SAME five basis
  // fields the article gate uses — claim governance now extends to every
  // emitted product description (meta/og, visible short description,
  // why_we_recommend, JSON-LD; validateProductClaims in src/lib/seo.ts
  // refuses the publish, the display gate is the second net).
  try { db.exec(`ALTER TABLE products ADD COLUMN test_period TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE products ADD COLUMN test_method TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE products ADD COLUMN reviewer_name TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE products ADD COLUMN reviewer_date TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE products ADD COLUMN verdict TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE media ADD COLUMN source TEXT DEFAULT ''`); } catch {}
  // Existing rows keep worldwide scope. Only a proof-backed staged transition can publish US-only.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS cj_us_namespace_insert
    BEFORE INSERT ON products WHEN lower(COALESCE(NEW.sku,'')) LIKE 'cj-7889430-%' AND NEW.global_market_scope<>'us_only'
    BEGIN SELECT RAISE(ABORT,'Reviewed CJ SKU requires US-only scope'); END;
    CREATE TRIGGER IF NOT EXISTS cj_us_namespace_update
    BEFORE UPDATE ON products WHEN lower(COALESCE(NEW.sku,'')) LIKE 'cj-7889430-%' AND NEW.global_market_scope<>'us_only'
    BEGIN SELECT RAISE(ABORT,'Reviewed CJ SKU requires US-only scope'); END;
    CREATE TRIGGER IF NOT EXISTS cj_us_no_direct_publish
    BEFORE INSERT ON products WHEN NEW.global_market_scope='us_only' AND NEW.status='published'
    BEGIN SELECT RAISE(ABORT,'US-only publication requires a reviewed staged source'); END;
    CREATE TRIGGER IF NOT EXISTS cj_us_no_scope_broadening
    BEFORE UPDATE ON products WHEN OLD.global_market_scope='us_only' AND NEW.global_market_scope<>'us_only'
    BEGIN SELECT RAISE(ABORT,'US-only market expansion requires separate review'); END;
    CREATE TRIGGER IF NOT EXISTS cj_us_evidence_publish
    BEFORE UPDATE ON products WHEN NEW.global_market_scope='us_only' AND NEW.status='published'
    BEGIN
      SELECT RAISE(ABORT,'US-only publication requires exact verified source and local media') WHERE
        NEW.currency<>'USD' OR COALESCE(NEW.global_active,0)<>1 OR COALESCE(NEW.india_active,1)<>0 OR
        COALESCE(NEW.india_affiliate_url,'')<>'' OR COALESCE(NEW.us_affiliate_url,'')<>'' OR COALESCE(NEW.affiliate_url,'')<>'' OR
        COALESCE(NEW.sync_source,'')<>'' OR COALESCE(NEW.canonical_url,'')<>'' OR COALESCE(NEW.image_source,'')<>'supplier-permissioned' OR
        COALESCE(NEW.thumbnail,'') NOT IN ('',NEW.primary_image) OR COALESCE(NEW.additional_retailers,'[]')<>'[]' OR
        COALESCE(NEW.gallery_images,'[]') NOT IN ('[]',json_array(NEW.primary_image)) OR
        COALESCE(NEW.global_affiliate_network,'')<>'CJ Affiliate' OR COALESCE(NEW.global_store_label,'')<>'Abracadabra NYC' OR
        NOT EXISTS(SELECT 1 FROM cj_us_source_evidence e JOIN media m ON m.id=json_extract(e.evidence,'$.media_id')
          WHERE e.product_id=NEW.id AND json_extract(e.evidence,'$.version')='alaya-cj-us-source-v1'
          AND json_extract(e.evidence,'$.program_id')='7889430'
          AND NEW.sku='CJ-7889430-'||json_extract(e.evidence,'$.source_product_id')
          AND NEW.name=json_extract(e.evidence,'$.source_title')
          AND NEW.global_affiliate_url=json_extract(e.evidence,'$.tracking_url')
          AND NEW.current_price=json_extract(e.evidence,'$.effective_price')
          AND NEW.primary_image=m.url AND m.source='supplier-permissioned' AND m.uploaded_by=e.reviewed_by
          AND NEW.availability='in_stock' AND NEW.price_updated_at=json_extract(e.evidence,'$.provider_modified_at'));
    END;
  `);
  // UNIT AE (owner-approved grid, 2026-09-28): recorded image provenance for
  // CATEGORY rows — the same validator family as the Unit J product column
  // ('' = UNVERIFIED, flagged never blocked; owner-generated is the grid's
  // birth value, set in the ONE reconciliation, not backfilled on legacy rows).
  try { db.exec(`ALTER TABLE categories ADD COLUMN image_source TEXT DEFAULT ''`); } catch {}
  // Art Studio (owner ruling 2026-11-21): a banner is its own slot, not a second
  // use of the tile image. Nullable, no default, so an unset banner leaves the
  // storefront byte-identical — the render falls back to `image`.
  try { db.exec(`ALTER TABLE categories ADD COLUMN banner_image TEXT DEFAULT NULL`); } catch {}
  try { db.exec(`ALTER TABLE categories ADD COLUMN banner_image_mobile TEXT DEFAULT NULL`); } catch {}
  try { db.exec(`ALTER TABLE categories ADD COLUMN banner_focus TEXT DEFAULT NULL`); } catch {}
  // JOB B (owner, 2026-11-20): chrome visibility is the OWNER's switch, not a
  // side effect of catalogue state. Default 1 keeps every published department
  // in the nav; the admin Storefront Chrome screen flips it.
  try { db.exec(`ALTER TABLE categories ADD COLUMN show_in_nav INTEGER NOT NULL DEFAULT 1`); } catch {}
  // JOB B: the menus table predates a column for the column TITLE (Shop /
  // Discover / Company / Legal) and for per-location meta (the Discover
  // department limit). Additive and idempotent.
  try { db.exec(`ALTER TABLE menus ADD COLUMN title TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE menus ADD COLUMN meta TEXT DEFAULT '{}'`); } catch {}

  migratePriceCacheToDualStore(db);
  // Index must be created only after the dual-store migration (a v1 table has
  // no `store` column yet, so CREATE INDEX would fail mid-migration).
  try { db.exec('CREATE INDEX IF NOT EXISTS idx_amazon_price_cache_store ON amazon_price_cache(store)'); } catch { /* ignore */ }

  // UNIT W (owner rulings 2026-09-28): converge the category tree on the
  // 15-main target taxonomy — new mains created, retired mains demoted,
  // Furniture promoted, conflict subs re-parented by content. Idempotent;
  // never renames a slug, deletes a row or touches a product. The ONE
  // implementation lives in category-taxonomy.ts.
  applyCategoryTaxonomy(db);

  // OWNER REQUEST (2026-11-30): the "Baby & Nursery" department he asked for.
  // Runs AFTER the taxonomy pass so the row is born owner-owned (owner_edited=1)
  // and every later boot leaves it alone — see owner-requested-categories.ts.
  // Idempotent by slug; a row he has since edited is never touched.
  try { ensureOwnerRequestedCategories(db); } catch (e) { console.error('[owner-categories]', e); }

  // UNIT AC1 (owner ruling 2026-09-28): the hero CTA repoint, target-only,
  // value-guarded — prod rows predate the ruled targets and INSERT OR
  // IGNORE never updates an existing row. The refresh moves ONLY
  // primary_cta_url where eyebrow AND the exact legacy URL both match.
  refreshHeroSlideCtas(db);

  // FIND-1 (2026-12-09): the discovery cache. TWO NEW TABLES ONLY — no
  // existing table is altered, no row is touched. Purely additive, so the
  // migration is reversible by dropping these two tables and nothing else.
  applyDiscoverySchema(db);

  // Central automation & audited assistant tables (additive).
  applyAutomationSchema(db);

  return db;
}

/**
 * Schema for scheduled/manual platform automations and audited assistant actions.
 */
function applyAutomationSchema(db: ReturnType<typeof getDb>): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS automation_jobs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'products',
      description TEXT NOT NULL DEFAULT '',
      schedule TEXT NOT NULL,
      interval_minutes INTEGER NOT NULL DEFAULT 60,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      max_retries INTEGER NOT NULL DEFAULT 2,
      backoff_ms INTEGER NOT NULL DEFAULT 500,
      last_run_at TEXT,
      last_outcome TEXT DEFAULT '',
      last_error TEXT DEFAULT '',
      running_since TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS automation_runs (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'manual',
      status TEXT NOT NULL DEFAULT 'running',
      attempts INTEGER NOT NULL DEFAULT 1,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      summary_json TEXT DEFAULT '{}',
      error_details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_automation_runs_job ON automation_runs(job_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS assistant_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT DEFAULT '',
      actor_name TEXT DEFAULT '',
      question TEXT NOT NULL,
      action_name TEXT DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'diagnose',
      target_ids_json TEXT DEFAULT '[]',
      before_snapshot_json TEXT DEFAULT '{}',
      after_snapshot_json TEXT DEFAULT '{}',
      outcome TEXT NOT NULL DEFAULT 'ok',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_assistant_audit_created ON assistant_audit_logs(created_at DESC);
  `);
}

/**
 * FIND-1 schema — image/text discovery.
 *
 * `discovery_cache` holds one row per (provider, model, mode) so the monthly
 * free tier is spent once per distinct piece of work rather than once per
 * visitor. It is a CACHE: deleting the whole table costs money, never
 * correctness — every miss recomputes from the product row.
 *
 * Deliberately NOT a vector store. The embedding matrix is rebuilt from this
 * table into a Float32Array at runtime (see discovery/vector-index.ts); for a
 * catalogue in the thousands that is far cheaper than a per-query scan and
 * keeps the schema free of provider-specific column types, which is what lets
 * the provider be swapped without a migration.
 */
function applyDiscoverySchema(db: ReturnType<typeof getDb>): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS discovery_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      -- 'text' (product embedding) | 'image' (product image embedding) | 'query'
      kind TEXT NOT NULL,
      subject TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      dim INTEGER NOT NULL,
      vector BLOB NOT NULL,
      inputs TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE (kind, subject, provider, model)
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS discovery_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT DEFAULT (datetime('now')),
      mode TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      status TEXT NOT NULL,
      failure_reason TEXT,
      candidates INTEGER,
      results INTEGER,
      latency_ms INTEGER
    );
  `);
  /**
   * `CREATE TABLE IF NOT EXISTS` DOES NOT ALTER AN EXISTING TABLE.
   *
   * THE DEFECT (owner, 2026-12-12 — "its moving but same thing ... Index coverage
   * 0 / 56954, its not hapenning"):
   *
   * Production carries a `discovery_cache` created by an older release with only
   * (kind, subject, vector, created_at) — no provider, model, dim or inputs.
   * `IF NOT EXISTS` therefore did nothing at all, and EVERY vector write failed
   * with "table discovery_cache has no column named provider".
   *
   * The write error was swallowed by an empty catch and the counter incremented on
   * the ATTEMPT, so the backfill reported "Indexing… round 13" while the index
   * stayed at zero. Reproduced against that legacy schema before fixing:
   *
   *     init threw: SqliteError: no such column: provider
   *     cachePut → { ok: false, error: "table discovery_cache has no column named provider" }
   *
   * The fix is a real additive migration. The table is a CACHE by design
   * (rebuildable from the catalogue at the cost of API calls), so a safe default
   * is enough — and `dim` is DERIVED from the stored blob length rather than
   * invented.
   */
  migrateDiscoveryCacheColumns(db);

  // Cheap lookups: "is this product cached for this model" runs per row.
  db.exec('CREATE INDEX IF NOT EXISTS idx_discovery_cache_lookup ON discovery_cache (kind, provider, model)');
  applyLexicalIndex(db);
  db.exec('CREATE INDEX IF NOT EXISTS idx_discovery_events_created ON discovery_events (created_at)');
}

/**
 * Add the columns a pre-existing `discovery_cache` may be missing.
 *
 * Idempotent and purely additive: it never drops, renames or rewrites a row. A
 * legacy vector is marked provider/model `legacy` so it can never be mistaken for
 * a vector from the configured model — a row that does not name the model that
 * produced it must not be served as if it did.
 */
function migrateDiscoveryCacheColumns(db: ReturnType<typeof getDb>): void {
  let existing: Set<string>;
  try {
    existing = new Set(
      (db.prepare('PRAGMA table_info(discovery_cache)').all() as Array<{ name: string }>).map((c) => c.name),
    );
  } catch {
    return;
  }
  if (existing.size === 0) return;

  const add = (name: string, ddl: string) => {
    if (!existing.has(name)) db.exec(`ALTER TABLE discovery_cache ADD COLUMN ${name} ${ddl}`);
  };
  add('kind', "TEXT NOT NULL DEFAULT 'text'");
  add('subject', "TEXT NOT NULL DEFAULT ''");
  add('provider', "TEXT NOT NULL DEFAULT 'legacy'");
  add('model', "TEXT NOT NULL DEFAULT 'legacy'");
  add('dim', 'INTEGER NOT NULL DEFAULT 0');
  add('inputs', 'TEXT');
  add('created_at', "TEXT DEFAULT (datetime('now'))");

  try {
    // 4 bytes per float — measured, not guessed.
    db.exec('UPDATE discovery_cache SET dim = LENGTH(vector) / 4 WHERE dim = 0 AND vector IS NOT NULL');
  } catch {
    /* nothing stored, nothing to derive */
  }

  // A legacy table may also lack the UNIQUE constraint the upsert relies on;
  // without it every write is refused. Duplicate legacy rows can block it, which
  // is why this is best-effort rather than fatal.
  try {
    db.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_discovery_cache_unique ON discovery_cache (kind, subject, provider, model)',
    );
  } catch {
    /* duplicates present: inserts still work, they just do not conflict */
  }
}

/**
 * LEXICAL SEARCH INDEX (audit 2026-12-09).
 *
 * The "similar products" and "describe it" paths ranked a hashed bag-of-words
 * over 262 of 56,954 published products and answered a white ceramic vase with
 * window curtains. The measured replacement is BM25: this external-content FTS5
 * table mirrors the four columns a product is actually about, and SQLite
 * answers from its own index in 0-2 ms.
 *
 * THREE THINGS THAT MAKE THIS SAFE:
 *
 *  1. EXTERNAL CONTENT (`content='products'`), so the text is stored once, in
 *     `products`. Dropping this table loses no data and re-running the rebuild
 *     restores it exactly.
 *  2. TRIGGERS, so an import, an edit, an unpublish or a soft delete keeps the
 *     index in step without any writer remembering to. A stale index that
 *     returns deleted products would be worse than no index.
 *  3. IDEMPOTENT REBUILD, guarded on row count. On an existing production
 *     database this table is born empty, so the first boot after deploy pays
 *     one full rebuild (measured: 4.7 s for 56.8k rows, 46 MB) and every boot
 *     after that pays nothing.
 *
 * When FTS5 is missing from the runtime (some shared-host SQLite builds omit
 * it), this whole block is skipped: the site keeps working, similarity falls
 * back to the vector path, and nothing throws at boot.
 */
function applyLexicalIndex(db: ReturnType<typeof getDb>): void {
  /**
   * NOTE ON `pid`: `products.id` is a TEXT uuid in this schema, and FTS5's
   * external-content mode requires an INTEGER rowid. So this is a standalone
   * index with the id carried in an UNINDEXED column, joined back on `p.id`.
   * The cost is that the text is stored twice (measured: 46 MB for 56.8k
   * products); the benefit is correct joins instead of a silent cast of a uuid
   * to 0, which would have made every product share one row.
   */
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS product_search USING fts5(
        pid UNINDEXED, name, brand, category, subcategory, description,
        tokenize='porter unicode61'
      );
    `);
  } catch {
    // FTS5 not compiled into this SQLite. Leave the module's availability probe
    // to answer "no" and let the caller degrade honestly.
    return;
  }

  const rowBody = (r: string) => `
        ${r}.id,
        COALESCE(${r}.name, ''),
        COALESCE((SELECT name FROM brands WHERE id = ${r}.brand_id), ''),
        COALESCE((SELECT name FROM categories WHERE id = ${r}.category_id), ''),
        COALESCE((SELECT name FROM categories WHERE id = ${r}.subcategory_id), ''),
        COALESCE(${r}.short_description, '') || ' ' || COALESCE(${r}.why_we_recommend, '') || ' ' || COALESCE(${r}.tags, '')`;

  // Migrate legacy FTS triggers that deleted by unindexed `pid` (O(N) scan per
  // update/click) to O(log N) `rowid = old.rowid` triggers.
  try {
    const existingTrig = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'products_search_au'").get() as { sql?: string } | undefined;
    if (existingTrig?.sql && !existingTrig.sql.includes('WHERE rowid = old.rowid')) {
      db.exec(`
        DROP TRIGGER IF EXISTS products_search_ai;
        DROP TRIGGER IF EXISTS products_search_ad;
        DROP TRIGGER IF EXISTS products_search_au;
        DROP TRIGGER IF EXISTS brands_search_au;
        DROP TRIGGER IF EXISTS categories_search_au;
        DELETE FROM product_search;
      `);
    }
  } catch {
    /* best-effort upgrade of derived FTS index triggers */
  }

  // Triggers keep the index in step with every writer: an import, a panel edit,
  // an unpublish or a soft delete. Keyed on products.rowid for O(log N) updates.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS products_search_ai AFTER INSERT ON products BEGIN
      INSERT INTO product_search(rowid, pid, name, brand, category, subcategory, description)
      VALUES (new.rowid, ${rowBody('new')});
    END;
  `);
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS products_search_ad AFTER DELETE ON products BEGIN
      DELETE FROM product_search WHERE rowid = old.rowid;
    END;
  `);
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS products_search_au AFTER UPDATE OF name, brand_id, category_id, subcategory_id, short_description, why_we_recommend, tags ON products BEGIN
      DELETE FROM product_search WHERE rowid = old.rowid;
      INSERT INTO product_search(rowid, pid, name, brand, category, subcategory, description)
      VALUES (new.rowid, ${rowBody('new')});
    END;
  `);
  // A rename would otherwise leave the index quoting a name that no longer
  // exists. `products` is not written to here.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS brands_search_au AFTER UPDATE OF name ON brands BEGIN
      UPDATE product_search SET brand = new.name
       WHERE rowid IN (SELECT rowid FROM products WHERE brand_id = new.id);
    END;
  `);
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS categories_search_au AFTER UPDATE OF name ON categories BEGIN
      UPDATE product_search SET category = new.name
       WHERE rowid IN (SELECT rowid FROM products WHERE category_id = new.id);
      UPDATE product_search SET subcategory = new.name
       WHERE rowid IN (SELECT rowid FROM products WHERE subcategory_id = new.id);
    END;
  `);

  // One-shot rebuild for a database that predates this table (the production
  // one does). A row-count mismatch is the only cheap signal available, and on
  // an up-to-date database this whole block costs two index-free counts.
  try {
    const indexed = (db.prepare('SELECT COUNT(*) AS n FROM product_search').get() as { n: number }).n;
    const products = (db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number }).n;
    if (indexed !== products) {
      db.exec('DELETE FROM product_search');
      db.exec(`
        INSERT INTO product_search(rowid, pid, name, brand, category, subcategory, description)
        SELECT p.rowid, ${rowBody('p')} FROM products p
      `);
    }
  } catch {
    /* a rebuild is an optimisation, never a boot requirement */
  }
}

/**
 * Dual-store migration for amazon_price_cache.
 *
 * v1 schema keyed the cache by asin alone (India-only). v2 needs a composite
 * key (store, asin) so the same ASIN can exist for amazon.in and amazon.com.
 * SQLite cannot alter a PRIMARY KEY, so we rebuild the table: create the new
 * shape, copy existing rows with store='in', drop the old one.
 */
export function migratePriceCacheToDualStore(db: any) {
  try {
    const cols = db.prepare('PRAGMA table_info(amazon_price_cache)').all() as any[];
    if (!cols || cols.length === 0) return; // table not created yet
    const hasStore = cols.some((c: any) => c.name === 'store');
    if (hasStore) return; // already migrated

    db.exec(`
      BEGIN;
      CREATE TABLE amazon_price_cache_v2 (
        store TEXT NOT NULL DEFAULT 'in',
        asin TEXT NOT NULL,
        ok INTEGER NOT NULL DEFAULT 0,
        payload TEXT NOT NULL DEFAULT '{}',
        error_code TEXT DEFAULT '',
        error_message TEXT DEFAULT '',
        fetched_at TEXT NOT NULL,
        PRIMARY KEY (store, asin)
      );
      INSERT INTO amazon_price_cache_v2 (store, asin, ok, payload, error_code, error_message, fetched_at)
        SELECT 'in', asin, ok, payload, error_code, error_message, fetched_at FROM amazon_price_cache;
      DROP TABLE amazon_price_cache;
      ALTER TABLE amazon_price_cache_v2 RENAME TO amazon_price_cache;
      CREATE INDEX IF NOT EXISTS idx_amazon_price_cache_store ON amazon_price_cache(store);
      COMMIT;
    `);
  } catch (e) {
    // If anything above fails (e.g. already migrated mid-way), roll back so the
    // old table remains usable rather than leaving a half-migrated state.
    try { db.exec('ROLLBACK'); } catch { /* no active transaction */ }
    console.error('amazon_price_cache dual-store migration failed:', (e as Error)?.message);
  }
}

export function seedRoles() {
  const db = getDb();
  if ((db.prepare('SELECT COUNT(*) as cnt FROM roles').get() as any).cnt > 0) return;
  const roles = [
    { name: 'super_admin', permissions: JSON.stringify({ all: true }) },
    { name: 'admin', permissions: JSON.stringify({ products: true, content: true, settings: true, analytics: true }) },
    { name: 'editor', permissions: JSON.stringify({ articles: true, products: true, collections: true }) },
    { name: 'content_manager', permissions: JSON.stringify({ articles: true, products_content: true }) },
    { name: 'analyst', permissions: JSON.stringify({ analytics: true }) },
  ];
  const stmt = db.prepare('INSERT OR IGNORE INTO roles (id, name, permissions) VALUES (?, ?, ?)');
  for (const r of roles) stmt.run(uuid(), r.name, r.permissions);
}

export function seedAdmin() {
  const db = getDb();
  if ((db.prepare('SELECT COUNT(*) as cnt FROM users').get() as any).cnt > 0) return;

  const seedPassword = process.env.ADMIN_SEED_PASSWORD;
  if (!seedPassword) {
    console.warn('ADMIN_SEED_PASSWORD not set. Skipping admin user creation.');
    console.warn('Set ADMIN_SEED_PASSWORD in .env to create the initial admin account.');
    return;
  }
  if (seedPassword.length < 12 || Buffer.byteLength(seedPassword, 'utf8') > 72) {
    console.warn('ADMIN_SEED_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes. Skipping admin creation.');
    return;
  }

  const role = db.prepare("SELECT id FROM roles WHERE name = 'super_admin'").get() as any;
  if (!role) return;
  db.prepare('INSERT OR IGNORE INTO users (id, email, username, password_hash, first_name, last_name, role_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuid(), 'Alayainsider@gmail.com', 'admin', bcryptjs.hashSync(seedPassword, 10), 'Alaya', 'Insider', role.id);
  console.log('Admin user created (or already exists): Alayainsider@gmail.com');
}

export function seedHomepageSections() {
  const db = getDb();
  if ((db.prepare('SELECT COUNT(*) as cnt FROM homepage_sections').get() as any).cnt > 0) return;
  const sections = [
    { key: 'announcement', title: 'New: Summer essentials now curated — Explore the collection', content: '{"link":"/collections","is_dismissible":true}', order: 0 },
    { key: 'hero', title: 'Everyday Finds, Better Chosen.', content: '{"subtitle":"Curated products worth discovering, from everyday essentials to considered upgrades.","primary_cta":"Explore the Collection","primary_cta_link":"/products","secondary_cta":"Read Our Guides","secondary_cta_link":"/journal"}', order: 1 },
    { key: 'featured_categories', title: 'Shop by Category', content: '{"subtitle":"Browse our curated selections"}', order: 2 },
    { key: 'trending', title: 'Trending Picks', content: '{"subtitle":"Curated picks from our editors"}', order: 3 },
    { key: 'editors_picks', title: "Editor\\'s Picks", content: '{"subtitle":"Hand-selected by our editorial team"}', order: 4 },
    { key: 'popular', title: 'Popular Products', content: '{"subtitle":"Most viewed this month"}', order: 5 },
    { key: 'collections', title: 'Curated For You', content: '{"subtitle":"Thoughtfully grouped collections"}', order: 6 },
    { key: 'guides', title: 'Smart Shopping Guides', content: '{"subtitle":"Practical advice to help you choose well"}', order: 7 },
    { key: 'destinations', title: 'Shop Where It Works Best for You', content: '{"subtitle":"Choose the shopping experience that matches your location.","global_heading":"Shop Worldwide","global_desc":"One smart link takes you to the Amazon store available in your region.","global_cta":"Explore Global Options","india_heading":"Shop in India","india_desc":"Explore local availability and pricing through our India shopping experience.","india_cta":"Explore India"}', order: 8 },
    { key: 'newsletter', title: 'Get the Good Finds First', content: '{"subtitle":"One useful email with curated products, shopping guides and new discoveries.","cta_text":"Join Free"}', order: 9 },
  ];
  const stmt = db.prepare('INSERT OR IGNORE INTO homepage_sections (id, section_key, title, content, sort_order, is_visible) VALUES (?, ?, ?, ?, ?, 1)');
  for (const s of sections) stmt.run(uuid(), s.key, s.title, s.content, s.order);
}

export function seedSettings() {
  const db = getDb();
  // 2026-11-26: this used to be `if (count > 0) return`, which meant a live
  // database that was seeded once could NEVER gain a new settings key — the six
  // business-detail keys added today would simply never exist on production, and
  // the Organization node would stay incomplete no matter what the owner typed.
  // The inserts are INSERT OR IGNORE on the key, so an existing database gains
  // the missing keys while every value the owner has edited is left untouched.
  const settings = [
    { key: 'site_name', value: 'Alaya Insider', group: 'general' },
    { key: 'site_tagline', value: 'Everyday Finds, Better Chosen.', group: 'general' },
    { key: 'site_description', value: 'Curated products, honest comparisons, and practical recommendations.', group: 'general' },
    { key: 'site_url', value: 'https://alayainsider.com', group: 'general' },
    { key: 'contact_email', value: 'hello@alayainsider.com', group: 'general' },
    // Agent-readiness (2026-11-26): the business facts an assistant needs to
    // answer "how do I reach them / where are they". Empty by default — the
    // owner fills them in Admin -> Settings and the Organization node picks
    // them up on the next request. Nothing is invented here.
    // Owner decision 2026-11-26: publish the CITY level only — no street, no
    // postal code, no telephone. "Alaya Insider ships to readers worldwide and
    // operates from Bengaluru" is the claim the business makes; the exact street
    // is no business of a crawler's. Every one of these is editable in
    // Admin -> Settings, and only non-empty values reach the JSON-LD.
    { key: 'contact_phone', value: '', group: 'business' },
    { key: 'business_street', value: '', group: 'business' },
    { key: 'business_city', value: 'Bengaluru', group: 'business' },
    { key: 'business_region', value: 'Karnataka', group: 'business' },
    { key: 'business_postal_code', value: '', group: 'business' },
    { key: 'business_country', value: 'IN', group: 'business' },
    { key: 'affiliate_disclosure', value: 'We may earn a commission from qualifying purchases made through links on this site. This does not affect the price you pay.', group: 'affiliate' },
    { key: 'default_currency', value: 'USD', group: 'general' },
    { key: 'social_twitter', value: '', group: 'social' },
    { key: 'social_instagram', value: '', group: 'social' },
    { key: 'social_pinterest', value: '', group: 'social' },
    { key: 'social_youtube', value: '', group: 'social' },
    { key: 'social_linkedin', value: '', group: 'social' },
    { key: 'social_facebook', value: '', group: 'social' },
    { key: 'analytics_id', value: '', group: 'analytics' },
    { key: 'maintenance_mode', value: 'false', group: 'system' },
    // Destination settings
    { key: 'dest_global_name', value: 'Shop Worldwide', group: 'destinations' },
    { key: 'dest_global_heading', value: 'Shop Worldwide', group: 'destinations' },
    { key: 'dest_global_desc', value: 'One smart link takes you to the Amazon store available in your region.', group: 'destinations' },
    { key: 'dest_global_cta', value: 'Explore Global Options', group: 'destinations' },
    { key: 'dest_india_name', value: 'Shop in India', group: 'destinations' },
    { key: 'dest_india_heading', value: 'Shop in India', group: 'destinations' },
    { key: 'dest_india_desc', value: 'Explore local availability and pricing through our India shopping experience.', group: 'destinations' },
    { key: 'dest_india_cta', value: 'Explore India', group: 'destinations' },
    { key: 'dest_section_heading', value: 'Choose Your Shopping Destination', group: 'destinations' },
    { key: 'dest_section_desc', value: 'Pick the shopping experience that works best for you.', group: 'destinations' },
    { key: 'dest_disclaimer', value: 'Prices, availability and regional selection may vary.', group: 'destinations' },
  ];
  const stmt = db.prepare('INSERT OR IGNORE INTO site_settings (key, value, group_name) VALUES (?, ?, ?)');
  for (const s of settings) stmt.run(s.key, s.value, s.group);
}

export function seedHeroSlides() {
  const db = getDb();
  if ((db.prepare('SELECT COUNT(*) as cnt FROM hero_slides').get() as any).cnt > 0) return;

  const slides = [
    { eyebrow: 'CURATED THIS SEASON', headline: 'Everyday Finds, Better Chosen', description: 'Discover useful pieces for work, home and everything in between.', primary_cta_label: 'Explore the Collection', primary_cta_url: '/products', secondary_cta_label: 'Browse New Finds', secondary_cta_url: '/collections', bg: '#f0eff5', layout: 'text-left' },
    { eyebrow: 'STYLE EDIT', headline: 'Easy Pieces Worth Repeating', description: 'Practical fashion picks designed for everyday wardrobes.', primary_cta_label: 'Explore Fashion', primary_cta_url: '/category/fashion', secondary_cta_label: '', secondary_cta_url: '', bg: '#f5f0eb', layout: 'text-left' },
    // UNIT AC1 (owner ruling 2026-09-28): CTAs repointed TARGET-ONLY to the
    // ruled mains (headline/description/label untouched). UNIT AS-1
    // SUPERSESSION BY NAME (owner master plan 2026-10-03): AC1's second
    // target /category/luggage-bags is DRIFT — never resurrected — so the
    // seed is born correct on /category/travel (the plan dept) instead
    // (the boot repoint in hero-slide-ctas.ts moves PROD rows that still
    // carry luggage-bags; a fresh host must not need a second boot).
    { eyebrow: 'HOME EDIT', headline: 'Small Changes. A Better Home.', description: 'Thoughtful upgrades for spaces that feel more like you.', primary_cta_label: 'Explore Home', primary_cta_url: '/category/home-kitchen', secondary_cta_label: '', secondary_cta_url: '', bg: '#eef2eb', layout: 'text-left' },
    { eyebrow: 'TRAVEL EDIT', headline: 'Pack Better. Travel Lighter.', description: 'Smart essentials for weekends away and longer journeys.', primary_cta_label: 'Explore Travel', primary_cta_url: '/category/travel', secondary_cta_label: '', secondary_cta_url: '', bg: '#ebe9f0', layout: 'text-left' },
    { eyebrow: 'BEAUTY PICKS', headline: 'Simple Additions, Better Routines', description: 'Curated beauty essentials worth making room for.', primary_cta_label: 'Explore Beauty', primary_cta_url: '/category/beauty', secondary_cta_label: '', secondary_cta_url: '', bg: '#f5eeee', layout: 'text-left' },
    { eyebrow: 'SMART LIVING', headline: 'Useful Tech Without the Noise', description: 'Practical gadgets and everyday upgrades selected with purpose.', primary_cta_label: 'Explore Tech', primary_cta_url: '/category/electronics', secondary_cta_label: '', secondary_cta_url: '', bg: '#edf0f5', layout: 'text-left' },
  ];

  const s = db.prepare(`INSERT OR IGNORE INTO hero_slides (id, eyebrow, headline, description, primary_cta_label, primary_cta_url, secondary_cta_label, secondary_cta_url, background_color, layout, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`);
  slides.forEach((sl, i) => s.run(uuid(), sl.eyebrow, sl.headline, sl.description, sl.primary_cta_label, sl.primary_cta_url, sl.secondary_cta_label, sl.secondary_cta_url, sl.bg, sl.layout, i));

  // Hero settings
  const hs = db.prepare("INSERT OR IGNORE INTO hero_settings (key, value) VALUES (?, ?)");
  hs.run('autoplay', 'true');
  hs.run('interval', '5000');
  hs.run('transition', 'fade');
  hs.run('transition_duration', '500');
}

export function seedArticleCategories() {
  const db = getDb();
  if ((db.prepare('SELECT COUNT(*) as cnt FROM article_categories').get() as any).cnt > 0) return;
  const cats = ['Buying Guides', 'Product Reviews', 'Comparisons', 'How To', 'Trends', 'Ideas', 'Inspiration'];
  const stmt = db.prepare('INSERT OR IGNORE INTO article_categories (id, name, slug) VALUES (?, ?, ?)');
  for (const c of cats) stmt.run(uuid(), c, c.toLowerCase().replace(/\s+/g, '-'));
}

export function seedPages() {
  const db = getDb();
  // NOTE: the early-return below guards only the INSERT path (fresh DBs).
  // The template REFRESH at the end of this function must run on EVERY boot,
  // including pre-populated databases (that is its whole purpose on prod).
  if ((db.prepare('SELECT COUNT(*) as cnt FROM pages').get() as any).cnt > 0) {
    refreshTemplatePages(db);
    return;
  }
  const pages = [
    { slug: 'affiliate-disclosure', title: 'Affiliate Disclosure', content: '<p><strong>As an Amazon Associate I earn from qualifying purchases.</strong></p><h2>How We Fund This Site</h2><p>Alaya Insider is reader-supported. When you purchase through links on our site, we may earn an affiliate commission at no additional cost to you.</p><p>This commission helps us maintain and improve the site, research products, and continue providing editorial recommendations.</p><h3>Our Editorial Independence</h3><p>Affiliate relationships do not influence our editorial decisions. We recommend products based on research, testing when possible, and editorial judgment — not commission rates.</p><h3>How Affiliate Links Work</h3><p>When you click a product link on our site and make a purchase, the retailer may pay us a small commission. The price you pay remains the same whether you use our link or not.</p><p>We clearly label affiliate links and include disclosures on pages where affiliate links appear.</p>' },
    { slug: 'privacy-policy', title: 'Privacy Policy', content: '<h2>Privacy Policy</h2><p>This privacy policy describes how Alaya Insider collects, uses, and protects your information.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p><h2>Cookies</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out. If you use the admin area, the site also keeps a copy of your login token in your browser\'s local storage until you sign out; visitors get no local storage entries.</p><h2>Affiliate links</h2><p>Some links on this site are affiliate links, including links to Amazon. If you click one and buy something, we may earn a commission at no additional cost to you. We do not see your order, your payment details or your personal information.</p>' },
    { slug: 'terms', title: 'Terms of Service', content: '<h2>Terms of Service</h2><p>By using Alaya Insider, you agree to these terms.</p><p>This is a template. Please review and customize with legal counsel before launching.</p>' },
    { slug: 'cookie-policy', title: 'Cookie Policy', content: '<h2>Cookie Policy</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out. If you use the admin area, the site also keeps a copy of your login token in your browser\'s local storage until you sign out; visitors get no local storage entries.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p>' },
  ];
  const stmt = db.prepare('INSERT OR IGNORE INTO pages (id, slug, title, content) VALUES (?, ?, ?, ?)');
  for (const p of pages) stmt.run(uuid(), p.slug, p.title, p.content);
  refreshTemplatePages(db);
}

/**
 * TASK 18 unit 5 (owner rulings 2026-09-24): the privacy/cookie pages
 * shipped as agent boilerplate; the owner approved final copy. Prod rows
 * already exist, so INSERT OR IGNORE alone would never deliver it. This
 * refresh updates a seeded page ONLY while its content is still the exact
 * old template text — an owner-edited row (any other content) is never
 * touched. Idempotent: after one refresh the condition no longer matches.
 * Runs on EVERY seedPages() call (both the fresh-DB path and the
 * already-populated path above).
 */
function refreshTemplatePages(db: ReturnType<typeof getDb>): void {
  const refreshes: Array<{ slug: string; from: string; to: string }> = [
    {
      slug: 'privacy-policy',
      from: '<h2>Privacy Policy</h2><p>This privacy policy describes how Alaya Insider collects, uses, and protects your information.</p><p>This is a template. Please review and customize with legal counsel before launching.</p>',
      to: '<h2>Privacy Policy</h2><p>This privacy policy describes how Alaya Insider collects, uses, and protects your information.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p><h2>Cookies</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out. If you use the admin area, the site also keeps a copy of your login token in your browser\'s local storage until you sign out; visitors get no local storage entries.</p><h2>Affiliate links</h2><p>Some links on this site are affiliate links, including links to Amazon. If you click one and buy something, we may earn a commission at no additional cost to you. We do not see your order, your payment details or your personal information.</p>',
    },
    {
      slug: 'cookie-policy',
      from: '<h2>Cookie Policy</h2><p>We use cookies to improve your experience on our site.</p><p>This is a template. Please review and customize with legal counsel before launching.</p>',
      to: '<h2>Cookie Policy</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out. If you use the admin area, the site also keeps a copy of your login token in your browser\'s local storage until you sign out; visitors get no local storage entries.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p>',
    },
  ];
  const update = db.prepare('UPDATE pages SET content = ?, updated_at = datetime(\'now\') WHERE slug = ? AND content = ?');
  for (const r of refreshes) update.run(r.to, r.slug, r.from);

  // DECISION 1 addendum (owner, 2026-09-24): rows ALREADY carrying the
  // c791187 copy (prod got it the same day) are upgraded in place — the
  // localStorage sentence is appended to the session-cookie paragraph.
  // Same safety rule: only the exact prior text matches; anything else is
  // owner-edited and left alone.
  const c791187_privacy = '<h2>Privacy Policy</h2><p>This privacy policy describes how Alaya Insider collects, uses, and protects your information.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p><h2>Cookies</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out.</p><h2>Affiliate links</h2><p>Some links on this site are affiliate links, including links to Amazon. If you click one and buy something, we may earn a commission at no additional cost to you. We do not see your order, your payment details or your personal information.</p>';
  const upgrade = db.prepare('UPDATE pages SET content = ?, updated_at = datetime(\'now\') WHERE content = ?');
  const oldSessionP = '<p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out.</p>';
  const newSessionP = '<p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out. If you use the admin area, the site also keeps a copy of your login token in your browser\'s local storage until you sign out; visitors get no local storage entries.</p>';
  // CONTENT-addressed: any row whose content is EXACTLY the c791187 text
  // (no localStorage sentence) is upgraded to that text + the sentence,
  // whatever slug carries it. Anything else (owner-edited) is never matched.
  const c791187_cookie = '<h2>Cookie Policy</h2><p>If you sign in to the admin area we set one session cookie, which is required for that sign-in and is removed when you sign out. We set no cookies for visitors who are not signed in to the admin area, and we set no advertising or cross-site tracking cookies for anyone.</p><p>When you sign in as an administrator, the site sets a single login cookie that lasts 7 days; it is deleted when you sign out.</p><h2>Click data</h2><p>When you click a shopping link we record that the click happened: the product, the page you clicked from, and your country. We do not store your IP address and we do not use click tracking to follow you across sites. To prevent automated abuse we keep a one-way, non-reversible summary of the request for up to 60 seconds, and abuse counters built from it are deleted within 180 days. All click records are deleted after 180 days.</p>';
  upgrade.run(c791187_privacy.replace(oldSessionP, newSessionP), c791187_privacy);
  upgrade.run(c791187_cookie.replace(oldSessionP, newSessionP), c791187_cookie);
}
