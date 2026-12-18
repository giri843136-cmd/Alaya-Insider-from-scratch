-- The application uses a trusted server-side DATABASE_URL and does not use a
-- browser Supabase/PostgREST client. Remove schema visibility from untrusted
-- API roles as a defense-in-depth barrier, including objects whose default
-- grants may be managed by Supabase's internal role.
-- service_role, postgres, and pg_database_owner retain their existing grants.

revoke usage on schema public from public, anon, authenticated;
