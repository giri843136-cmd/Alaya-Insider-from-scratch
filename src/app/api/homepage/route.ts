import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import { parseContentObject } from '@/lib/json-lists';

export async function GET() {
  ensureDbReady();
  const db = getDb();
  const user = await getAuthUser();
  const canReadAdmin = Boolean(user && (user.permissions.all || user.permissions.content || user.permissions.settings));
  const sections = db.prepare(
    canReadAdmin
      ? 'SELECT * FROM homepage_sections ORDER BY sort_order ASC'
      : 'SELECT * FROM homepage_sections WHERE is_visible = 1 ORDER BY sort_order ASC',
  ).all();
  return NextResponse.json({
    sections: sections.map((s: any) => ({
      ...s,
      content: parseContentObject(s.content),
    }))
  });
}

export async function PUT(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const sections = body?.sections;
  if (!Array.isArray(sections)) {
    return NextResponse.json({ error: 'sections must be an array.' }, { status: 400 });
  }
  const db = getDb();

  const stmt = db.prepare(`
    UPDATE homepage_sections SET title = ?, subtitle = ?, content = ?, sort_order = ?, is_visible = ?, updated_at = datetime('now')
    WHERE id = ?
  `);

  db.transaction(() => {
    for (const s of sections) {
      stmt.run(s.title || '', s.subtitle || '', JSON.stringify(s.content || {}), s.sort_order || 0, s.is_visible ? 1 : 0, s.id);
    }
  })();

  invalidateContent('homepage');
  return NextResponse.json({ success: true });
}
