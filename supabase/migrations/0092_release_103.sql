-- يلا نسافر: the database side of app 1.0.3
-- Works with 1.0.1 and 1.0.2 too. Safe to run more than once.

-- ── 1) Blocking also hides what you posted and where you have been ─────────
drop policy if exists "anyone can read travel posts" on public.travel_posts;
create policy "anyone can read travel posts" on public.travel_posts for select
  to authenticated using (hidden = false and not public.blocked_with_me(user_id));

drop policy if exists "visited stamps are readable by any signed-in user" on public.visited_stamps;
create policy "visited stamps are readable by any signed-in user" on public.visited_stamps for select
  to authenticated using (not public.blocked_with_me(profile_id));

drop policy if exists "manual visited places are readable by any signed-in user" on public.manual_visited_places;
create policy "manual visited places are readable by any signed-in user" on public.manual_visited_places for select
  to authenticated using (not public.blocked_with_me(profile_id));

-- Same as before, plus the last line.
create or replace function public.get_published_trip(_trip_id uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'title', t.title,
    'destination', t.destination,
    'cover_image_url', t.cover_image_url,
    'owner_id', t.owner_id,
    'owner_name', p.name,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'day', i.day, 'time', i.time, 'title', i.title,
        'note', i.note, 'slot', i.slot, 'place_id', i.place_id, 'kind', i.kind
      ) order by i.item_date nulls last, i.day, i.time)
      from public.itinerary_items i where i.trip_id = t.id
    ), '[]'::jsonb),
    'budget_shares', coalesce((
      select jsonb_agg(jsonb_build_object(
        'category', s.category, 'percent', round(s.amount / s.total * 100)::int
      ) order by s.amount desc)
      from (
        select b.category, sum(b.amount) as amount, sum(sum(b.amount)) over () as total
        from public.budget_items b where b.trip_id = t.id
        group by b.category
      ) s
      where s.total > 0
    ), '[]'::jsonb)
  )
  from public.trips t
  join public.profiles p on p.id = t.owner_id
  where t.id = _trip_id and t.is_published
    and not public.blocked_with_me(t.owner_id);
$$;

-- ── 2) No name given: «مسافر», never the start of the email ────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name, username)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      'مسافر'
    ),
    coalesce(new.raw_user_meta_data ->> 'username', 'user_' || substr(new.id::text, 1, 8))
  );
  return new;
end;
$$;

-- People already named after their email. Anyone who typed that name when
-- signing up keeps it.
update public.profiles p
set name = 'مسافر'
from auth.users u
where u.id = p.id
  and p.name = left(split_part(u.email, '@', 1), 40)
  and coalesce(btrim(u.raw_user_meta_data ->> 'name'), btrim(u.raw_user_meta_data ->> 'full_name'), '') = '';

-- ── 3) A daily limit on reports and posts ─────────────────────────────────
create or replace function public.limit_reports_and_posts()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'travel_posts' then
    if length(new.caption) > 2000 then
      raise exception 'الوصف طويل';
    end if;
    -- Only a photo this person uploaded.
    if position('/storage/v1/object/public/travel-posts/' || auth.uid()::text || '/' in new.image_url) = 0 then
      raise exception 'الصورة لازم تكون مرفوعة من التطبيق';
    end if;
    perform public.limit_action('travel-post', 30, interval '1 day');
  else
    if length(new.reason) > 500 then
      raise exception 'البلاغ طويل';
    end if;
    perform public.limit_action('report', 20, interval '1 day');
  end if;
  return new;
end;
$$;
revoke all on function public.limit_reports_and_posts() from public, anon, authenticated;

drop trigger if exists trg_limit_reports on public.user_reports;
create trigger trg_limit_reports before insert on public.user_reports
  for each row execute function public.limit_reports_and_posts();
drop trigger if exists trg_limit_reports on public.community_reports;
create trigger trg_limit_reports before insert on public.community_reports
  for each row execute function public.limit_reports_and_posts();
drop trigger if exists trg_limit_posts on public.travel_posts;
create trigger trg_limit_posts before insert on public.travel_posts
  for each row execute function public.limit_reports_and_posts();

-- ── 4) A trip's shared file: deleted by whoever added it, or an organizer ──
drop policy if exists "owner deletes own trip documents" on storage.objects;
create policy "owner deletes own trip documents" on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'trip-documents'
    and (
      ((storage.foldername(name))[2] = 'private' and (storage.foldername(name))[3] = auth.uid()::text)
      or (
        (storage.foldername(name))[2] = 'shared'
        and public.is_trip_member(((storage.foldername(name))[1])::uuid)
        and not public.is_others_private_trip_photo(name)
        and (owner_id = auth.uid()::text or public.is_trip_organizer(((storage.foldername(name))[1])::uuid))
      )
    )
  );

drop policy if exists "organizers delete shared documents" on public.trip_documents;
create policy "organizers delete shared documents" on public.trip_documents for delete
  to authenticated using (visibility = 'shared' and public.is_trip_organizer(trip_id));

-- ── 5) Usage still counts after an account is deleted ─────────────────────
-- The row stays without the person, so the app-wide daily limit holds.
alter table public.api_call_log alter column profile_id drop not null;
alter table public.api_call_log drop constraint if exists api_call_log_profile_id_fkey;
alter table public.api_call_log add constraint api_call_log_profile_id_fkey
  foreign key (profile_id) references public.profiles (id) on delete set null;

-- ── 6) Tell everyone when the trip gets dates, or they change ─────────────
-- Sent as 'trip_added', a type every version of the app can show and open.
create or replace function public.notify_trip_dates()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  months constant text[] := array['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  is_day constant text := '^\d{4}-\d{2}-\d{2}$';
  first_day date;
  last_day date;
  days_text text;
begin
  if new.start_date !~ is_day or new.end_date !~ is_day then return null; end if;
  first_day := new.start_date::date;
  last_day := new.end_date::date;
  days_text := extract(day from first_day)::int || ' ' || months[extract(month from first_day)::int];
  if last_day <> first_day then
    days_text := 'من ' || days_text || ' إلى ' || extract(day from last_day)::int || ' ' || months[extract(month from last_day)::int];
  end if;

  -- Only the latest dates matter.
  delete from public.notifications n
  where n.type = 'trip_added' and not n.read
    and n.data ->> 'tripId' = new.id::text and n.data ->> 'kind' = 'dates';

  insert into public.notifications (user_id, type, title, body, data)
  select
    x.id,
    'trip_added',
    case when old.start_date ~ is_day then 'تغيّر موعد الرحلة' else 'تحدد موعد الرحلة' end,
    '«' || new.title || '» ' || days_text,
    jsonb_build_object('tripId', new.id, 'kind', 'dates', 'at', extract(epoch from clock_timestamp())::bigint)
  from (
    select m.profile_id as id from public.trip_members m where m.trip_id = new.id
    union
    select new.owner_id
  ) x
  where x.id is distinct from auth.uid();
  return null;
exception when others then
  raise warning 'trip dates alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.notify_trip_dates() from public, anon, authenticated;
drop trigger if exists trg_notify_trip_dates on public.trips;
create trigger trg_notify_trip_dates after update of start_date, end_date on public.trips
  for each row when (old.start_date is distinct from new.start_date or old.end_date is distinct from new.end_date)
  execute function public.notify_trip_dates();

-- ── 7) «رحلة ثانية مع نفس الشلة» ──────────────────────────────────────────
-- An organizer brings the people of one trip to a new one. Anyone else brings
-- only their friends. Returns how many joined.
create or replace function public.add_same_group(_from uuid, _to uuid)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  added integer;
begin
  if auth.uid() is null or not public.is_trip_member(_from)
    or not exists (select 1 from public.trips t where t.id = _to and t.owner_id = auth.uid())
    or public.is_suspended()
  then
    raise exception 'ما تقدر تضيف الشلة لهذي الرحلة';
  end if;
  perform public.limit_action('same-group', 10, interval '1 day');
  insert into public.trip_members (trip_id, profile_id)
  select _to, x.id
  from (
    select m.profile_id as id from public.trip_members m where m.trip_id = _from
    union
    select t.owner_id from public.trips t where t.id = _from
  ) x
  where x.id <> auth.uid()
    and not public.blocked_with_me(x.id)
    and (
      public.is_trip_organizer(_from)
      or exists (
        select 1 from public.friendships f
        where (f.user_id = auth.uid() and f.friend_id = x.id)
           or (f.user_id = x.id and f.friend_id = auth.uid())
      )
    )
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;
revoke all on function public.add_same_group(uuid, uuid) from public, anon;
grant execute on function public.add_same_group(uuid, uuid) to authenticated;

-- ── 8) Three growth numbers for the dashboard: counts only, no names ──────
create or replace function public.admin_growth_stats()
returns table (
  trips_invited bigint, trips_invited_joined bigint,
  trips_total bigint, trips_with_group bigint,
  people_past_week bigint, people_returned bigint
)
language sql
stable
security definer set search_path = public
as $$
  with invited as (
    select distinct e.props ->> 'tripId' as trip from public.analytics_events e where e.name = 'trip_shared'
  ),
  joined as (
    select distinct e.props ->> 'tripId' as trip from public.analytics_events e where e.name = 'trip_joined'
  ),
  old_enough as (
    select p.id, p.created_at from public.profiles p where p.created_at <= now() - interval '7 days'
  )
  select
    (select count(*) from invited where trip is not null),
    (select count(*) from invited i join joined j on j.trip = i.trip),
    (select count(*) from public.trips),
    (select count(*) from public.trips t where exists (
      select 1 from public.trip_members m where m.trip_id = t.id and m.profile_id <> t.owner_id
    )),
    (select count(*) from old_enough),
    (select count(*) from old_enough p where exists (
      select 1 from public.analytics_events e
      where e.profile_id = p.id and e.created_at >= p.created_at + interval '7 days'
    ))
  where public.is_admin();
$$;
revoke all on function public.admin_growth_stats() from public, anon;
grant execute on function public.admin_growth_stats() to authenticated;

-- ── 9) The seasons' dates and words, from the dashboard ───────────────────
-- Empty means the app's own. start_on replaces only the nearest occurrence of
-- the occasion, so next year goes back to the calendar by itself.
alter table public.home_cards add column if not exists start_on date;
alter table public.home_cards add column if not exists texts jsonb not null default '{}'::jsonb;
alter table public.home_cards drop constraint if exists home_cards_texts_check;
alter table public.home_cards add constraint home_cards_texts_check
  check (jsonb_typeof(texts) = 'object' and length(texts::text) <= 3000);

notify pgrst, 'reload schema';

select 'تم' as "النتيجة",
  (select count(*) from public.profiles where name = 'مسافر') as "أسماء صارت مسافر";
