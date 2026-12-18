/**
 * Admin-namespaced twin (owner brand-bug step 2, 2026-09-21): admin surfaces
 * read AND write via /api/admin/* only. Re-exports the canonical handlers
 * verbatim — one implementation, two gated entry points (owner decision #2
 * convention). The public route keeps its own gating unchanged.
 */
import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { GET as publicGet } from '../../homepage/route';

export async function GET() {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.content || user.permissions.settings)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return publicGet();
}
export { PUT } from '../../homepage/route';
