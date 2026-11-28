import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser, hashPassword } from '@/lib/auth';
import { v4 as uuid } from 'uuid';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const users = getDb().prepare(`
    SELECT u.id, u.email, u.username, u.first_name, u.last_name, u.is_active,
           u.last_login, u.created_at, r.name as role_name
    FROM users u JOIN roles r ON u.role_id = r.id
    ORDER BY u.created_at DESC
  `).all();

  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const authUser = await getAuthUser();
  if (!authUser || !authUser.permissions.all) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // P3 (owner ruling 2026-09-22): wrong-shape input is a CLIENT error.
  // Pre-fix, a body missing email/username bound `undefined` into the
  // duplicate lookup and could 500 through prepared-statement binds.
  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json({ error: 'Request body must be a JSON object of user fields' }, { status: 400 });
  }
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const username = typeof data.username === 'string' ? data.username.trim() : '';
  const password = typeof data.password === 'string' ? data.password : '';
  const firstName = typeof data.first_name === 'string' ? data.first_name.trim() : '';
  const lastName = typeof data.last_name === 'string' ? data.last_name.trim() : '';
  const missing: string[] = [];
  if (!email) missing.push('email');
  if (!username) missing.push('username');
  if (!password) missing.push('password');
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `User ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} required`, field_errors: Object.fromEntries(missing.map(m => [m, `${m} is required`])) },
      { status: 400 },
    );
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address (maximum 254 characters).' }, { status: 400 });
  }
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
    return NextResponse.json({ error: 'Username must be 3–32 characters using letters, numbers, dots, underscores or hyphens.' }, { status: 400 });
  }
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    return NextResponse.json({ error: 'Password must be at least 12 characters and no more than 72 UTF-8 bytes.' }, { status: 400 });
  }
  if (firstName.length > 80 || lastName.length > 80) {
    return NextResponse.json({ error: 'First and last names must be 80 characters or fewer.' }, { status: 400 });
  }

  const db = getDb();

  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ? OR username = ?').get(email, username);
  if (existing) return NextResponse.json({ error: 'Email or username already exists' }, { status: 400 });

  const roleName = typeof data.role === 'string' ? data.role : 'editor';
  // "all" is the root privilege in this permission model. Keep the privilege
  // boundary explicit here so future roles or a broader permission map cannot
  // let a non-super-admin mint another super-admin account.
  if (roleName === 'super_admin' && authUser.role_name !== 'super_admin') {
    return NextResponse.json({ error: 'Only an existing super admin can create another super admin.' }, { status: 403 });
  }
  const role = db.prepare('SELECT id FROM roles WHERE name = ?').get(roleName) as any;
  if (!role) return NextResponse.json({ error: 'Invalid role' }, { status: 400 });

  db.prepare('INSERT INTO users (id, email, username, password_hash, first_name, last_name, role_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuid(), email, username, hashPassword(password), firstName, lastName, role.id);

  return NextResponse.json({ success: true }, { status: 201 });
}
