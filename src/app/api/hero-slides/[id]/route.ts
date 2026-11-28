import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';

/**
 * P3 (owner ruling 2026-09-22): the REST shape the docs advertise.
 *
 * THE DEFECT: /api/hero-slides/<id> had NO route module — Next.js answered
 * PUTs with a PLAIN-TEXT/HTML 500, violating "no admin API response may be
 * text/html, and no 4xx or 5xx may lack a JSON error object". A documented
 * happy path must exist as a real handler.
 *
 * Semantics mirror the collection route's id-in-body slide update (the P1
 * merge-over-existing contract): a partial update touches ONLY supplied
 * fields; a status change requires the FULL row; unknown id -> named 404;
 * wrong-shape input -> 400 JSON naming the problem.
 *
 * The collection route (id in body) remains supported: the editor UI uses
 * it and is unchanged.
 */

const EDITABLE = [
  'eyebrow', 'headline', 'description', 'primary_cta_label', 'primary_cta_url',
  'secondary_cta_label', 'secondary_cta_url', 'desktop_image', 'tablet_image',
  'mobile_image', 'background_color', 'text_alignment', 'text_color', 'layout',
  'status', 'sort_order', 'start_date', 'end_date',
] as const;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const slide = getDb().prepare('SELECT * FROM hero_slides WHERE id = ?').get(id) as any;
  if (!slide) return NextResponse.json({ error: 'Slide not found' }, { status: 404 });
  return NextResponse.json({ slide });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json({ error: 'Request body must be a JSON object of slide fields' }, { status: 400 });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM hero_slides WHERE id = ?').get(id) as any;
  if (!existing) return NextResponse.json({ error: 'Slide not found' }, { status: 404 });

  const supplied = EDITABLE.filter(col => Object.prototype.hasOwnProperty.call(data, col));
  if (supplied.length === 0) {
    return NextResponse.json({ error: 'No slide fields to update' }, { status: 400 });
  }

  const isFullRow = supplied.length === EDITABLE.length;
  if (supplied.includes('status') && !isFullRow) {
    return NextResponse.json(
      { error: 'Status changes require the full slide payload — resend every field, or edit the slide without changing status' },
      { status: 400 },
    );
  }

  const next: Record<string, unknown> = {};
  for (const col of EDITABLE) {
    if (col === 'status') {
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
    next.start_date, next.end_date, id,
  );

  invalidateContent('homepage');
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM hero_slides WHERE id = ?').get(id) as any;
  if (!existing) return NextResponse.json({ error: 'Slide not found' }, { status: 404 });
  db.prepare('DELETE FROM hero_slides WHERE id = ?').run(id);
  return NextResponse.json({ success: true });
}
