import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const subs = db.prepare('SELECT email, first_name, source, is_active, subscribed_at FROM newsletter_subscribers ORDER BY subscribed_at DESC').all() as any[];

  const csvCell = (value: unknown): string => {
    let text = value == null ? '' : String(value);
    // Prevent spreadsheet formula execution in customer-controlled fields.
    if (/^\s*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';
  };
  const csv = ['Email,First Name,Source,Active,Subscribed At'];
  for (const subscriber of subs) {
    csv.push([
      subscriber.email,
      subscriber.first_name,
      subscriber.source,
      subscriber.is_active ? 'Yes' : 'No',
      subscriber.subscribed_at,
    ].map(csvCell).join(','));
  }

  return new NextResponse(csv.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename=subscribers.csv',
    },
  });
}
