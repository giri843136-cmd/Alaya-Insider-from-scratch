import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { verifyCronSecret } from '@/lib/cron-auth';
import { runDueScheduledAutomations } from '@/lib/automation-engine';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function isAuthorized(req: NextRequest): Promise<boolean> {
  if (verifyCronSecret(req.headers)) return true;
  const user = await getAuthUser();
  return Boolean(user && (user.permissions.all || user.permissions.settings));
}

async function handleCron(req: NextRequest) {
  ensureDbReady();
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const report = await runDueScheduledAutomations(getDb());
  return NextResponse.json({ ok: true, ...report });
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
