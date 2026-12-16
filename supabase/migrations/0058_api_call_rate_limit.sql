-- guide-chat (Anthropic) and places-search (Google Places) proxy paid,
-- metered third-party APIs, and neither has any per-user usage cap —
-- checked both function bodies directly. A single buggy client (a retry
-- loop, a stuck screen re-firing requests) or one compromised account could
-- run up the project's API bill with no limit, since JWT verification only
-- confirms WHO is calling, not how often. This table backs a simple
-- sliding-24h-window counter the functions check themselves (service role,
-- bypasses RLS — no policy needed for the app's own authenticated role,
-- this is never queried from the client).
create table public.api_call_log (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null,
  created_at timestamptz not null default now()
);

create index api_call_log_profile_endpoint_idx on public.api_call_log (profile_id, endpoint, created_at desc);

alter table public.api_call_log enable row level security;
-- No grants/policies to authenticated: only the edge functions (service
-- role) ever read or write this table.
