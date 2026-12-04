import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { syncSupplierRanks, storedSignals, discoverRails } from '@/lib/supplier-rank';

/**
 * SUPPLIER RANKINGS — the evidence behind the curation draft.
 *
 * There are no ratings anywhere in this catalogue and no sales history yet, so
 * "what sells" comes from the supplier's own ranked collections. POST reads
 * them and stores one row per product per rail; GET reports what is stored so
 * the panel can say how old the evidence is.
 *
 * Double-gated like every /api/admin/* route. It writes only `supplier_signals`
 * — it never touches a product, a status or a price.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(user: Awaited<ReturnType<typeof getAuthUser>>) {
  return Boolean(user && (user.permissions.all || user.permissions.products));
}

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!authorized(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const signals = storedSignals();
  const rails = [...new Set(signals.map((s) => s.rail))];
  const syncedAt = signals.reduce<string | null>((latest, s) => (!latest || s.synced_at > latest ? s.synced_at : latest), null);
  return NextResponse.json(
    { ranked: new Set(signals.map((s) => s.product_id)).size, rows: signals.length, rails, syncedAt },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!authorized(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const report = await syncSupplierRanks();
    return NextResponse.json(report, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    // "Request failed (HTTP 500)" told the owner nothing last time. A refusal
    // from the supplier is a sentence, and the panel shows it as one.
    const rails = await discoverRails().catch(() => []);
    return NextResponse.json(
      {
        error: `the supplier's rankings could not be read: ${String(error?.message ?? error).slice(0, 180)}`,
        railsSeen: rails.map((r) => r.handle),
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
