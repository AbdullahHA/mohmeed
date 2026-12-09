-- The profile-share deep link (yallansafer://user/<username>, added
-- 2026-11-30) resolves a username to a user id on cold start, including
-- while the tapper is logged out — the exact scenario `anon` runs as.
-- Migrations 0056/0057 revoked table-wide `select` on `profiles` from
-- both `authenticated` and `anon` and only re-granted the column list
-- back to `authenticated`, so this lookup would silently return nothing
-- for a logged-out tap. Same shape as `username_available()` (0003):
-- a narrow security-definer RPC instead of widening the table grant.
create function public.resolve_username_to_id(check_username text)
returns uuid
language sql
security definer set search_path = public
stable
as $$
  select id from public.profiles where username = check_username;
$$;

grant execute on function public.resolve_username_to_id(text) to anon, authenticated;
