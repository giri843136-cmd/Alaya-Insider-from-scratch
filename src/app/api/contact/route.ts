import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import { rateLimit, getClientIP } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  ensureDbReady();
  const rl = rateLimit(`contact:${getClientIP(req)}`, 5, 60000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many submissions. Please wait." }, { status: 429 });
  const { name, email, reason, message } = await req.json();

  if (!email || !message) {
    return NextResponse.json({ error: 'Email and message are required' }, { status: 400 });
  }

  getDb().prepare('INSERT INTO contact_submissions (id, name, email, reason, message) VALUES (?, ?, ?, ?, ?)')
    .run(uuid(), name || '', email, reason || '', message);

  return NextResponse.json({ message: 'Thank you for your message. We will get back to you soon.' }, { status: 201 });
}

/**
 * WAVE 0.5b: this returned EVERY contact submission (names, emails, messages)
 * to unauthenticated callers — the admin inbox is the only consumer.
 * Session-gated like every other admin read.
 */
/**
 * 2026-11-21 — the inbox is now readable in the panel (/admin/messages).
 * Marking a message read (or deleting spam) is an ADMIN write, so it is
 * session-gated exactly like the read above; the public form only ever POSTs.
 */
export async function PATCH(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();
  const { id, is_read } = await req.json();
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  const read = is_read === false ? 0 : 1;
  const info = getDb().prepare('UPDATE contact_submissions SET is_read = ? WHERE id = ?').run(read, id);
  if (info.changes === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ success: true, is_read: read });
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();
  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  const info = getDb().prepare('DELETE FROM contact_submissions WHERE id = ?').run(id);
  if (info.changes === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ success: true });
}

export async function GET() {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();
  const submissions = getDb().prepare('SELECT * FROM contact_submissions ORDER BY created_at DESC').all();
  return NextResponse.json({ submissions });
}
