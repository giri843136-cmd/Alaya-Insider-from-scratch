import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { offsiteBackupStatus, runOffsiteBackupNow } from '@/lib/offsite-backup';

/**
 * THE OFF-HOST COPY, ASKABLE AND RUNNABLE FROM A PHONE.
 *
 *   GET  /api/admin/backup   → is it configured, what did it last do
 *   POST /api/admin/backup   → take one now (the daily timer needs no button)
 *
 * Admin session required, like every other write. The daily schedule runs by
 * itself from the boot path; this exists so the owner can prove it works the day
 * it is switched on instead of waiting until 03:00 and hoping.
 *
 * It answers with counts and timestamps only — never the key, never a URL that
 * carries one.
 */
export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ success: true, backup: offsiteBackupStatus() });
}

export async function POST() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const result = await runOffsiteBackupNow();
  // A configuration gap is not a server error — it is an answer.
  const status = result.skipped ? 200 : result.ok ? 200 : 502;
  return NextResponse.json({ success: result.ok, ...result }, { status });
}
