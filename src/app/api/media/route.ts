import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import fs from 'fs';
import path from 'node:path';
import { ensureMediaStorage } from '@/lib/media-storage';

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
  ['hero_slides', ['desktop_image', 'tablet_image', 'mobile_image', 'image', 'image_mobile']],
  ['collections', ['cover_image', 'image']],
  ['articles', ['featured_image', 'image', 'content']],
  ['brands', ['logo']],
];

function buildUsageMap(db: ReturnType<typeof getDb>): Map<string, number> {
  const refs = new Map<string, number>();
  for (const [table, columns] of USAGE_SOURCES) {
    let available: string[] = [];
    try {
      available = (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).map((c) => String(c.name));
    } catch {
      continue;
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
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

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
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  if (!id) return NextResponse.json({ error: 'Media id is required.' }, { status: 400 });
  const db = getDb();

  const item = db.prepare('SELECT * FROM media WHERE id = ?').get(id) as any;
  if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const usedCount = buildUsageMap(db).get(String(item.url || '')) || 0;
  if (usedCount > 0 && body?.force !== true) {
    return NextResponse.json(
      {
        error: `Image is currently referenced in ${usedCount} place(s). Remove references first or confirm forced deletion.`,
        used_count: usedCount,
        in_use: true,
      },
      { status: 409 },
    );
  }

  // Delete from the same persistent directory used by the upload route.
  // A database filename is data, not a path: accept only a single leaf name
  // and re-check symlink resolution before unlinking it.
  const filename = String(item.filename || '');
  if (!filename || path.basename(filename) !== filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return NextResponse.json({ error: 'Invalid media filename.' }, { status: 400 });
  }

  let mediaDir: string;
  try {
    mediaDir = fs.realpathSync(ensureMediaStorage().dir);
  } catch {
    return NextResponse.json({ error: 'Persistent media storage is unavailable.' }, { status: 503 });
  }

  const filePath = path.join(mediaDir, filename);
  if (fs.existsSync(filePath)) {
    let realFile: string;
    try {
      realFile = fs.realpathSync(filePath);
    } catch {
      return NextResponse.json({ error: 'Media file could not be verified.' }, { status: 409 });
    }
    if (fs.lstatSync(filePath).isSymbolicLink() || !realFile.startsWith(mediaDir + path.sep) || !fs.statSync(realFile).isFile()) {
      return NextResponse.json({ error: 'Media file is outside the media library or is not a regular file.' }, { status: 409 });
    }
    try {
      // Unlink the validated leaf itself, never a symlink target resolved by realpath.
      fs.unlinkSync(filePath);
    } catch {
      return NextResponse.json({ error: 'Media file could not be removed. The library record was kept.' }, { status: 500 });
    }
  }

  db.prepare('DELETE FROM media WHERE id = ?').run(id);
  return NextResponse.json({ success: true });
}
