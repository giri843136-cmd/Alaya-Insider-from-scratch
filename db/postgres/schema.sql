-- Alaya Insider — Postgres schema
-- Generated from SQLite by scripts/export-pg-schema.mjs. Do not hand-edit:
-- regenerate and re-apply, so the two engines cannot drift apart.

begin;

create table if not exists "activity_logs" (
  "id" text primary key,
  "user_id" text,
  "action" text not null,
  "entity_type" text default '',
  "entity_id" text default '',
  "details" text default '',
  "ip_address" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "affiliate_clicks" (
  "id" text primary key,
  "link_id" text,
  "product_id" text,
  "destination_type" text default 'global',
  "source_page" text default '',
  "device" text default '',
  "country" text default '',
  "utm_source" text default '',
  "utm_medium" text default '',
  "utm_campaign" text default '',
  "ip_hash" text default '',
  "user_agent" text default '',
  "referrer" text default '',
  "clicked_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "affiliate_links" (
  "id" text primary key,
  "product_id" text,
  "slug" text not null,
  "destination_url" text not null,
  "destination_type" text default 'global',
  "marketplace" text default '',
  "affiliate_network" text default '',
  "tracking_id" text default '',
  "utm_source" text default '',
  "utm_medium" text default '',
  "utm_campaign" text default '',
  "is_active" integer default 1,
  "click_count" integer default 0,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "amazon_clicks" (
  "id" text primary key,
  "product_id" text,
  "store" text default '',
  "country" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "amazon_price_cache" (
  "store" text not null default 'in',
  "asin" text not null,
  "ok" integer not null default 0,
  "payload" text not null default '{}',
  "error_code" text default '',
  "error_message" text default '',
  "fetched_at" text not null,
  primary key ("store", "asin")
);

create table if not exists "api_rate_limits" (
  "bucket_hash" text primary key,
  "request_count" integer not null default 0,
  "reset_at" bigint not null
);

create table if not exists "article_categories" (
  "id" text primary key,
  "name" text not null,
  "slug" text not null,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "articles" (
  "id" text primary key,
  "title" text not null,
  "slug" text not null,
  "subtitle" text default '',
  "featured_image" text default '',
  "category_id" text,
  "author_id" text,
  "content" text default '',
  "excerpt" text default '',
  "reading_time" integer default 0,
  "status" text default 'draft',
  "is_featured" integer default 0,
  "seo_title" text default '',
  "seo_description" text default '',
  "canonical_url" text default '',
  "tags" text default '[]',
  "related_products" text default '[]',
  "related_articles" text default '[]',
  "published_at" text,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "deleted_at" text,
  "test_period" text default '',
  "test_method" text default '',
  "reviewer_name" text default '',
  "reviewer_date" text default '',
  "verdict" text default ''
);

create table if not exists "assistant_audit_logs" (
  "id" text primary key,
  "actor_id" text default '',
  "actor_name" text default '',
  "question" text not null,
  "action_name" text default '',
  "mode" text not null default 'diagnose',
  "target_ids_json" text default '[]',
  "before_snapshot_json" text default '{}',
  "after_snapshot_json" text default '{}',
  "outcome" text not null default 'ok',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "automation_jobs" (
  "id" text primary key,
  "name" text not null,
  "category" text not null default 'products',
  "description" text not null default '',
  "schedule" text not null,
  "interval_minutes" integer not null default 60,
  "is_enabled" integer not null default 1,
  "max_retries" integer not null default 2,
  "backoff_ms" integer not null default 500,
  "last_run_at" text,
  "last_outcome" text default '',
  "last_error" text default '',
  "running_since" text,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "automation_runs" (
  "id" text primary key,
  "job_id" text not null,
  "trigger_type" text not null default 'manual',
  "status" text not null default 'running',
  "attempts" integer not null default 1,
  "started_at" text not null,
  "finished_at" text,
  "summary_json" text default '{}',
  "error_details" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "backup_verification_leases" (
  "singleton" integer generated by default as identity primary key,
  "lease_token" text not null,
  "lease_until" bigint not null
);

create table if not exists "brands" (
  "id" text primary key,
  "name" text not null,
  "slug" text not null,
  "logo" text default '',
  "description" text default '',
  "website_url" text default '',
  "is_featured" integer default 0,
  "seo_title" text default '',
  "seo_description" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "bulk_job_failures" (
  "kind" text not null,
  "reason" text not null,
  "count" integer not null default 0,
  "sample" text not null default '',
  "last_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  primary key ("kind", "reason")
);

create table if not exists "bulk_jobs" (
  "kind" text primary key,
  "status" text not null default 'idle',
  "state" text not null default '{}',
  "note" text not null default '',
  "started_at" text,
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "catalogue_revision" (
  "singleton" integer generated by default as identity primary key,
  "revision" integer not null default 0
);

create table if not exists "categories" (
  "id" text primary key,
  "name" text not null,
  "slug" text not null,
  "description" text default '',
  "image" text default '',
  "parent_id" text,
  "sort_order" integer default 0,
  "is_featured" integer default 0,
  "seo_title" text default '',
  "seo_description" text default '',
  "show_in_nav" integer not null default 1,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "image_source" text default '',
  "banner_image" text default null,
  "banner_image_mobile" text default null,
  "banner_focus" text default null,
  "owner_edited" integer not null default 0
);

create table if not exists "click_maintenance" (
  "key" text primary key,
  "last_run_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "click_rate_limits" (
  "client_hash" text primary key,
  "window_start" text not null,
  "hits" integer not null default 0
);

create table if not exists "click_rejections" (
  "id" text primary key,
  "reason" text not null,
  "client_hash" text not null default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "collection_products" (
  "collection_id" text not null,
  "product_id" text not null,
  "sort_order" integer default 0,
  primary key ("collection_id", "product_id")
);

create table if not exists "cj_us_source_evidence" (
  "product_id" text primary key,
  "evidence" text not null,
  "reviewed_by" text not null,
  "reviewed_at" text not null
);

create table if not exists "collections" (
  "id" text primary key,
  "name" text not null,
  "slug" text not null,
  "description" text default '',
  "cover_image" text default '',
  "sort_order" integer default 0,
  "is_active" integer default 1,
  "seo_title" text default '',
  "seo_description" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "rule_json" text default '',
  "last_filled_at" text,
  "last_filled_count" integer default 0
);

create table if not exists "comparisons" (
  "id" text primary key,
  "title" text not null,
  "slug" text not null,
  "description" text default '',
  "product_ids" text default '[]',
  "comparison_fields" text default '[]',
  "status" text default 'draft',
  "seo_title" text default '',
  "seo_description" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "contact_submissions" (
  "id" text primary key,
  "name" text default '',
  "email" text not null,
  "reason" text default '',
  "message" text not null,
  "is_read" integer default 0,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "discovery_cache" (
  "id" integer generated by default as identity primary key,
  "kind" text not null,
  "subject" text not null,
  "provider" text not null,
  "model" text not null,
  "dim" integer not null,
  "vector" bytea not null,
  "inputs" text,
  "created_at" text default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "discovery_events" (
  "id" integer generated by default as identity primary key,
  "created_at" text default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "mode" text not null,
  "provider" text,
  "model" text,
  "status" text not null,
  "failure_reason" text,
  "candidates" integer,
  "results" integer,
  "latency_ms" integer
);

create table if not exists "hero_settings" (
  "key" text primary key,
  "value" text default ''
);

create table if not exists "hero_slides" (
  "id" text primary key,
  "eyebrow" text default '',
  "headline" text default '',
  "description" text default '',
  "primary_cta_label" text default '',
  "primary_cta_url" text default '',
  "secondary_cta_label" text default '',
  "secondary_cta_url" text default '',
  "desktop_image" text default '',
  "tablet_image" text default '',
  "mobile_image" text default '',
  "background_color" text default '#f8f6f3',
  "text_alignment" text default 'left',
  "text_color" text default 'dark',
  "overlay_strength" double precision default 0,
  "layout" text default 'text-left',
  "status" text default 'draft',
  "sort_order" integer default 0,
  "start_date" text,
  "end_date" text,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "homepage_sections" (
  "id" text primary key,
  "section_key" text not null,
  "title" text default '',
  "subtitle" text default '',
  "content" text default '{}',
  "sort_order" integer default 0,
  "is_visible" integer default 1,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "login_lockouts" (
  "identifier" text primary key,
  "fail_count" integer not null default 0,
  "locked_until" text,
  "last_failure_at" text
);

create table if not exists "marketplace_feed_snapshot" (
  "id" text primary key,
  "source" text not null,
  "origin" text default '',
  "bytes" integer not null default 0,
  "row_count" integer not null default 0,
  "body" bytea,
  "complete" integer not null default 1,
  "fetched_at" text not null
);

create table if not exists "media" (
  "id" text primary key,
  "filename" text not null,
  "original_name" text not null,
  "mime_type" text not null,
  "file_size" integer default 0,
  "width" integer default 0,
  "height" integer default 0,
  "alt_text" text default '',
  "url" text not null,
  "thumbnail_url" text default '',
  "uploaded_by" text,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "source" text default ''
);

create table if not exists "menus" (
  "id" text primary key,
  "location" text not null,
  "items" text not null default '[]',
  "title" text default '',
  "meta" text default '{}',
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "newsletter_subscribers" (
  "id" text primary key,
  "email" text not null,
  "first_name" text default '',
  "source" text default 'website',
  "is_active" integer default 1,
  "subscribed_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "unsubscribed_at" text
);

create table if not exists "page_views" (
  "id" text primary key,
  "page_path" text not null,
  "page_type" text default '',
  "entity_id" text default '',
  "referrer" text default '',
  "device" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "pages" (
  "id" text primary key,
  "slug" text not null,
  "title" text not null,
  "content" text default '',
  "seo_title" text default '',
  "seo_description" text default '',
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "product_deletions" (
  "slug" text primary key,
  "deleted_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "deleted_by" text
);

create table if not exists "product_images" (
  "id" text primary key,
  "product_id" text not null,
  "url" text not null,
  "alt_text" text default '',
  "caption" text default '',
  "sort_order" integer default 0,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "product_market_sync" (
  "product_id" text not null,
  "source" text not null,
  "external_id" text default '',
  "previous_price" double precision,
  "last_price" double precision,
  "last_availability" text default '',
  "currency" text default '',
  "last_result" text default '',
  "last_error" text default '',
  "changed_at" text,
  "checked_at" text,
  primary key ("product_id", "source")
);

create table if not exists "products" (
  "id" text primary key,
  "name" text not null,
  "slug" text not null,
  "brand_id" text,
  "category_id" text,
  "subcategory_id" text,
  "sku" text default '',
  "current_price" double precision default 0,
  "previous_price" double precision,
  "currency" text default 'USD',
  "price_updated_at" text,
  "rating" double precision default 0,
  "review_count" integer default 0,
  "primary_image" text default '',
  "gallery_images" text default '[]',
  "thumbnail" text default '',
  "image_alt" text default '',
  "short_description" text default '',
  "full_description" text default '',
  "why_we_recommend" text default '',
  "best_for" text default '',
  "benefits" text default '[]',
  "pros" text default '[]',
  "cons" text default '[]',
  "buying_advice" text default '',
  "specifications" text default '{}',
  "tags" text default '[]',
  "status" text default 'draft',
  "is_featured" integer default 0,
  "is_trending" integer default 0,
  "is_editors_pick" integer default 0,
  "global_affiliate_url" text default '',
  "global_affiliate_network" text default '',
  "global_tracking_id" text default '',
  "global_cta_label" text default 'Explore Global Options',
  "global_store_label" text default '',
  "global_market_scope" text not null default 'worldwide',
  "global_active" integer default 1,
  "india_affiliate_url" text default '',
  "india_affiliate_network" text default '',
  "india_tracking_id" text default '',
  "india_cta_label" text default 'Explore India',
  "india_store_label" text default '',
  "india_active" integer default 1,
  "affiliate_url" text default '',
  "marketplace" text default '',
  "affiliate_network" text default '',
  "tracking_id" text default '',
  "cta_text" text default 'Check Price',
  "additional_retailers" text default '[]',
  "seo_title" text default '',
  "seo_description" text default '',
  "canonical_url" text default '',
  "focus_keyword" text default '',
  "schema_type" text default 'Product',
  "click_count" integer default 0,
  "view_count" integer default 0,
  "global_click_count" integer default 0,
  "india_click_count" integer default 0,
  "created_by" text,
  "updated_by" text,
  "published_at" text,
  "archived_at" text,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "deleted_at" text,
  "availability" text default '',
  "sync_source" text default '',
  "us_affiliate_url" text default '',
  "image_source" text default '',
  "test_period" text default '',
  "test_method" text default '',
  "reviewer_name" text default '',
  "reviewer_date" text default '',
  "verdict" text default ''
);

create table if not exists "purged_products" (
  "product_id" text primary key,
  "slug" text not null,
  "purged_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "clicks" integer not null default 0
);

create table if not exists "redirects" (
  "id" text primary key,
  "from_path" text not null,
  "to_url" text not null,
  "status_code" integer default 301,
  "is_active" integer default 1,
  "hit_count" integer default 0,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "roles" (
  "id" text primary key,
  "name" text not null,
  "permissions" text not null default '{}',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "search_logs" (
  "id" text primary key,
  "query" text not null,
  "results_count" integer default 0,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "seo_metadata" (
  "id" text primary key,
  "page_type" text not null,
  "page_id" text default '',
  "seo_title" text default '',
  "meta_description" text default '',
  "canonical_url" text default '',
  "og_title" text default '',
  "og_description" text default '',
  "og_image" text default '',
  "robots" text default 'index,follow',
  "schema_type" text default '',
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "site_settings" (
  "key" text primary key,
  "value" text default '',
  "group_name" text default 'general',
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

create table if not exists "supplier_signals" (
  "product_id" text not null,
  "rail" text not null,
  "rank" integer not null,
  "synced_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  primary key ("product_id", "rail")
);

create table if not exists "users" (
  "id" text primary key,
  "email" text not null,
  "username" text not null,
  "password_hash" text not null,
  "first_name" text default '',
  "last_name" text default '',
  "role_id" text not null,
  "avatar" text default '',
  "is_active" integer not null default 1,
  "two_factor_enabled" integer not null default 0,
  "two_factor_secret" text default '',
  "last_login" text,
  "created_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'),
  "updated_at" text not null default to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
);

alter table "products" add column if not exists "global_market_scope" text not null default 'worldwide';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cj_us_source_evidence_fk_product_id') then
    alter table "cj_us_source_evidence" add constraint "cj_us_source_evidence_fk_product_id" foreign key ("product_id") references "products" ("id") on delete cascade;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_global_market_scope_check' and conrelid = 'products'::regclass) then
    alter table "products" add constraint "products_global_market_scope_check" check (global_market_scope IN ('worldwide','us_only') AND (global_market_scope <> 'us_only' OR status <> 'published'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'activity_logs_fk_user_id') then
    alter table "activity_logs" add constraint "activity_logs_fk_user_id" foreign key ("user_id") references "users" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'affiliate_clicks_fk_product_id') then
    alter table "affiliate_clicks" add constraint "affiliate_clicks_fk_product_id" foreign key ("product_id") references "products" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'affiliate_clicks_fk_link_id') then
    alter table "affiliate_clicks" add constraint "affiliate_clicks_fk_link_id" foreign key ("link_id") references "affiliate_links" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'affiliate_links_fk_product_id') then
    alter table "affiliate_links" add constraint "affiliate_links_fk_product_id" foreign key ("product_id") references "products" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'amazon_clicks_fk_product_id') then
    alter table "amazon_clicks" add constraint "amazon_clicks_fk_product_id" foreign key ("product_id") references "products" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'articles_fk_author_id') then
    alter table "articles" add constraint "articles_fk_author_id" foreign key ("author_id") references "users" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'articles_fk_category_id') then
    alter table "articles" add constraint "articles_fk_category_id" foreign key ("category_id") references "article_categories" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'categories_fk_parent_id') then
    alter table "categories" add constraint "categories_fk_parent_id" foreign key ("parent_id") references "categories" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'collection_products_fk_product_id') then
    alter table "collection_products" add constraint "collection_products_fk_product_id" foreign key ("product_id") references "products" ("id") on delete cascade;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'collection_products_fk_collection_id') then
    alter table "collection_products" add constraint "collection_products_fk_collection_id" foreign key ("collection_id") references "collections" ("id") on delete cascade;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'media_fk_uploaded_by') then
    alter table "media" add constraint "media_fk_uploaded_by" foreign key ("uploaded_by") references "users" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_images_fk_product_id') then
    alter table "product_images" add constraint "product_images_fk_product_id" foreign key ("product_id") references "products" ("id") on delete cascade;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_fk_subcategory_id') then
    alter table "products" add constraint "products_fk_subcategory_id" foreign key ("subcategory_id") references "categories" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_fk_category_id') then
    alter table "products" add constraint "products_fk_category_id" foreign key ("category_id") references "categories" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_fk_brand_id') then
    alter table "products" add constraint "products_fk_brand_id" foreign key ("brand_id") references "brands" ("id") on delete set null;
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'users_fk_role_id') then
    alter table "users" add constraint "users_fk_role_id" foreign key ("role_id") references "roles" ("id");
  end if;
end $$;

-- activity_logs: CREATE INDEX idx_activity_date ON activity_logs(created_at)
create index if not exists idx_activity_date ON activity_logs(created_at);
-- affiliate_clicks: CREATE INDEX idx_clicks_date ON affiliate_clicks(clicked_at)
create index if not exists idx_clicks_date ON affiliate_clicks(clicked_at);
-- affiliate_clicks: CREATE INDEX idx_clicks_dest ON affiliate_clicks(destination_type)
create index if not exists idx_clicks_dest ON affiliate_clicks(destination_type);
-- affiliate_clicks: CREATE INDEX idx_clicks_product ON affiliate_clicks(product_id)
create index if not exists idx_clicks_product ON affiliate_clicks(product_id);
-- affiliate_links: CREATE INDEX idx_affiliate_links_slug ON affiliate_links(slug)
create index if not exists idx_affiliate_links_slug ON affiliate_links(slug);
-- amazon_clicks: CREATE INDEX idx_amazon_clicks_date ON amazon_clicks(created_at)
create index if not exists idx_amazon_clicks_date ON amazon_clicks(created_at);
-- amazon_clicks: CREATE INDEX idx_amazon_clicks_store ON amazon_clicks(store)
create index if not exists idx_amazon_clicks_store ON amazon_clicks(store);
-- amazon_price_cache: CREATE INDEX idx_amazon_price_cache_store ON amazon_price_cache(store)
create index if not exists idx_amazon_price_cache_store ON amazon_price_cache(store);
-- api_rate_limits: CREATE INDEX idx_api_rate_limits_reset_at ON api_rate_limits(reset_at)
create index if not exists idx_api_rate_limits_reset_at ON api_rate_limits(reset_at);
-- articles: CREATE INDEX idx_articles_slug ON articles(slug)
create index if not exists idx_articles_slug ON articles(slug);
-- articles: CREATE INDEX idx_articles_status ON articles(status)
create index if not exists idx_articles_status ON articles(status);
-- assistant_audit_logs: CREATE INDEX idx_assistant_audit_created ON assistant_audit_logs(created_at DESC)
create index if not exists idx_assistant_audit_created ON assistant_audit_logs(created_at DESC);
-- automation_runs: CREATE INDEX idx_automation_runs_job ON automation_runs(job_id, started_at DESC)
create index if not exists idx_automation_runs_job ON automation_runs(job_id, started_at DESC);
-- click_rejections: CREATE INDEX idx_click_rejections_created ON click_rejections(created_at)
create index if not exists idx_click_rejections_created ON click_rejections(created_at);
-- click_rejections: CREATE INDEX idx_click_rejections_reason ON click_rejections(reason)
create index if not exists idx_click_rejections_reason ON click_rejections(reason);
-- discovery_cache: CREATE INDEX idx_discovery_cache_lookup ON discovery_cache (kind, provider, model)
create index if not exists idx_discovery_cache_lookup ON discovery_cache (kind, provider, model);
-- discovery_cache: CREATE UNIQUE INDEX idx_discovery_cache_unique ON discovery_cache (kind, subject, provider, model)
create UNIQUE index if not exists idx_discovery_cache_unique ON discovery_cache (kind, subject, provider, model);
-- discovery_events: CREATE INDEX idx_discovery_events_created ON discovery_events (created_at)
create index if not exists idx_discovery_events_created ON discovery_events (created_at);
-- hero_slides: CREATE INDEX idx_hero_slides_status ON hero_slides(status)
create index if not exists idx_hero_slides_status ON hero_slides(status);
-- marketplace_feed_snapshot: CREATE INDEX idx_feed_snapshot_source ON marketplace_feed_snapshot(source, fetched_at DESC)
create index if not exists idx_feed_snapshot_source
      ON marketplace_feed_snapshot(source, fetched_at DESC);
-- page_views: CREATE INDEX idx_pageviews_date ON page_views(created_at)
create index if not exists idx_pageviews_date ON page_views(created_at);
-- product_market_sync: CREATE INDEX idx_market_sync_source ON product_market_sync(source, last_result)
create index if not exists idx_market_sync_source ON product_market_sync(source, last_result);
-- products: CREATE INDEX idx_products_availability ON products(availability) WHERE deleted_at IS NULL
create index if not exists idx_products_availability ON products(availability) WHERE deleted_at IS NULL;
-- products: CREATE INDEX idx_products_brand ON products(brand_id)
create index if not exists idx_products_brand ON products(brand_id);
-- products: CREATE INDEX idx_products_category ON products(category_id)
create index if not exists idx_products_category ON products(category_id);
-- products: CREATE INDEX idx_products_featured ON products(is_featured)
create index if not exists idx_products_featured ON products(is_featured);
-- products: CREATE INDEX idx_products_live_brand ON products(brand_id) WHERE status = 'published' AND deleted_at IS NULL
create index if not exists idx_products_live_brand ON products(brand_id)    WHERE status = 'published' AND deleted_at IS NULL;
-- products: CREATE INDEX idx_products_live_category ON products(category_id) WHERE status = 'published' AND deleted_at IS NULL
create index if not exists idx_products_live_category ON products(category_id)  WHERE status = 'published' AND deleted_at IS NULL;
-- products: CREATE INDEX idx_products_live_created ON products(created_at, id) WHERE status = 'published' AND deleted_at IS NULL
create index if not exists idx_products_live_created ON products(created_at, id) WHERE status = 'published' AND deleted_at IS NULL;
-- products: CREATE INDEX idx_products_live_subcategory ON products(subcategory_id) WHERE status = 'published' AND deleted_at IS NULL
create index if not exists idx_products_live_subcategory ON products(subcategory_id) WHERE status = 'published' AND deleted_at IS NULL;
-- products: CREATE INDEX idx_products_live_updated ON products(updated_at) WHERE deleted_at IS NULL
create index if not exists idx_products_live_updated ON products(updated_at) WHERE deleted_at IS NULL;
-- products: CREATE INDEX idx_products_name_lower ON products(lower(name))
create index if not exists idx_products_name_lower ON products(lower(name));
-- products: CREATE INDEX idx_products_slug ON products(slug)
create index if not exists idx_products_slug ON products(slug);
-- products: CREATE INDEX idx_products_status ON products(status)
create index if not exists idx_products_status ON products(status);
-- products: CREATE INDEX idx_products_trending ON products(is_trending)
create index if not exists idx_products_trending ON products(is_trending);
-- search_logs: CREATE INDEX idx_search_logs_created_at ON search_logs(created_at)
create index if not exists idx_search_logs_created_at ON search_logs(created_at);
create unique index if not exists "affiliate_links_uq_slug" on "affiliate_links" ("slug");
create unique index if not exists "article_categories_uq_slug" on "article_categories" ("slug");
create unique index if not exists "articles_uq_slug" on "articles" ("slug");
create unique index if not exists "brands_uq_slug" on "brands" ("slug");
create unique index if not exists "categories_uq_slug" on "categories" ("slug");
create unique index if not exists "collections_uq_slug" on "collections" ("slug");
create unique index if not exists "comparisons_uq_slug" on "comparisons" ("slug");
create unique index if not exists "discovery_cache_uq_kind_subject_provider_model" on "discovery_cache" ("kind", "subject", "provider", "model");
create unique index if not exists "homepage_sections_uq_section_key" on "homepage_sections" ("section_key");
create unique index if not exists "newsletter_subscribers_uq_email" on "newsletter_subscribers" ("email");
create unique index if not exists "pages_uq_slug" on "pages" ("slug");
create unique index if not exists "products_uq_slug" on "products" ("slug");
create unique index if not exists "purged_products_uq_slug" on "purged_products" ("slug");
create unique index if not exists "redirects_uq_from_path" on "redirects" ("from_path");
create unique index if not exists "roles_uq_name" on "roles" ("name");
create unique index if not exists "users_uq_username" on "users" ("username");
create unique index if not exists "users_uq_email" on "users" ("email");

commit;
