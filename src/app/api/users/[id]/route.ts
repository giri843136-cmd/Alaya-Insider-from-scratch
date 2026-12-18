import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const authUser = await getAuthUser();
  if (!authUser || !authUser.permissions.all) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const db = getDb();

  // Prevent deleting yourself
  if (id === authUser.id) {
    return NextResponse.json({ error: 'Cannot delete your own account' }, { status: 400 });
  }

  // Prevent deleting the last super_admin
  const targetUser = db.prepare('SELECT role_id FROM users WHERE id = ?').get(id) as any;
  if (!targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const superAdminRole = db.prepare("SELECT id FROM roles WHERE name = 'super_admin'").get() as any;
  if (superAdminRole && targetUser.role_id === superAdminRole.id) {
    if (authUser.role_name !== 'super_admin') {
      return NextResponse.json({ error: 'Only a super admin can delete a super admin account' }, { status: 403 });
    }
    const count = db.prepare('SELECT COUNT(*) as cnt FROM users WHERE role_id = ?').get(superAdminRole.id) as any;
    if (count.cnt <= 1) {
      return NextResponse.json({ error: 'Cannot delete the last super admin' }, { status: 400 });
    }
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return NextResponse.json({ success: true });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const authUser = await getAuthUser();
  if (!authUser || !authUser.permissions.all) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  let body: { role?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const roleName = typeof body?.role === 'string' ? body.role.trim() : '';
  if (!roleName) {
    return NextResponse.json({ error: 'role is required' }, { status: 400 });
  }

  const db = getDb();
  const targetUser = db.prepare('SELECT id, role_id FROM users WHERE id = ?').get(id) as { id: string; role_id: string } | undefined;
  if (!targetUser) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }
  if (id === authUser.id) {
    return NextResponse.json({ error: 'Cannot change your own role' }, { status: 400 });
  }

  const nextRole = db.prepare('SELECT id, name FROM roles WHERE name = ?').get(roleName) as { id: string; name: string } | undefined;
  if (!nextRole) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
  }

  const superAdminRole = db.prepare("SELECT id FROM roles WHERE name = 'super_admin'").get() as { id: string } | undefined;
  if (superAdminRole && targetUser.role_id === superAdminRole.id && nextRole.id !== superAdminRole.id) {
    if (authUser.role_name !== 'super_admin') {
      return NextResponse.json({ error: 'Only a super admin can change a super admin role' }, { status: 403 });
    }
    const count = db.prepare('SELECT COUNT(*) as cnt FROM users WHERE role_id = ?').get(superAdminRole.id) as { cnt: number };
    if (count.cnt <= 1) {
      return NextResponse.json({ error: 'Cannot demote the last super admin' }, { status: 400 });
    }
  }

  db.prepare('UPDATE users SET role_id = ? WHERE id = ?').run(nextRole.id, id);
  return NextResponse.json({ success: true, role: nextRole.name });
}
