import { shoppingGaps } from '@/lib/shopping-gaps';
import { analyticsId } from '@/lib/storefront-settings';
import { catalogueHealth } from '@/lib/catalogue-health';
import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { maybePurgeExpiredClickData } from '@/lib/click-integrity';
import { maybeRunSnapshot } from '@/lib/snapshot-opp';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || (!user.permissions.analytics && !user.permissions.all)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = getDb();

  // TASK 18 unit 4 — opportunistic maintenance (owner ruling: hPanel cron
  // not established → self-triggering, at most once per day, marker-guarded).
  // Runs AFTER auth so anonymous probes can never trigger work; must never
  // break the read (both opportunists swallow their own errors).
  maybePurgeExpiredClickData(db);
  await maybeRunSnapshot({
    env: { SNAPSHOT_DIR: process.env.SNAPSHOT_DIR, SNAPSHOT_KEEP: process.env.SNAPSHOT_KEEP, DATABASE_PATH: process.env.DATABASE_PATH },
    appRoot: process.cwd(),
    db,
  });

  const totalProducts = (db.prepare("SELECT COUNT(*) as cnt FROM products WHERE deleted_at IS NULL").get() as any).cnt;
  const activeProducts = (db.prepare("SELECT COUNT(*) as cnt FROM products WHERE status = 'published' AND deleted_at IS NULL").get() as any).cnt;
  const totalArticles = (db.prepare("SELECT COUNT(*) as cnt FROM articles WHERE deleted_at IS NULL").get() as any).cnt;
  const publishedArticles = (db.prepare("SELECT COUNT(*) as cnt FROM articles WHERE status = 'published' AND deleted_at IS NULL").get() as any).cnt;
  const totalClicks = (db.prepare("SELECT COUNT(*) as cnt FROM affiliate_clicks").get() as any).cnt;
  // IST DAYS, NOT UTC DAYS (owner, 2026-11-27: "time is showing wrong. it should
  // show only in indian standard time"). A day boundary at 05:30 IST meant work
  // done in the morning was counted as yesterday, and the "today" figure reset at
  // 5:30 am. +5:30 is applied in SQL so the grouping is Indian time, not the
  // server's or the reader's.
  const IST_OFFSET = "'+5 hours', '+30 minutes'";
  const clicksToday = (db.prepare(`SELECT COUNT(*) as cnt FROM affiliate_clicks WHERE date(clicked_at, ${IST_OFFSET}) = date('now', ${IST_OFFSET})`).get() as any).cnt;
  const clicksWeek = (db.prepare("SELECT COUNT(*) as cnt FROM affiliate_clicks WHERE clicked_at >= datetime('now', '-7 days')").get() as any).cnt;
  const clicksMonth = (db.prepare("SELECT COUNT(*) as cnt FROM affiliate_clicks WHERE clicked_at >= datetime('now', '-30 days')").get() as any).cnt;
  const subscribers = (db.prepare("SELECT COUNT(*) as cnt FROM newsletter_subscribers WHERE is_active = 1").get() as any).cnt;

  // Destination-specific clicks
  const globalClicks = (db.prepare("SELECT COUNT(*) as cnt FROM affiliate_clicks WHERE destination_type = 'global'").get() as any).cnt;
  const indiaClicks = (db.prepare("SELECT COUNT(*) as cnt FROM affiliate_clicks WHERE destination_type = 'india'").get() as any).cnt;

  const topProducts = db.prepare(`SELECT p.name, p.slug, p.click_count, p.global_click_count, p.india_click_count, p.current_price, b.name as brand_name
    FROM products p LEFT JOIN brands b ON p.brand_id = b.id WHERE p.deleted_at IS NULL ORDER BY p.click_count DESC LIMIT 10`).all();

  const topCategories = db.prepare(`SELECT c.name, c.slug, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'published') as product_count
    FROM categories c WHERE c.parent_id IS NULL AND c.slug != '__parked-legacy__' ORDER BY product_count DESC LIMIT 5`).all();

  const recentActivity = db.prepare(`SELECT al.*, u.username FROM activity_logs al LEFT JOIN users u ON al.user_id = u.id ORDER BY al.created_at DESC LIMIT 10`).all();

  const clicksByDay = db.prepare(`SELECT date(clicked_at, ${IST_OFFSET}) as date, COUNT(*) as clicks,
    SUM(CASE WHEN destination_type = 'global' THEN 1 ELSE 0 END) as global_clicks,
    SUM(CASE WHEN destination_type = 'india' THEN 1 ELSE 0 END) as india_clicks
    FROM affiliate_clicks WHERE clicked_at >= datetime('now', '-30 days')
    GROUP BY date(clicked_at, ${IST_OFFSET}) ORDER BY date ASC`).all();

  const topSearches = db.prepare(`SELECT query, COUNT(*) as count FROM search_logs
    WHERE created_at >= datetime('now', '-30 days') GROUP BY query ORDER BY count DESC LIMIT 10`).all();

  // TASK 18 — the "what is earning" block (owner ruling 2026-09-23: the read
  // path must be a person-usable screen, not a log file). Aggregate-only,
  // 30-day window, allow-listed fields: which product / page / hour (UTC) /
  // store / device earns. NO price/rating/review data, NO visitor fields —
  // guarded by task18-earnings-readpath.test.ts.
  const topProducts30d = db.prepare(`SELECT p.name, p.slug,
      COUNT(ac.id) as clicks,
      SUM(CASE WHEN ac.destination_type = 'global' THEN 1 ELSE 0 END) as global_clicks,
      SUM(CASE WHEN ac.destination_type = 'india' THEN 1 ELSE 0 END) as india_clicks
    FROM affiliate_clicks ac
    JOIN products p ON p.id = ac.product_id AND p.deleted_at IS NULL
    WHERE ac.clicked_at >= datetime('now', '-30 days')
    GROUP BY ac.product_id, p.name, p.slug
    ORDER BY clicks DESC LIMIT 10`).all();
  const bySourcePage = db.prepare(`SELECT source_page, COUNT(*) as clicks FROM affiliate_clicks
    WHERE clicked_at >= datetime('now', '-30 days')
    GROUP BY source_page ORDER BY clicks DESC LIMIT 10`).all();
  // Kept under its original name for the pinned earnings contract (the shape of
  // this payload is guarded), still in UTC…
  const byHourUtc = db.prepare(`SELECT CAST(strftime('%H', clicked_at) AS INTEGER) as hour, COUNT(*) as clicks
    FROM affiliate_clicks WHERE clicked_at >= datetime('now', '-30 days')
    GROUP BY hour ORDER BY hour`).all();
  // …and the same picture in IST, which is what the panel displays now.
  const byHourIst = db.prepare(`SELECT CAST(strftime('%H', clicked_at, ${IST_OFFSET}) AS INTEGER) as hour, COUNT(*) as clicks
    FROM affiliate_clicks WHERE clicked_at >= datetime('now', '-30 days')
    GROUP BY hour ORDER BY hour`).all();
  const byStore = db.prepare(`SELECT store, COUNT(*) as clicks FROM amazon_clicks
    WHERE created_at >= datetime('now', '-30 days')
    GROUP BY store ORDER BY clicks DESC`).all();
  const byDevice = db.prepare(`SELECT device, COUNT(*) as clicks FROM affiliate_clicks
    WHERE clicked_at >= datetime('now', '-30 days')
    GROUP BY device ORDER BY clicks DESC`).all();

  const health=user.permissions.all || user.permissions.products ? catalogueHealth(db) : null;
  return NextResponse.json({
    health,
    gaps: shoppingGaps(db, Boolean(health)),
    analyticsConfigured: Boolean(analyticsId()),
    stats: { totalProducts, activeProducts, totalArticles, publishedArticles, totalClicks, clicksToday, clicksWeek, clicksMonth, subscribers, globalClicks, indiaClicks },
    topProducts, topCategories, recentActivity, clicksByDay, topSearches,
    earning: { topProducts30d, bySourcePage, byHourUtc, byHourIst, byStore, byDevice },
  });
}
