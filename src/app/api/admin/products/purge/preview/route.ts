import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { previewPurgeBySlugs } from '@/lib/product-purge';

/**
 * WHAT THE DELETE WOULD DO (owner, 2026-12-04: "delete products permanently
 * which are in drop decision including images").
 *
 * A permanent delete deserves numbers before the click, not after. This answers
 * the question in one read: how many products of this list exist, how many are
 * still published (they disappear from the shop), how many image files go with
 * them, how many are shared with a surviving row and are therefore kept, and
 * how much disk that is.
 *
 * It reads only. Nothing here can delete anything — the purge itself stays the
 * one gated endpoint that requires explicit row ids and the owner's
 * acknowledgement.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Send { slugs: [...] } — the exact list to look at.' }, { status: 400 });
  }

  const slugs = Array.isArray(body?.slugs) ? body.slugs.filter((s: unknown) => typeof s === 'string') : [];
  if (!slugs.length) return NextResponse.json({ error: 'Send { slugs: [...] } — the exact list to look at.' }, { status: 400 });
  if (slugs.length > 2000) return NextResponse.json({ error: 'That is more than 2,000 rows — split the list.' }, { status: 400 });

  const preview = previewPurgeBySlugs(slugs);
  return NextResponse.json(preview, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
