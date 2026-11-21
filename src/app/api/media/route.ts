import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import fs from 'fs';
import path from 'path';

/**
 * Every place an uploaded file can be referenced by URL.
 *
 * 2026-11-22 — the media library could not answer "is this file used?". Files
 * accumulated (measured on the last real DB: 5 rows, 4 unreferenced) and the
 * only way to know was to open each category and look. Each entry is skipped
 * unless the table AND column exist in this schema, so an older database can
 * never make this route throw.
 */
const USAGE_SOURCES: [string, string[]][] = [
  ['categories', ['image', 'banner_image', 'banner_image_mobile']],
  ['products', ['primary_image', 'thumbnail', 'gallery_images']],
  ['hero_slides', ['image', 'image_mobile']],
  ['collections', ['image']],
  ['articles', ['image', 'featured_image']],
  ['brands', ['logo']],
];

function buildUsageMap(db: ReturnType<typeof getDb>): Map<string, number> {
  const refs = new Map<string, number>();
  for (const [table, columns] of USAGE_SOURCES) {
    let available: string[] = [];
    try {
      available = (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).map((c) => String(c.name));
    } catch {
      continue; // table absent in this schema
    }
    for (const column of columns) {
      if (!available.includes(column)) continue;
      let rows: any[] = [];
      try {
        rows = db.prepare(`SELECT ${column} AS v FROM ${table} WHERE ${column} IS NOT NULL AND ${column} <> ''`).all() as any[];
      } catch {
        continue;
      }
      for (const row of rows) {
        // gallery_images holds a JSON array; the regex works for that AND for a
        // plain single URL, so one scan covers both shapes.
        for (const m of String(row.v).matchAll(/\/api\/uploads\/[A-Za-z0-9._-]+/g)) {
          refs.set(m[0], (refs.get(m[0]) || 0) + 1);
        }
      }
    }
  }
  return refs;
}

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const refs = buildUsageMap(db);
  const media = (db.prepare('SELECT * FROM media ORDER BY created_at DESC').all() as any[]).map((m) => {
    const used = refs.get(String(m.url)) || 0;
    // A hint for the panel; DELETE never consults it — removing a file is the
    // owner's decision, and a stale reference is his to see, not to lose.
    return { ...m, used_count: used, in_use: used > 0 };
  });
  return NextResponse.json({ media });
}

export async function DELETE(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await req.json();
  const db = getDb();

  const item = db.prepare('SELECT * FROM media WHERE id = ?').get(id) as any;
  if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  // Delete file
  const filePath = path.resolve(process.cwd(), 'uploads/images', item.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

  db.prepare('DELETE FROM media WHERE id = ?').run(id);
  return NextResponse.json({ success: true });
}
