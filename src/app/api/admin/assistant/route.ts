import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import {
  applyAssistantAction,
  askBusinessAssistant,
  getBusinessSummary,
  previewAssistantAction,
  rollbackAssistantAction,
  type AssistantActionName,
} from '@/lib/admin-assistant';

const VALID_ACTIONS = new Set<string>([
  'deactivate_empty_collections',
  'fill_rule_collections',
  'unpublish_broken_products',
  'run_validation_audit',
]);

export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products || user.permissions.settings)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const mode = new URL(req.url).searchParams.get('mode') || 'summary';
  const summary = getBusinessSummary(db);
  const auditLogs = db
    .prepare(`SELECT * FROM assistant_audit_logs ORDER BY created_at DESC LIMIT 20`)
    .all();

  if (mode === 'summary') {
    return NextResponse.json({ summary, auditLogs });
  }

  return NextResponse.json({ summary, auditLogs });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products || user.permissions.settings)) {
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
  const mode = typeof body.mode === 'string' ? body.mode : 'diagnose';
  const actor = { id: user.id, name: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username };

  if (mode === 'diagnose') {
    const question = typeof body.question === 'string' ? body.question : '';
    if (!question.trim()) {
      return NextResponse.json({ error: 'Question is required' }, { status: 400 });
    }
    const response = askBusinessAssistant(db, question);
    return NextResponse.json({ response, summary: getBusinessSummary(db) });
  }

  if (mode === 'preview') {
    const action = typeof body.action === 'string' ? body.action : '';
    if (!VALID_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Invalid assistant action' }, { status: 400 });
    }
    const response = previewAssistantAction(db, action as AssistantActionName);
    return NextResponse.json({ response, summary: getBusinessSummary(db) });
  }

  if (mode === 'apply') {
    if (!user.permissions.all && !user.permissions.products) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const action = typeof body.action === 'string' ? body.action : '';
    if (!VALID_ACTIONS.has(action)) {
      return NextResponse.json({ error: 'Invalid assistant action' }, { status: 400 });
    }
    const response = await applyAssistantAction(db, action as AssistantActionName, actor);
    invalidateContent('collection');
    invalidateContent('product');
    const auditLogs = db
      .prepare(`SELECT * FROM assistant_audit_logs ORDER BY created_at DESC LIMIT 20`)
      .all();
    return NextResponse.json({ response, summary: getBusinessSummary(db), auditLogs });
  }

  if (mode === 'rollback') {
    if (!user.permissions.all && !user.permissions.products) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const auditId = typeof body.auditId === 'string' ? body.auditId : '';
    if (!auditId) {
      return NextResponse.json({ error: 'auditId is required' }, { status: 400 });
    }
    try {
      const response = rollbackAssistantAction(db, auditId, actor);
      invalidateContent('collection');
      invalidateContent('product');
      const auditLogs = db
        .prepare(`SELECT * FROM assistant_audit_logs ORDER BY created_at DESC LIMIT 20`)
        .all();
      return NextResponse.json({ response, summary: getBusinessSummary(db), auditLogs });
    } catch (e) {
      return NextResponse.json({ error: (e as Error)?.message || 'Rollback failed' }, { status: 400 });
    }
  }

  return NextResponse.json({ error: 'Unsupported assistant mode' }, { status: 400 });
}
