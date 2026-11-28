-- Atomic cross-worker lease for isolated off-site backup verification.
create table if not exists public.backup_verification_leases (
  singleton integer primary key check (singleton = 1),
  lease_token text not null,
  lease_until bigint not null
);

alter table public.backup_verification_leases enable row level security;
revoke all on table public.backup_verification_leases from anon, authenticated;
grant all on table public.backup_verification_leases to service_role;
