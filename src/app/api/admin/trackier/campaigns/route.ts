import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { readTrackierCampaigns } from '@/lib/trackier-campaigns';

export const dynamic = 'force-dynamic';
export async function GET() {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const result = await readTrackierCampaigns(process.env.TRACKIER_API_KEY);
  return NextResponse.json(result, { status: result.ok ? 200 : result.code === 'not_configured' ? 503 : 502, headers: { 'Cache-Control': 'no-store' } });
}
