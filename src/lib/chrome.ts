/**
 * JOB B (owner, 2026-11-20): the storefront chrome as DATA.
 *
 * "everything is to be linked with the admin pannel. in admin pannel i should
 * have an complete accesee to make required changes."
 *
 * The chrome (header rail's fixed links, the four footer columns, the
 * announcement strip) resolves from the long-unused `menus` table and from
 * `site_settings`. The seed arrays in chrome-defaults.ts are byte-identical to
 * the chrome that shipped before this change, so a fresh database — and every
 * existing test fixture — renders exactly the same storefront. A missing row
 * is not an error: the reader falls back to those defaults.
 */
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import {
  ANNOUNCEMENT_SEED,
  MENU_SEEDS,
  type ChromeData,
  type ChromeLink,
  type MenuLocation,
  type MenuMeta,
  type MenuRead,
  type SocialLinkChrome,
} from '@/lib/chrome-defaults';

export * from '@/lib/chrome-defaults';

/**
 * Idempotent: inserts only the locations/keys that are missing, so an owner's
 * edits are never overwritten on boot. Runs on every boot (a pre-populated
 * production DB gets the chrome rows for the first time here).
 */
export function seedChrome(db: ReturnType<typeof getDb>): void {
  try {
    const insert = db.prepare(
      `INSERT OR IGNORE INTO menus (id, location, title, items, meta, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`,
    );
    const existing = db.prepare('SELECT location FROM menus').all() as Array<{ location: string }>;
    const have = new Set(existing.map((r) => r.location));
    for (const seed of MENU_SEEDS) {
      if (have.has(seed.location)) continue;
      insert.run(uuid(), seed.location, seed.title, JSON.stringify(seed.items), JSON.stringify(seed.meta));
    }
  } catch (e) {
    console.error('Chrome menu seed failed:', (e as Error)?.message);
  }

  try {
    const insertSetting = db.prepare(
      'INSERT OR IGNORE INTO site_settings (key, value, group_name) VALUES (?, ?, ?)',
    );
    insertSetting.run('announcement_text', ANNOUNCEMENT_SEED.text, 'announcement');
    insertSetting.run('announcement_href', ANNOUNCEMENT_SEED.href, 'announcement');
    insertSetting.run('announcement_visible', ANNOUNCEMENT_SEED.visible, 'announcement');
  } catch (e) {
    console.error('Chrome settings seed failed:', (e as Error)?.message);
  }
}

function parseLinks(raw: string | null | undefined, fallback: ChromeLink[]): ChromeLink[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const links = parsed
      .filter((r: any) => r && typeof r.label === 'string' && typeof r.href === 'string')
      .map((r: any, index: number) => ({
        label: String(r.label),
        href: String(r.href),
        visible: r.visible !== false,
        sort: Number.isFinite(r.sort) ? Number(r.sort) : index,
      }));
    return links.length > 0 ? links.sort((a, b) => a.sort - b.sort) : fallback;
  } catch {
    return fallback;
  }
}

function parseMeta(raw: string | null | undefined): MenuMeta {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const meta: MenuMeta = {};
    if (parsed.source === 'departments') meta.source = 'departments';
    const limit = Number(parsed.limit);
    if (Number.isFinite(limit) && limit > 0) meta.limit = Math.floor(limit);
    return meta;
  } catch {
    return {};
  }
}

/** Read one location, falling back to its seed when the row is absent/empty. */
export function readMenu(db: ReturnType<typeof getDb>, location: MenuLocation): MenuRead {
  const seed = MENU_SEEDS.find((s) => s.location === location)!;
  const row = db
    .prepare('SELECT title, items, meta FROM menus WHERE location = ? ORDER BY updated_at DESC, rowid DESC LIMIT 1')
    .get(location) as { title?: string; items?: string; meta?: string } | undefined;
  if (!row) {
    return { location, title: seed.title, items: seed.items, meta: seed.meta };
  }
  return {
    location,
    title: row.title || seed.title,
    items: parseLinks(row.items, seed.items),
    meta: { ...seed.meta, ...parseMeta(row.meta) },
  };
}

/** Resolve the whole chrome once per request (the layout is force-dynamic). */
export function getChrome(): ChromeData {
  const db = getDb();
  const rows = db
    .prepare('SELECT key, value FROM site_settings WHERE group_name = ?')
    .all('announcement') as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const row of rows) settings[row.key] = row.value;

  const text = settings.announcement_text ?? ANNOUNCEMENT_SEED.text;
  const href = settings.announcement_href ?? ANNOUNCEMENT_SEED.href;
  const visibleRaw = settings.announcement_visible ?? ANNOUNCEMENT_SEED.visible;

  let socials: SocialLinkChrome[] = [];
  try {
    const socialRows = db
      .prepare('SELECT key, value FROM site_settings WHERE group_name = ?')
      .all('social') as Array<{ key: string; value: string }>;
    const socialMap: Record<string, string> = {};
    for (const row of socialRows) {
      if (row.value && row.value.trim()) socialMap[row.key] = row.value.trim();
    }
    const formatUrl = (raw: string, prefix: string) => {
      if (/^https?:\/\//i.test(raw)) return raw;
      return `${prefix}${raw.replace(/^@+/, '')}`;
    };
    if (socialMap.social_instagram) {
      socials.push({ key: 'social_instagram', label: 'Instagram', href: formatUrl(socialMap.social_instagram, 'https://instagram.com/') });
    }
    if (socialMap.social_pinterest) {
      socials.push({ key: 'social_pinterest', label: 'Pinterest', href: formatUrl(socialMap.social_pinterest, 'https://pinterest.com/') });
    }
    if (socialMap.social_twitter) {
      socials.push({ key: 'social_twitter', label: 'X', href: formatUrl(socialMap.social_twitter, 'https://x.com/') });
    }
  } catch {
    socials = [];
  }

  return {
    headerRail: readMenu(db, 'header_rail').items,
    footerShop: readMenu(db, 'footer_shop'),
    footerCompany: readMenu(db, 'footer_company'),
    footerLegal: readMenu(db, 'footer_legal'),
    footerDiscover: readMenu(db, 'footer_discover'),
    announcement: {
      text,
      href,
      visible: visibleRaw !== 'false' && visibleRaw !== '0' && text.trim() !== '',
    },
    socials,
  };
}
