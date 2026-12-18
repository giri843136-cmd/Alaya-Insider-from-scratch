import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import {
  listAutomationState,
  runAutomationJob,
  setGlobalAutomationPaused,
  toggleAutomationJob,
} from '@/lib/automation-engine';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json(listAutomationState(getDb()));
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const db = getDb();
  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'set_global_pause') {
    if (typeof body.paused !== 'boolean') {
      return NextResponse.json({ error: 'paused must be true or false' }, { status: 400 });
    }
    setGlobalAutomationPaused(db, body.paused);
    return NextResponse.json({ ok: true, ...listAutomationState(db) });
  }

  if (action === 'toggle_job') {
    const jobId = typeof body.jobId === 'string' ? body.jobId : '';
    if (!jobId || typeof body.enabled !== 'boolean') {
      return NextResponse.json({ error: 'jobId and enabled are required' }, { status: 400 });
    }
    const updated = toggleAutomationJob(db, jobId, body.enabled);
    if (!updated) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    return NextResponse.json({ ok: true, ...listAutomationState(db) });
  }

  if (action === 'run_job') {
    const jobId = typeof body.jobId === 'string' ? body.jobId : '';
    if (!jobId) {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
    }
    try {
      const result = await runAutomationJob(db, jobId, {
        triggerType: 'manual',
        allowWhilePaused: Boolean(body.allowWhilePaused),
      });
      if (jobId === 'collection-health-sync') invalidateContent('collection');
      else if (jobId === 'marketplace-feed-check') invalidateContent('product');
      return NextResponse.json({ ok: result.status !== 'failed', result, ...listAutomationState(db) });
    } catch (e) {
      return NextResponse.json({ error: (e as Error)?.message || 'Failed to run automation job' }, { status: 400 });
    }
  }

  return NextResponse.json({ error: 'Unsupported automation action' }, { status: 400 });
}
