-- 1) Every staff role reads what its own dashboard pages show (admin-web/src/lib/roles.ts).
drop policy if exists "admins read all events" on public.analytics_events;
create policy "admins read all events" on public.analytics_events for select
  to authenticated using ((select public.admin_has_role(array['owner', 'analyst'])));

drop policy if exists "admins read event interests" on public.event_interests;
create policy "admins read event interests" on public.event_interests for select
  to authenticated using ((select public.admin_has_role(array['owner', 'analyst'])));

drop policy if exists "admins read all recommendations" on public.recommended_places;
create policy "admins read all recommendations" on public.recommended_places for select
  to authenticated using ((select public.admin_has_role(array['owner', 'analyst'])));

drop policy if exists "admins read all notification deliveries" on public.notification_deliveries;
create policy "admins read all notification deliveries" on public.notification_deliveries for select
  to authenticated using ((select public.admin_has_role(array['owner', 'analyst'])));

drop policy if exists "admins read all feedback" on public.feedback;
create policy "admins read all feedback" on public.feedback for select
  to authenticated using ((select public.admin_has_role(array['owner', 'analyst'])));

drop policy if exists "admins read all check-ins" on public.check_ins;
create policy "admins read all check-ins" on public.check_ins for select
  to authenticated using (not is_private and (select public.admin_has_role(array['owner', 'mod', 'support'])));

drop policy if exists "admins read all reports" on public.community_reports;
create policy "admins read all reports" on public.community_reports for select
  to authenticated using ((select public.admin_has_role(array['owner', 'mod', 'support'])));

drop policy if exists "admins read all community requests" on public.community_requests;
create policy "admins read all community requests" on public.community_requests for select
  to authenticated using ((select public.admin_has_role(array['owner', 'mod'])));

drop policy if exists "own suspension or staff" on public.suspended_users;
create policy "own suspension or staff" on public.suspended_users for select
  to authenticated using (profile_id = (select auth.uid()) or (select public.admin_has_role(array['owner', 'mod', 'support'])));

drop policy if exists "admins manage place status flags" on public.place_status_flags;
create policy "admins manage place status flags" on public.place_status_flags for all
  to authenticated using ((select public.admin_has_role(array['owner', 'editor', 'mod'])))
  with check ((select public.admin_has_role(array['owner', 'editor', 'mod'])));

drop policy if exists "admins manage trip packages" on public.trip_packages;
create policy "admins manage trip packages" on public.trip_packages for all
  to authenticated using ((select public.admin_has_role(array['owner', 'editor'])))
  with check ((select public.admin_has_role(array['owner', 'editor'])));

drop policy if exists "admins manage images" on storage.objects;
create policy "admins manage images" on storage.objects for all
  to authenticated using (bucket_id = 'images' and (select public.admin_has_role(array['owner', 'editor', 'mod'])))
  with check (bucket_id = 'images' and (select public.admin_has_role(array['owner', 'editor', 'mod'])));

drop policy if exists "admins manage guide photos" on storage.objects;
create policy "admins manage guide photos" on storage.objects for all
  to authenticated using (bucket_id = 'tour-guide-photos' and (select public.admin_has_role(array['owner', 'mod'])))
  with check (bucket_id = 'tour-guide-photos' and (select public.admin_has_role(array['owner', 'mod'])));

-- 2) How many visitors without an account opened the app, an invite, and the sign-up page.
-- A day and a number only: nothing here says who they are.
create table if not exists public.guest_counts (
  day date not null default (now() at time zone 'Asia/Riyadh')::date,
  kind text not null check (kind in ('opened', 'invite_opened', 'join_pressed', 'signup_opened')),
  total integer not null default 0,
  primary key (day, kind)
);
alter table public.guest_counts enable row level security;
revoke all on public.guest_counts from public, anon, authenticated;
grant select on public.guest_counts to authenticated;
drop policy if exists "guest counts for owner and analyst" on public.guest_counts;
create policy "guest counts for owner and analyst" on public.guest_counts for select
  to authenticated using ((select public.admin_has_role(array['owner', 'analyst'])));

create or replace function public.count_guest(_kind text)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.guest_counts as g (kind, total)
  select _kind, 1
  where _kind in ('opened', 'invite_opened', 'join_pressed', 'signup_opened') and auth.uid() is null
  on conflict (day, kind) do update set total = g.total + 1 where g.total < 20000;
$$;
revoke all on function public.count_guest(text) from public;
grant execute on function public.count_guest(text) to anon, authenticated;

select 'تم' as "النتيجة";
