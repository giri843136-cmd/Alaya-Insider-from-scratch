-- Revoke direct table/sequence/function access from Supabase's public API roles.
-- The application in this repository connects through its server-side DATABASE_URL;
-- no browser Supabase client or anon/authenticated PostgREST usage is configured.
-- Keep schema USAGE intact, but do not expose catalogue or operational objects.
-- Reversible: the previous grants can be re-applied if an explicitly approved
-- client-side integration is later introduced and protected by reviewed RLS.

begin;

revoke all privileges on all tables in schema public from public, anon, authenticated;
revoke all privileges on all sequences in schema public from public, anon, authenticated;
revoke all privileges on all functions in schema public from public, anon, authenticated;

-- Prevent ordinary future objects created by the migration role from inheriting
-- broad API-role grants. New objects must receive explicit least-privilege grants.
alter default privileges in schema public
  revoke all privileges on tables from public, anon, authenticated;
alter default privileges in schema public
  revoke all privileges on sequences from public, anon, authenticated;
alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated;

commit;
