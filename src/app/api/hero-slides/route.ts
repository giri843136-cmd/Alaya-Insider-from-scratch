import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { invalidateContent } from '@/lib/revalidate';

export async function GET(req: NextRequest) {
  ensureDbReady();
  const db = getDb();
  const isAdmin = new URL(req.url).searchParams.get('admin') === 'true';

  // WAVE 0.5b: ?admin=true returns draft/scheduled slides with status fields
  // — admin-only data, fail CLOSED (401) for unauthenticated callers.
  if (isAdmin) {
    const user = await getAuthUser();
    if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let slides;
  if (isAdmin) {
    slides = db.prepare('SELECT * FROM hero_slides ORDER BY sort_order ASC').all();
  } else {
    // Only published + within date range
    slides = db.prepare(`SELECT * FROM hero_slides WHERE status = 'published'
      AND (start_date IS NULL OR start_date <= datetime('now'))
      AND (end_date IS NULL OR end_date >= datetime('now'))
      ORDER BY sort_order ASC`).all();
  }

  const settings: Record<string, string> = {};
  (db.prepare('SELECT * FROM hero_settings').all() as any[]).forEach((s: any) => { settings[s.key] = s.value; });

  return NextResponse.json({ slides, settings });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const db = getDb();
  const id = uuid();
  const maxOrder = (db.prepare('SELECT MAX(sort_order) as m FROM hero_slides').get() as any).m || 0;

  db.prepare(`INSERT INTO hero_slides (id, eyebrow, headline, description, primary_cta_label, primary_cta_url,
    secondary_cta_label, secondary_cta_url, desktop_image, tablet_image, mobile_image,
    background_color, text_alignment, text_color, layout, status, sort_order, start_date, end_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, data.eyebrow||'', data.headline||'', data.description||'',
      data.primary_cta_label||'', data.primary_cta_url||'',
      data.secondary_cta_label||'', data.secondary_cta_url||'',
      data.desktop_image||'', data.tablet_image||'', data.mobile_image||'',
      data.background_color||'#f8f6f3', data.text_alignment||'left', data.text_color||'dark',
      data.layout||'text-left', data.status||'draft', maxOrder + 1,
      data.start_date||null, data.end_date||null);

  invalidateContent('homepage');
  return NextResponse.json({ id }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  const db = getDb();

  // Update settings
  if (data.settings) {
    const stmt = db.prepare('INSERT OR REPLACE INTO hero_settings (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(data.settings)) stmt.run(k, v as string);
    invalidateContent('homepage');
  return NextResponse.json({ success: true });
  }

  // Update slide — P1 MERGE-OVER-EXISTING (owner ruling 2026-09-22).
  //
  // THE DEFECT THIS REPLACES: the old PUT wrote every column from the body
  // with `||''` / `||'draft'` defaults, so a partial body silently WIPED every
  // omitted field and flipped status to draft — while returning 200 success
  // (reproduced twice live before this fix). New contract:
  //
  //   1. A partial update touches ONLY the supplied fields (absent ≠ empty —
  //      an explicit "" applies, an absent key never does).
  //   2. NO partial write can change `status`: a body that supplies status
  //      without EVERY editable field is refused 400. Full-row writes may
  //      change status.
  //   3. Unknown slide id -> named 404 (pre-fix: silent success no-op).
  if (data.id) {
    const existing = db.prepare('SELECT * FROM hero_slides WHERE id = ?').get(data.id) as any;
    if (!existing) {
      return NextResponse.json({ error: 'Slide not found' }, { status: 404 });
    }

    const EDITABLE = [
      'eyebrow', 'headline', 'description', 'primary_cta_label', 'primary_cta_url',
      'secondary_cta_label', 'secondary_cta_url', 'desktop_image', 'tablet_image',
      'mobile_image', 'background_color', 'text_alignment', 'text_color', 'layout',
      'status', 'sort_order', 'start_date', 'end_date',
    ] as const;

    const supplied = EDITABLE.filter(col =>
      Object.prototype.hasOwnProperty.call(data, col));

    if (supplied.length === 0) {
      return NextResponse.json({ error: 'No slide fields to update' }, { status: 400 });
    }

    const isFullRow = supplied.length === EDITABLE.length;

    // Rule 2: status is only writable by a FULL-row payload. (The editor's
    // save always sends the whole slide, so the UI path is unaffected.)
    if (supplied.includes('status') && !isFullRow) {
      return NextResponse.json(
        { error: 'Status changes require the full slide payload — resend every field, or edit the slide without changing status' },
        { status: 400 },
      );
    }

    const next: Record<string, unknown> = {};
    for (const col of EDITABLE) {
      if (col === 'status') {
        // status changes ONLY via a full-row write (checked above)
        next[col] = isFullRow ? data.status : existing.status;
      } else if (supplied.includes(col)) {
        next[col] = data[col];
      } else {
        next[col] = existing[col];
      }
    }

    db.prepare(
      `UPDATE hero_slides SET eyebrow=?, headline=?, description=?,
        primary_cta_label=?, primary_cta_url=?, secondary_cta_label=?, secondary_cta_url=?,
        desktop_image=?, tablet_image=?, mobile_image=?, background_color=?,
        text_alignment=?, text_color=?, layout=?, status=?, sort_order=?,
        start_date=?, end_date=?, updated_at=datetime('now') WHERE id=?`,
    ).run(
      next.eyebrow, next.headline, next.description,
      next.primary_cta_label, next.primary_cta_url,
      next.secondary_cta_label, next.secondary_cta_url,
      next.desktop_image, next.tablet_image, next.mobile_image,
      next.background_color, next.text_alignment, next.text_color,
      next.layout, next.status, next.sort_order,
      next.start_date, next.end_date, data.id,
    );
    invalidateContent('homepage');
    return NextResponse.json({ success: true });
  }

  // Bulk reorder
  if (data.order) {
    const stmt = db.prepare('UPDATE hero_slides SET sort_order = ? WHERE id = ?');
    data.order.forEach((id: string, i: number) => stmt.run(i, id));
    invalidateContent('homepage');
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  if (!id) return NextResponse.json({ error: 'Slide id is required' }, { status: 400 });
  getDb().prepare('DELETE FROM hero_slides WHERE id = ?').run(id);
  invalidateContent('homepage');
  return NextResponse.json({ success: true });
}
