import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const migrationPaths = [
  path.join(process.cwd(), 'supabase/migrations/20261217135614_restrict_public_api_roles_20261217.sql'),
  path.join(process.cwd(), 'supabase/migrations/20261217135615_disable_public_api_schema_access.sql'),
];

// Rehearse the exact grant hardening against PostgreSQL (PGlite), including
// existing and subsequently-created objects. No live Supabase project is used.
describe('Supabase public API role hardening migration', () => {
  it('removes existing and default anon/authenticated access without affecting server DB role', async () => {
    const db = new PGlite();
    try {
      const setup = [
        'create role anon',
        'create role authenticated',
        'create table public.products (id text primary key, title text)',
        'create sequence public.product_seq',
        'create function public.demo_rpc() returns integer language sql as $$ select 1 $$',
        'grant all privileges on all tables in schema public to public, anon, authenticated',
        'grant all privileges on all sequences in schema public to public, anon, authenticated',
        'grant execute on all functions in schema public to public, anon, authenticated',
        'alter default privileges in schema public grant all privileges on tables to public, anon, authenticated',
        'alter default privileges in schema public grant all privileges on sequences to public, anon, authenticated',
        'alter default privileges in schema public grant execute on functions to public, anon, authenticated',
      ];
      for (const statement of setup) await db.exec(`${statement};`);

      for (const migrationPath of migrationPaths) {
        const migration = fs.readFileSync(migrationPath, 'utf8');
        for (const statement of migration.split(';').map((part) => part.trim()).filter(Boolean)) {
          await db.exec(`${statement};`);
        }
      }

      const schemaAccess = await db.query<{ role_name: string; can_use: boolean }>(`
        select r.rolname as role_name,
          has_schema_privilege(r.rolname, 'public', 'usage') as can_use
        from pg_roles r where r.rolname in ('anon', 'authenticated') order by r.rolname
      `);
      expect(schemaAccess.rows).toEqual([
        { role_name: 'anon', can_use: false },
        { role_name: 'authenticated', can_use: false },
      ]);

      const existing = await db.query<{ role_name: string; can_select: boolean; can_insert: boolean; can_update: boolean; can_delete: boolean }>(`
        select r.rolname as role_name,
          has_table_privilege(r.rolname, 'public.products', 'select') as can_select,
          has_table_privilege(r.rolname, 'public.products', 'insert') as can_insert,
          has_table_privilege(r.rolname, 'public.products', 'update') as can_update,
          has_table_privilege(r.rolname, 'public.products', 'delete') as can_delete
        from pg_roles r where r.rolname in ('anon', 'authenticated') order by r.rolname
      `);
      expect(existing.rows).toEqual([
        { role_name: 'anon', can_select: false, can_insert: false, can_update: false, can_delete: false },
        { role_name: 'authenticated', can_select: false, can_insert: false, can_update: false, can_delete: false },
      ]);

      await db.exec('create table public.future_table (id text);');
      const future = await db.query<{ role_name: string; can_select: boolean }>(`
        select r.rolname as role_name,
          has_table_privilege(r.rolname, 'public.future_table', 'select') as can_select
        from pg_roles r where r.rolname in ('anon', 'authenticated') order by r.rolname
      `);
      expect(future.rows).toEqual([
        { role_name: 'anon', can_select: false },
        { role_name: 'authenticated', can_select: false },
      ]);

      const serverAccess = await db.query<{ can_select: boolean; can_insert: boolean; can_use_schema: boolean }>(`
        select has_table_privilege(current_user, 'public.products', 'select') as can_select,
          has_table_privilege(current_user, 'public.products', 'insert') as can_insert,
          has_schema_privilege(current_user, 'public', 'usage') as can_use_schema
      `);
      expect(serverAccess.rows[0]).toEqual({ can_select: true, can_insert: true, can_use_schema: true });

      const functions = await db.query<{ role_name: string; can_execute: boolean }>(`
        select r.rolname as role_name,
          has_function_privilege(r.rolname, 'public.demo_rpc()', 'execute') as can_execute
        from pg_roles r where r.rolname in ('anon', 'authenticated') order by r.rolname
      `);
      expect(functions.rows).toEqual([
        { role_name: 'anon', can_execute: false },
        { role_name: 'authenticated', can_execute: false },
      ]);
    } finally {
      await db.close();
    }
  });

  it('keeps the change explicitly limited to API role grants, not row or schema mutation', () => {
    const sql = migrationPaths.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    expect(sql).toContain('revoke all privileges on all tables in schema public from public, anon, authenticated');
    expect(sql).toContain('alter default privileges in schema public');
    expect(sql).toContain('revoke usage on schema public from public, anon, authenticated');
    expect(sql).not.toMatch(/\b(drop|truncate|delete\s+from|update\s+public\.|insert\s+into\s+public\.)\b/i);
    expect(sql).not.toMatch(/enable\s+row\s+level\s+security/i);
  });
});
