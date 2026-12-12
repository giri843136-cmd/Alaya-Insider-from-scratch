import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { checkChromeHref, checkChromeLabel } from '@/lib/chrome-links';
import {
  MENU_LOCATIONS,
  isMenuLocation,
  type ChromeLink,
  type MenuLocation,
} from '@/lib/chrome-defaults';
import { readMenu } from '@/lib/chrome';
import { invalidateContent } from '@/lib/revalidate';

/**
 * JOB B (owner, 2026-11-20): the Storefront Chrome write path.
 *
 * Admin-only (GET and PUT). The href rule is the SAME function the guard
 * suite uses (src/lib/chrome-links.ts), so a link the guard would refuse can
 * never be saved by the admin either.
 */

function validateItems(raw: unknown): { ok: true; items: ChromeLink[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'items must be an array of links' };
  const items: ChromeLink[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row: any = raw[i];
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      return { ok: false, error: `items[${i}] must be an object with label and href` };
    }
    const label = checkChromeLabel(row.label);
    if (!label.ok) return { ok: false, error: `items[${i}]: ${label.error}` };
    const href = checkChromeHref(row.href);
    if (!href.ok) return { ok: false, error: `items[${i}]: ${href.error}` };
    items.push({
      label: String(row.label).trim(),
      href: String(row.href).trim(),
      visible: row.visible !== false,
      // Normalised to the array index — the array IS the order.
      sort: i,
    });
  }
  return { ok: true, items };
}

function summarise(items: ChromeLink[]): string {
  return items.map((i) => `${i.visible ? '' : '(hidden) '}${i.label} → ${i.href}`).join(', ');
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();

  const db = getDb();
  const location = new URL(req.url).searchParams.get('location');

  if (location !== null && location !== '') {
    if (!isMenuLocation(location)) {
      return NextResponse.json(
        { error: `Unknown location "${location}". Expected one of: ${MENU_LOCATIONS.join(', ')}` },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { menu: readMenu(db, location as MenuLocation) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const menus = Object.fromEntries(
    MENU_LOCATIONS.map((loc) => [loc, readMenu(db, loc)]),
  );
  return NextResponse.json({ menus }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PUT(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Request body must be valid JSON: { location, items }' },
      { status: 400 },
    );
  }

  const location = payload?.location;
  if (!isMenuLocation(location)) {
    return NextResponse.json(
      { error: location ? `Unknown location "${location}"` : 'location is required' },
      { status: 400 },
    );
  }

  const validated = validateItems(payload?.items);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });

  const title = typeof payload?.title === 'string' && payload.title.trim() ? payload.title.trim().slice(0, 60) : undefined;

  let meta: Record<string, unknown> | undefined;
  if (payload?.meta !== undefined) {
    if (!payload.meta || typeof payload.meta !== 'object' || Array.isArray(payload.meta)) {
      return NextResponse.json({ error: 'meta must be an object' }, { status: 400 });
    }
    const limit = Number(payload.meta.limit);
    meta = {};
    if (Number.isFinite(limit) && limit > 0) meta.limit = Math.min(30, Math.floor(limit));
    if (payload.meta.source === 'departments') meta.source = 'departments';
  }

  try {
    const db = getDb();
    const before = readMenu(db, location);

    if (title !== undefined && title !== before.title) {
      // Titles are chrome copy; the 60-char cap matches the label rule.
      if (title.length > 60) return NextResponse.json({ error: 'title must be 60 characters or fewer' }, { status: 400 });
    }

    const existing = db.prepare('SELECT id FROM menus WHERE location = ? LIMIT 1').get(location) as { id: string } | undefined;
    const nextTitle = title ?? before.title;
    const nextMeta = meta ? { ...before.meta, ...meta } : before.meta;
    const itemsJson = JSON.stringify(validated.items);

    if (existing) {
      db.prepare(
        `UPDATE menus SET title = ?, items = ?, meta = ?, updated_at = datetime('now') WHERE id = ?`,
      ).run(nextTitle, itemsJson, JSON.stringify(nextMeta), existing.id);
    } else {
      db.prepare(
        `INSERT INTO menus (id, location, title, items, meta, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))`,
      ).run(uuid(), location, nextTitle, itemsJson, JSON.stringify(nextMeta));
    }

    db.prepare(
      'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      uuid(),
      user.id,
      'updated',
      'menu',
      location,
      `Chrome ${location} saved: [${summarise(before.items)}] → [${summarise(validated.items)}]`,
    );

    invalidateContent('navigation');
    return NextResponse.json(
      { success: true, menu: readMenu(db, location) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e: any) {
    console.error('Menu update error:', e);
    return NextResponse.json({ error: 'Failed to save chrome links' }, { status: 500 });
  }
}
