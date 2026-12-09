-- SEVERE, LIVE SINCE 0057 (2026-11-28, already applied to the real
-- database): migration 0057's own header comment lists "events" among the
-- tables it swept for the column-grant/security-definer hazard, and it did
-- fix "admins read event interests" (event_interests table) and "admins
-- read all events" (analytics_events table) — but the actual
-- public.events table's own "admins manage events" policy (0037_events.sql)
-- was never touched. It still inlines a raw
-- `exists (select 1 from profiles p where p.id = auth.uid() and p.is_admin)`
-- check. Since 0057 revoked table-wide select on profiles.is_admin from
-- every role, evaluating this policy's condition now throws a permission
-- error for ANY query against public.events, for every role — INCLUDING
-- the public "published events are publicly readable" SELECT policy,
-- because PostgreSQL has to evaluate every permissive policy's qual to OR
-- them together, and a permission-denied error while evaluating one of
-- them aborts the whole statement regardless of what the others would
-- have said. In effect the entire Events feature (mobile app's
-- EventsScreen and admin-web's event management) has likely been
-- completely unqueryable since 0057 shipped. Same fix as the other 12
-- policies 0057 already covered: route through the existing is_admin()
-- security-definer helper instead of the raw inline check.
alter policy "admins manage events" on public.events
  using (public.is_admin())
  with check (public.is_admin());
