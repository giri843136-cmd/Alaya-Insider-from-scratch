import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { verifyCronSecret } from '@/lib/cron-auth';

/**
 * CRON: keep pulling supplier photographs until there are none left.
 *
 * Same code path as the button, so the scheduled run and the manual run cannot
 * drift. Idempotent: a run with nothing left returns immediately. Schedule it
 * hourly while the backlog is large; it becomes free once it is empty.
 */
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req.headers)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  ensureDbReady();
  const { POST } = await import('../../admin/supplier-images/route');
  return POST(req);
}

export async function POST(req: NextRequest) {
  return GET(req);
}
