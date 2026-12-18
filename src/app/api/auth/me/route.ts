import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }
  const sec = getDb()
    .prepare('SELECT two_factor_enabled, two_factor_secret FROM users WHERE id = ?')
    .get(user.id) as { two_factor_enabled?: number; two_factor_secret?: string } | undefined;
  return NextResponse.json({
    user: {
      ...user,
      two_factor_enabled: Boolean(sec?.two_factor_enabled && sec?.two_factor_secret),
    },
  });
}
