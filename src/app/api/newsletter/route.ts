import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { rateLimit, getClientIP } from "@/lib/rate-limit";
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { readJsonBody, validateNewsletter } from '@/lib/form-validation';
import { isDuplicateNewsletterEmailError } from '@/lib/newsletter-errors';

export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const url = new URL(req.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '50', 10) || 50;
  const limit = Math.min(200, Math.max(1, requestedLimit));
  const offset = (page - 1) * limit;

  const total = (db.prepare('SELECT COUNT(*) as cnt FROM newsletter_subscribers').get() as any).cnt;
  const subscribers = db.prepare('SELECT * FROM newsletter_subscribers ORDER BY subscribed_at DESC LIMIT ? OFFSET ?').all(limit, offset);

  return NextResponse.json({ subscribers, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const rl = rateLimit(`newsletter:${getClientIP(req)}`, 5, 60000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429, headers: { 'Retry-After': '60' } });

  // A malformed body is the client's problem (400), never a 500.
  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'We could not read that request. Please try again.' }, { status: 400 });
  }

  // Trim, lower-case and validate BEFORE the database is touched — the same
  // address in any casing is the same subscriber (2026-11-19 audit defect).
  const validated = validateNewsletter(parsed.body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: validated.status });
  }
  const { email, firstName, source } = validated.value;

  const db = getDb();
  const existing = db.prepare('SELECT id, is_active FROM newsletter_subscribers WHERE email = ?').get(email) as any;

  if (existing) {
    if (existing.is_active) {
      return NextResponse.json({ message: 'You are already subscribed!' });
    }
    db.prepare('UPDATE newsletter_subscribers SET is_active = 1, unsubscribed_at = NULL WHERE id = ?').run(existing.id);
    return NextResponse.json({ message: 'Welcome back! You have been resubscribed.' });
  }

  try {
    db.prepare('INSERT INTO newsletter_subscribers (id, email, first_name, source) VALUES (?, ?, ?, ?)')
      .run(uuid(), email, firstName, source);
  } catch (error) {
    // A concurrent double-submit can lose the race against UNIQUE(email).
    // Only that known conflict is success-equivalent; storage failures must
    // remain visible as a retryable error rather than a false subscription.
    if (isDuplicateNewsletterEmailError(error)) {
      return NextResponse.json({ message: 'You are already subscribed!' });
    }
    const metadata = error && typeof error === 'object' ? error as Record<string, unknown> : {};
    const code = typeof metadata.code === 'string' ? metadata.code : '';
    console.error('Newsletter subscribe failed:', code || (error instanceof Error ? error.name : 'unknown'));
    return NextResponse.json(
      { error: 'We could not save your subscription. Please try again.' },
      { status: 503 },
    );
  }

  return NextResponse.json({ message: 'Thank you for subscribing!' }, { status: 201 });
}
