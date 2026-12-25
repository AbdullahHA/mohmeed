-- يلا نسافر: the bell on someone's profile. A person picks what to be told
-- about: a new post, a published trip, a new city in the passport. All three
-- are things any signed-in person can already see on that profile.
--
-- Safe to run more than once. Older versions of the app are not affected.

-- 1) Who asked to hear about whom.
create table if not exists public.person_alerts (
  subscriber_id uuid not null references public.profiles (id) on delete cascade,
  person_id uuid not null references public.profiles (id) on delete cascade,
  posts boolean not null default true,
  trips boolean not null default true,
  -- Off unless asked for: it says where someone has been.
  visits boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (subscriber_id, person_id),
  check (subscriber_id <> person_id)
);
create index if not exists person_alerts_person_idx on public.person_alerts (person_id);

-- Private to the one who asked. Nobody can look up who follows them this way.
alter table public.person_alerts enable row level security;
drop policy if exists "people manage their own alerts" on public.person_alerts;
create policy "people manage their own alerts" on public.person_alerts for all
  to authenticated using (subscriber_id = auth.uid()) with check (subscriber_id = auth.uid());
revoke all on public.person_alerts from anon;
grant select, insert, update, delete on public.person_alerts to authenticated;

-- 2) The notifications.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower',
    'guide_application', 'guide_message', 'direct_message', 'community_reply',
    'person_post', 'person_trip', 'person_visit'
  ));

-- Tells everyone who asked, unless either side blocked the other. At most 3 in
-- 24 hours about the same person.
create or replace function public.send_person_alerts(_person uuid, _type text, _title text, _body text, _data jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, body, data)
  select a.subscriber_id, _type, _title, nullif(left(btrim(_body), 120), ''), _data || jsonb_build_object('personId', _person)
  from public.person_alerts a
  where a.person_id = _person
    and case _type when 'person_post' then a.posts when 'person_trip' then a.trips when 'person_visit' then a.visits else false end
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = a.subscriber_id and b.blocked_id = _person) or (b.blocker_id = _person and b.blocked_id = a.subscriber_id)
    )
    and (
      select count(*) from public.notifications n
      where n.user_id = a.subscriber_id
        and n.created_at > now() - interval '24 hours'
        and n.type in ('person_post', 'person_trip', 'person_visit')
        and n.data ->> 'personId' = _person::text
    ) < 3
    -- Hiding a trip and publishing it again, or removing a city and adding it
    -- back, is not news.
    and (
      _type = 'person_post'
      or not exists (
        select 1 from public.notifications n
        where n.user_id = a.subscriber_id and n.type = _type and n.data @> (_data || jsonb_build_object('personId', _person))
      )
    );
exception when others then
  -- An alert must never undo the post, trip or stamp it is about.
  raise warning 'person alert failed: %', sqlerrm;
end;
$$;
revoke all on function public.send_person_alerts(uuid, text, text, text, jsonb) from public, anon, authenticated;

create or replace function public.alert_new_post()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.send_person_alerts(
    new.user_id, 'person_post',
    'مدونة جديدة من ' || coalesce((select p.name from public.profiles p where p.id = new.user_id), 'مسافر'),
    new.caption, jsonb_build_object('postId', new.id)
  );
  return null;
end;
$$;
revoke all on function public.alert_new_post() from public, anon, authenticated;
drop trigger if exists trg_alert_new_post on public.travel_posts;
create trigger trg_alert_new_post
  after insert on public.travel_posts
  for each row execute function public.alert_new_post();

create or replace function public.alert_published_trip()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.is_published then return null; end if;
  perform public.send_person_alerts(
    new.owner_id, 'person_trip',
    'رحلة جديدة من ' || coalesce((select p.name from public.profiles p where p.id = new.owner_id), 'مسافر'),
    new.title, jsonb_build_object('tripId', new.id)
  );
  return null;
end;
$$;
revoke all on function public.alert_published_trip() from public, anon, authenticated;
drop trigger if exists trg_alert_published_trip on public.trips;
create trigger trg_alert_published_trip
  after insert or update of is_published on public.trips
  for each row when (new.is_published)
  execute function public.alert_published_trip();

-- Both kinds of stamp: a city from the list, and one typed by hand.
create or replace function public.alert_new_stamp()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  place text;
begin
  if tg_table_name = 'visited_stamps' then
    select d.name into place from public.destinations d where d.id = new.destination_id;
  else
    place := new.name;
  end if;
  if place is null then return null; end if;
  perform public.send_person_alerts(
    new.profile_id, 'person_visit',
    'ختم جديد في جواز ' || coalesce((select p.name from public.profiles p where p.id = new.profile_id), 'مسافر'),
    place, jsonb_build_object('place', place)
  );
  return null;
end;
$$;
revoke all on function public.alert_new_stamp() from public, anon, authenticated;
drop trigger if exists trg_alert_new_stamp on public.visited_stamps;
create trigger trg_alert_new_stamp
  after insert on public.visited_stamps
  for each row execute function public.alert_new_stamp();
drop trigger if exists trg_alert_new_manual_stamp on public.manual_visited_places;
create trigger trg_alert_new_manual_stamp
  after insert on public.manual_visited_places
  for each row execute function public.alert_new_stamp();

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
