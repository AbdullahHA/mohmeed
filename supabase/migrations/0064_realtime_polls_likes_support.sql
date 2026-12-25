-- Four tables whose screens already subscribe via supabase.channel(...).on(
-- 'postgres_changes', ...) were never added to the supabase_realtime
-- publication — found while adding a live subscription to the support
-- ticket thread today. Without this, postgres_changes delivers zero events
-- for these tables; every "live" update claim about them (poll vote bars,
-- check-in like counts updating on other members' screens without a
-- manual refresh) has silently never been true since they shipped.
-- Safe to re-run: idempotent, same pattern as 0053_trip_schedule_realtime.sql.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_poll_votes'
  ) then
    alter publication supabase_realtime add table public.trip_poll_votes;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'check_in_likes'
  ) then
    alter publication supabase_realtime add table public.check_in_likes;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_messages'
  ) then
    alter publication supabase_realtime add table public.support_messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_tickets'
  ) then
    alter publication supabase_realtime add table public.support_tickets;
  end if;
end $$;
