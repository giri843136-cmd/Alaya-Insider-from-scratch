import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';
import { safeOutboundUrl } from '@/lib/outbound-url';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM affiliate_links WHERE id = ?').get(id) as Record<string, any> | undefined;
  if (!existing) {
    return NextResponse.json({ error: 'Affiliate link not found' }, { status: 404 });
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

  let nextDestination = existing.destination_url;
  if (body.destination_url !== undefined) {
    const valid = safeOutboundUrl(body.destination_url);
    if (!valid || valid.length > 2048) {
      return NextResponse.json({ error: 'Destination must be an absolute HTTP or HTTPS URL.' }, { status: 400 });
    }
    nextDestination = valid;
  }

  const nextActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;
  const nextMarketplace = typeof body.marketplace === 'string' ? body.marketplace.trim().slice(0, 100) : existing.marketplace;
  const nextNetwork = typeof body.affiliate_network === 'string' ? body.affiliate_network.trim().slice(0, 100) : existing.affiliate_network;

  db.prepare(
    `UPDATE affiliate_links
     SET destination_url = ?, is_active = ?, marketplace = ?, affiliate_network = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(nextDestination, nextActive, nextMarketplace, nextNetwork, id);

  invalidateContent('product');
  return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM affiliate_links WHERE id = ?').get(id);
  if (!existing) {
    return NextResponse.json({ error: 'Affiliate link not found' }, { status: 404 });
  }
  db.prepare('DELETE FROM affiliate_links WHERE id = ?').run(id);
  invalidateContent('product');
  return NextResponse.json({ success: true });
}
