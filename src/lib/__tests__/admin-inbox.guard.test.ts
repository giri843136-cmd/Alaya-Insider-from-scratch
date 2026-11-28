/**
 * ADMIN INBOX BADGE — a visitor's message must announce itself.
 *
 * /api/contact writes to `contact_submissions`; /admin/messages counts what is
 * unread. Neither told the operator anything while they were working elsewhere,
 * so a message could sit unread indefinitely while the visitor had been told it
 * was received. The nav now carries a server-counted badge.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const AUTH = 'test-secret-value-0123456789abcdef';
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-inbox-')), 'alaya.db');
  process.env.DATABASE_PATH = file;
  process.env.AUTH_SECRET = AUTH;
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@/lib/db-path').resetDbLocationCache?.();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const db = require('@/lib/db').default();
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@/lib/schema').initializeDatabase();
  return { file, db };
}

describe('countUnreadMessages', () => {
  const cleanups: string[] = [];
  afterAll(() => {
    delete process.env.DATABASE_PATH;
    for (const file of cleanups) fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });

  it('counts only unread rows', () => {
    const { file, db } = setup();
    cleanups.push(file);
    const insert = db.prepare(
      'INSERT INTO contact_submissions (id, name, email, message, is_read) VALUES (?,?,?,?,?)',
    );
    insert.run('m1', 'A', 'a@example.com', 'hello', 0);
    insert.run('m2', 'B', 'b@example.com', 'hello', 0);
    insert.run('m3', 'C', 'c@example.com', 'hello', 1);

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { countUnreadMessages } = require('@/lib/admin-inbox');
    expect(countUnreadMessages()).toBe(2);
  }, 30_000);

  it('reads zero on an empty inbox', () => {
    const { file } = setup();
    cleanups.push(file);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { countUnreadMessages } = require('@/lib/admin-inbox');
    expect(countUnreadMessages()).toBe(0);
  }, 30_000);

  it('never throws — the panel must open even when the count cannot be read', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { countUnreadMessages } = require('@/lib/admin-inbox');
    process.env.DATABASE_PATH = '/nonexistent/directory/that/cannot/be/opened.db';
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    require('@/lib/db-path').resetDbLocationCache?.();
    expect(() => countUnreadMessages()).not.toThrow();
    expect(countUnreadMessages()).toBe(0);
  }, 30_000);

  it('the layout passes the count and the nav renders it', () => {
    const layout = fs.readFileSync(path.join(process.cwd(), 'src/app/admin/layout.tsx'), 'utf8');
    expect(layout).toContain('countUnreadMessages()');
    expect(layout).toContain('<AdminShell unreadMessages={unreadMessages}');

    const shell = fs.readFileSync(path.join(process.cwd(), 'src/components/admin/AdminShell.tsx'), 'utf8');
    expect(shell).toContain("item.href === '/admin/messages' && unreadMessages > 0");
    // Announced, and capped so a spam wave cannot stretch the sidebar.
    expect(shell).toContain('aria-label={`${unreadMessages} unread message');
    expect(shell).toContain("'99+'");
  });
});
