import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const categories = getDb()
    .prepare('SELECT id, name, slug FROM article_categories ORDER BY name ASC')
    .all();

  return NextResponse.json({ categories });
}
