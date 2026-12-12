import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { logEvent } from '@/lib/log';
import { parseClientErrorReport } from '@/lib/client-error-report';

/**
 * POST /api/client-error — a page boundary reports that it crashed.
 *
 * PUBLIC BY NECESSITY: the visitor whose page failed is, by definition, not
 * signed in. It is safe to be public because it accepts three short strings,
 * refuses anything that is not a same-origin path, is rate-limited per IP, and
 * writes only to the operator's own records — it can neither read nor change
 * catalogue content.
 *
 * WHY IT EXISTS: until now, `error.tsx` logged to the visitor's browser console.
 * A runtime failure could sit on a product page indefinitely with no trace
 * anywhere the owner looks.
 *
 * ALWAYS 204. A reporting endpoint that answers with errors of its own is a
 * second failure for a visitor who is already having a bad time.
 */
export const dynamic = 'force-dynamic';

const MAX_PER_MINUTE = 10;

export async function POST(req: NextRequest): Promise<NextResponse> {
  const noContent = () => new NextResponse(null, { status: 204 });

  try {
    if (!rateLimit(`client-error:${getClientIP(req)}`, MAX_PER_MINUTE, 60_000).allowed) {
      return noContent();
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return noContent();
    }

    const parsed = parseClientErrorReport(body);
    if (!parsed.ok) return noContent();

    const { report } = parsed;
    logEvent('error', 'client.error', {
      route: 'api.client-error',
      path: report.path,
      digest: report.digest,
      message: report.message,
    });

    ensureDbReady();
    getDb()
      .prepare(
        `INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details, ip_address)
         VALUES (?, NULL, 'client_error', 'page', ?, ?, '')`,
      )
      .run(uuid(), report.path, JSON.stringify({ message: report.message, digest: report.digest }));

    return noContent();
  } catch (error) {
    // Never let the reporter fail loudly in front of a visitor.
    logEvent('error', 'client.error.report_failed', { route: 'api.client-error', error });
    return noContent();
  }
}
