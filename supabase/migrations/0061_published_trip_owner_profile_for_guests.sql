-- PublishedTripScreen's own design intent (0023_published_trips.sql:
-- "anyone (including guests) can view it") and the new DiscoverTripsScreen
-- both show a published trip's owner name to anyone, including an
-- unauthenticated guest (`anon`). But `profiles` has never had a row-level
-- SELECT policy for `anon` at all (0001_init.sql's only SELECT policy is
-- `to authenticated`), and 0057's column grant was likewise `to
-- authenticated` only — so that owner-name lookup has been silently
-- failing for guests since 0057 shipped, with the client-side code's own
-- `?? 'مسافر'` fallback masking it as "no name on file" instead of "guest
-- isn't even allowed to read this row." Narrow, least-privilege fix: a
-- guest may read a profile's already-public display columns ONLY when
-- that profile owns at least one published trip — not profiles in
-- general, so this doesn't open up anonymous profile enumeration.
create policy "published trip owners are publicly readable" on public.profiles
  for select
  to anon
  using (exists (select 1 from public.trips t where t.owner_id = profiles.id and t.is_published = true));

grant select (
  id, name, username, emoji, color, created_at, interests,
  avatar_url, bio, cover_url
) on public.profiles to anon;
