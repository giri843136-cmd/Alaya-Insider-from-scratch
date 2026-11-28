import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import {
  resolveImportBudget,
  recordedBudgetMiB,
  recordBudgetMiB,
  parseBudgetMiB,
  hostMemoryLimitMiB,
  suggestedBudgetMiB,
  MAX_RECORDED_BUDGET_MIB,
} from '@/lib/import-budget';

/**
 * Record (or clear) the host's import memory ceiling from inside the panel.
 *
 * WHY THIS EXISTS (owner report 2026-11-26): the import gate refuses every
 * upload while the host ceiling is unknown, and `IMPORT_MEM_BUDGET_MIB` is an
 * hPanel environment variable the owner could not set — so the panel was
 * asking for something it never offered a way to do. This route accepts the
 * same figure, from the same human, and stores it in `site_settings`.
 *
 * The rule the gate enforces is unchanged: a limit NOBODY HAS READ is not a
 * limit. What changes is who can record it, not whether anybody must.
 *
 *   GET    → what is in force now, and where it came from
 *   POST   → { budgetMiB: number } record it
 *   DELETE → forget it (the gate closes again unless the env var is set)
 *
 * The env var always wins: a recorded value can never raise or lower a
 * deployment's own budget, and this route says so in its response.
 */

function snapshot(db: any) {
  const resolved = resolveImportBudget(db);
  const hostLimitMiB = hostMemoryLimitMiB();
  const servingBaselineMiB = +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  return {
    budgetMiB: resolved.budgetMiB,
    source: resolved.source,
    ready: resolved.budgetMiB !== null,
    recordedBudgetMiB: recordedBudgetMiB(db),
    envBudgetMiB: parseBudgetMiB(process.env.IMPORT_MEM_BUDGET_MIB),
    hostLimitMiB,
    servingBaselineMiB,
    suggestedBudgetMiB: suggestedBudgetMiB(hostLimitMiB, servingBaselineMiB),
    note:
      resolved.source === 'env'
        ? 'IMPORT_MEM_BUDGET_MIB is set on this host, and it wins over anything recorded here. Change it in hPanel to change the gate.'
        : resolved.source === 'setting'
          ? 'Using the figure recorded in this panel. Set IMPORT_MEM_BUDGET_MIB in hPanel to take precedence.'
          : 'No ceiling has been read yet, so the import gate refuses every file.',
  };
}

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(snapshot(getDb()));
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body must be JSON: { "budgetMiB": number }' }, { status: 400 });
  }

  const parsed = parseBudgetMiB(body?.budgetMiB);
  if (parsed === null) {
    return NextResponse.json(
      {
        error:
          `"${body?.budgetMiB ?? ''}" is not a usable memory budget. Give a positive number of MiB (up to ${MAX_RECORDED_BUDGET_MIB}), ` +
          'below the host\'s actual memory limit — the container has overhead beyond this process. Nothing was changed.',
      },
      { status: 400 },
    );
  }

  const db = getDb();

  // A budget below the measured serving baseline can never admit an import, so
  // recording it would only swap one refusal for another. Refuse it here, where
  // the operator can still see why.
  const servingBaselineMiB = +(process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  if (parsed <= servingBaselineMiB) {
    return NextResponse.json(
      {
        error:
          `${parsed} MiB is not above this process's current serving baseline (${servingBaselineMiB} MiB), so every import would still be refused. ` +
          'Record a figure with room for the import on top of the baseline. Nothing was changed.',
      },
      { status: 400 },
    );
  }

  try {
    recordBudgetMiB(parsed, db);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Could not record the budget' }, { status: 400 });
  }

  try {
    db.prepare(
      `INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details)
       VALUES (lower(hex(randomblob(16))), ?, 'import.budget.recorded', 'setting', 'import_mem_budget_mib', ?)`,
    ).run(user.id, `Recorded import memory budget ${parsed} MiB (was ${recordedBudgetMiB(db) === parsed ? 'unset' : 'changed'})`);
  } catch {
    // activity logging is best-effort; the setting is already written
  }

  return NextResponse.json({ ok: true, ...snapshot(db) });
}

export async function DELETE() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = getDb();
  recordBudgetMiB(null, db);
  return NextResponse.json({ ok: true, ...snapshot(db) });
}
