import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { buildCatalogueSnapshot, summarizeSnapshot } from '@/lib/catalogue-snapshot';
import { CATALOGUE_SEED_FILE, loadCatalogueSeed } from '@/lib/seed-catalogue';
import { persistentSeedPath } from '@/lib/db-path';

/**
 * THE CATALOGUE AS A FILE, FROM THE PANEL.
 *
 * Owner (2026-11-26): "what ever i will do on admin that should be the final
 * everywhere same should run" — and no assistant in the loop every time
 * products are imported.
 *
 *   GET  /api/admin/catalogue/snapshot   → download the snapshot
 *   POST /api/admin/catalogue/snapshot   → write it to data/seed/catalogue.json
 *                                          ON THIS HOST (what the boot loader
 *                                          reads first, before the bundled copy)
 *
 * GET is a plain file download, so the owner can commit it, keep it, or hand it
 * to anyone. POST is the "make what I just did the thing this server boots
 * from" button: after it succeeds, the next restart of a host with an empty
 * database seeds the catalogue as it stands right now — not as it stood when a
 * developer last ran a script.
 *
 * Both are admin-only and `no-store`. POST does not pretend to be durable: on a
 * host whose filesystem is wiped on restart it reports `persisted: true` for the
 * write it actually made and says plainly that a wipe removes it.
 */

export const dynamic = 'force-dynamic';

function denyUnless(user: Awaited<ReturnType<typeof getAuthUser>>, allowed: boolean) {
  if (!user || !allowed) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return null;
}

export async function GET() {
  const user = await getAuthUser();
  const denied = denyUnless(user, !!user && (user.permissions.all || user.permissions.products));
  if (denied) return denied;

  ensureDbReady();
  try {
    const snapshot = buildCatalogueSnapshot(getDb());
    const body = `${JSON.stringify(snapshot, null, 1)}\n`;
    const stamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="catalogue-${stamp}.json"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'X-Snapshot-Summary': summarizeSnapshot(snapshot),
      },
    });
  } catch (e: any) {
    console.error('Catalogue snapshot export error:', e);
    return NextResponse.json({ error: 'Could not build the snapshot' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function POST() {
  const user = await getAuthUser();
  // Writing the seed snapshot changes what a future first boot will publish.
  // Keep this host-level recovery operation full-admin only.
  const denied = denyUnless(user, !!user && user.permissions.all);
  if (denied) return denied;

  ensureDbReady();
  const target = path.resolve(/* turbopackIgnore: true */ process.cwd(), CATALOGUE_SEED_FILE);
  try {
    const snapshot = buildCatalogueSnapshot(getDb());
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(snapshot, null, 1)}\n`);

    // AND beside the database, outside the deployment, where a deploy cannot
    // reach it. That copy is read FIRST at boot (src/lib/seed-catalogue.ts), so
    // a snapshot taken here survives the next deploy instead of dying with the
    // directory it was written into.
    let persistedTo: string | null = null;
    try {
      const beside = persistentSeedPath();
      if (beside) {
        fs.mkdirSync(path.dirname(beside), { recursive: true });
        fs.writeFileSync(beside, `${JSON.stringify(snapshot, null, 1)}\n`);
        persistedTo = path.basename(beside);
      }
    } catch {
      /* the in-deploy copy is still valid for this deployment */
    }

    // Prove the write is readable and parses as a seed — otherwise the next
    // boot finds a file it cannot use and the owner is told nothing.
    const written = loadCatalogueSeed();
    const usable = !!written && Array.isArray(written.products) && written.products.length > 0;

    return NextResponse.json(
      {
        ok: usable,
        written: CATALOGUE_SEED_FILE,
        bytes: fs.statSync(target).size,
        summary: summarizeSnapshot(snapshot),
        loadsOnNextBoot: usable,
        // Named, not pathed: this copy is outside the deployment and survives it.
        persistedBesideDatabase: persistedTo,
        // The honest part: this wrote to THIS host's disk. A host that wipes
        // its filesystem on restart (serverless, an un-mounted container) keeps
        // the file until the next deploy, not forever. The download is the copy
        // that survives regardless.
        durableNote:
          'Written to this server\'s disk. If this host wipes its filesystem on restart, download the snapshot and commit it (data/seed/catalogue.json) instead — the bundled copy then always boots with your catalogue.',
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
    );
  } catch (e: any) {
    console.error('Catalogue snapshot write error:', e);
    return NextResponse.json(
      { ok: false, error: `Could not write ${CATALOGUE_SEED_FILE} on this server: ${e?.message || 'unknown error'}` },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
