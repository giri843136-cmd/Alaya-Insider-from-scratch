import { measurementId } from '@/lib/storefront-settings';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';

/**
 * WAVE 0.5b: the full site_settings table (incl. contact_email and every
 * other admin-configured value) must not leave the server unauthenticated.
 * The admin settings page is the only consumer; PUT is already gated.
 */
export async function GET() {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();
  const db = getDb();
  const settings = db.prepare('SELECT * FROM site_settings').all() as any[];
  const obj: Record<string, string> = {};
  settings.forEach(s => obj[s.key] = s.value);
  return NextResponse.json({ settings: obj });
}

export async function PUT(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // P3 (owner ruling 2026-09-22): wrong-shape input is a CLIENT error —
  // a flat body (or empty object) must be 400 naming the expected shape,
  // never a caught 500. (Pre-fix: flat body -> 500 "Failed to update
  // settings", reproduced in the step-3 sweep.)
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON: { "settings": { key: value } }' }, { status: 400 });
  }
  const settings = payload?.settings;
  if (settings && typeof settings.analytics_id === 'string' && settings.analytics_id.trim() && !measurementId(settings.analytics_id)) {
    return NextResponse.json({error:'Enter a GA4 measurement ID beginning with G- or leave the field empty.'}, {status:400});
  }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) || Object.keys(settings).length === 0) {
    return NextResponse.json(
      { error: 'Body must be { "settings": { key: value, ... } } with at least one setting — none was supplied' },
      { status: 400 },
    );
  }

  try {
    const db = getDb();

    const stmt = db.prepare(`INSERT INTO site_settings (key, value, group_name, updated_at) VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);

    for (const [key, value] of Object.entries(settings)) {
      stmt.run(key, String(value), 'general');
    }

    invalidateContent('settings');
    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error('Settings update error:', e);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
