-- Shared, atomic rate-limit buckets for every Node.js worker.
-- Bucket identifiers are HMAC digests; raw IPs and route keys are never stored.
create table if not exists public.api_rate_limits (
  bucket_hash text primary key,
  request_count integer not null default 0,
  reset_at bigint not null
);

create index if not exists idx_api_rate_limits_reset_at
  on public.api_rate_limits (reset_at);

-- These counters are server-only operational data, not a client-facing API.
alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from anon, authenticated;
grant all on table public.api_rate_limits to service_role;
