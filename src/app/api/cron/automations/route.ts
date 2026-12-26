import {priorityAudit} from '@/lib/priority-audit';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { verifyCronSecret, isCronAuthorized } from '@/lib/cron-auth';
import { runDueScheduledAutomations } from '@/lib/automation-engine';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function isAuthorized(req: NextRequest): Promise<boolean> {
  return isCronAuthorized(req);
}

async function handleCron(req: NextRequest) {
  ensureDbReady();
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const report = await runDueScheduledAutomations(getDb());
  let quality;
  try {
    const audit = priorityAudit(getDb());
    quality = { scanned:audit.items.length, issues:audit.totals, searches:audit.history };
  } catch {
    quality = { error:'Priority review unavailable' };
    console.error('[automations] Priority review unavailable');
  }
  return NextResponse.json({ ok: true, quality, ...report });
}


export async function POST(req: NextRequest) {
  return handleCron(req);
}
