-- يلا نسافر: the database side of app 1.0.4
-- Works with 1.0.1, 1.0.2 and 1.0.3 too. Safe to run more than once. Run after 0094.

-- ── 1) People without an account ──────────────────────────────────────────
-- A child or a parent someone travels with, or a friend who opened the trip in
-- the browser. A name, a kind, and what the app already asks about. Nothing
-- else: no birth date, no phone, no health text.
create table if not exists public.trip_people (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  kind text not null default 'adult' check (kind in ('adult', 'senior', 'child')),
  needs text[] not null default '{}'
    check (needs <@ array['kids_under_5', 'elderly', 'wheelchair'] and cardinality(needs) <= 3),
  -- They go with the account of whoever added them.
  added_by uuid default auth.uid() references public.profiles (id) on delete cascade,
  source text not null default 'family' check (source in ('family', 'web')),
  created_at timestamptz not null default now()
);
create index if not exists trip_people_trip_idx on public.trip_people (trip_id);
create index if not exists trip_people_added_by_idx on public.trip_people (added_by);
alter table public.trip_people enable row level security;
revoke all on public.trip_people from anon, authenticated;
grant select, insert, delete on public.trip_people to authenticated;
grant update (name, kind, needs) on public.trip_people to authenticated;

-- Members see them. Whoever may edit the trip adds, edits and removes family.
-- People from the browser come and go through the functions in part 4.
drop policy if exists "members read trip people" on public.trip_people;
create policy "members read trip people" on public.trip_people for select
  to authenticated using (public.is_trip_member(trip_id));
drop policy if exists "editors add family" on public.trip_people;
create policy "editors add family" on public.trip_people for insert
  to authenticated with check (
    source = 'family' and added_by = auth.uid()
    and public.is_trip_member(trip_id) and not public.is_trip_viewer(trip_id)
    and not (select public.is_suspended())
  );
drop policy if exists "editors change family" on public.trip_people;
create policy "editors change family" on public.trip_people for update
  to authenticated
  using (
    source = 'family' and public.is_trip_member(trip_id) and not public.is_trip_viewer(trip_id)
    and not (select public.is_suspended())
  )
  with check (source = 'family' and public.is_trip_member(trip_id) and not public.is_trip_viewer(trip_id));
drop policy if exists "editors remove family" on public.trip_people;
create policy "editors remove family" on public.trip_people for delete
  to authenticated
  using (source = 'family' and public.is_trip_member(trip_id) and not public.is_trip_viewer(trip_id));

-- Same rules for a name as an account's name, and at most 30 of each source.
create or replace function public.check_trip_people()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    new.name := btrim(regexp_replace(coalesce(new.name, ''), '[[:cntrl:]]+', ' ', 'g'));
    if length(new.name) not between 1 and 40 then
      raise exception 'الاسم لازم يكون من حرف إلى 40 حرف';
    end if;
    if public.has_contact_or_link(new.name) then
      raise exception 'الاسم ما يقبل روابط أو أرقام جوال';
    end if;
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('trip_people:' || new.trip_id, 0));
    if (select count(*) from public.trip_people p where p.trip_id = new.trip_id and p.source = new.source) >= 30 then
      raise exception 'trip_full';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_trip_people() from public, anon, authenticated;
drop trigger if exists trg_check_trip_people on public.trip_people;
create trigger trg_check_trip_people before insert or update on public.trip_people
  for each row execute function public.check_trip_people();

-- A checklist item can be for one of them.
alter table public.trip_checklist add column if not exists person_id uuid
  references public.trip_people (id) on delete set null;
create index if not exists trip_checklist_person_idx on public.trip_checklist (person_id) where person_id is not null;

create or replace function public.check_checklist_person()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.trip_people p where p.id = new.person_id and p.trip_id = new.trip_id) then
    raise exception 'person_not_in_trip' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.check_checklist_person() from public, anon, authenticated;
drop trigger if exists trg_check_checklist_person on public.trip_checklist;
create trigger trg_check_checklist_person before insert or update of person_id, trip_id on public.trip_checklist
  for each row when (new.person_id is not null) execute function public.check_checklist_person();

-- ── 2) The sums stay when a person goes ───────────────────────────────────
-- «عضو سابق»: a new random id that takes the person's place in the expenses
-- and payments of one trip. It says nothing about who it was. Apps show any
-- id they have no name for as a member.
create table if not exists public.trip_former_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade
);
create index if not exists trip_former_members_trip_idx on public.trip_former_members (trip_id);
alter table public.trip_former_members enable row level security;
revoke all on public.trip_former_members from anon, authenticated;
grant select on public.trip_former_members to authenticated;
drop policy if exists "members read former members" on public.trip_former_members;
create policy "members read former members" on public.trip_former_members for select
  to authenticated using (public.is_trip_member(trip_id));

-- Who paid can be an account, a former member of the trip, or a person without
-- an account in it. Before, only accounts, and the amounts went with them.
create or replace function public.check_money_person(_trip_id uuid, _person_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if _person_id is null then return; end if;
  perform 1 from public.profiles p where p.id = _person_id for key share;
  if found then return; end if;
  perform 1 from public.trip_former_members f where f.id = _person_id and f.trip_id = _trip_id;
  if found then return; end if;
  perform 1 from public.trip_people p where p.id = _person_id and p.trip_id = _trip_id for key share;
  if found then return; end if;
  raise exception 'person_not_in_trip' using errcode = 'foreign_key_violation';
end;
$$;
revoke all on function public.check_money_person(uuid, uuid) from public, anon, authenticated;

create or replace function public.check_money_people()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_table_name = 'budget_items' then
    perform public.check_money_person(new.trip_id, new.paid_by);
  else
    perform public.check_money_person(new.trip_id, new.from_id);
    perform public.check_money_person(new.trip_id, new.to_id);
  end if;
  return new;
end;
$$;
revoke all on function public.check_money_people() from public, anon, authenticated;
drop trigger if exists trg_check_money_people on public.budget_items;
create trigger trg_check_money_people before insert or update of paid_by, trip_id on public.budget_items
  for each row execute function public.check_money_people();
drop trigger if exists trg_check_money_people on public.trip_settlements;
create trigger trg_check_money_people before insert or update of from_id, to_id, trip_id on public.trip_settlements
  for each row execute function public.check_money_people();

alter table public.budget_items drop constraint if exists budget_items_paid_by_fkey;
alter table public.trip_settlements drop constraint if exists trip_settlements_from_id_fkey;
alter table public.trip_settlements drop constraint if exists trip_settlements_to_id_fkey;
alter table public.trip_settlements drop constraint if exists trip_settlements_created_by_fkey;

-- Same rows, same amounts, same number of people in every split. Only the id
-- changes, everywhere in the trip at once.
create or replace function public.keep_sums_without(_trip_id uuid, _person_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  former uuid;
begin
  if not exists (select 1 from public.trips t where t.id = _trip_id) then return; end if;
  if not exists (
    select 1 from public.budget_items b
    where b.trip_id = _trip_id and (b.paid_by = _person_id or _person_id = any(b.split_between))
  ) and not exists (
    select 1 from public.trip_settlements s
    where s.trip_id = _trip_id and _person_id in (s.from_id, s.to_id, s.created_by)
  ) then
    return;
  end if;
  insert into public.trip_former_members (trip_id) values (_trip_id) returning id into former;
  update public.budget_items b set
    paid_by = case when b.paid_by = _person_id then former else b.paid_by end,
    split_between = array_replace(b.split_between, _person_id, former)
  where b.trip_id = _trip_id and (b.paid_by = _person_id or _person_id = any(b.split_between));
  update public.trip_settlements s set
    from_id = case when s.from_id = _person_id then former else s.from_id end,
    to_id = case when s.to_id = _person_id then former else s.to_id end,
    created_by = case when s.created_by = _person_id then former else s.created_by end
  where s.trip_id = _trip_id and _person_id in (s.from_id, s.to_id, s.created_by);
end;
$$;
revoke all on function public.keep_sums_without(uuid, uuid) from public, anon, authenticated;

create or replace function public.keep_sums_of_removed_person()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.keep_sums_without(old.trip_id, old.id);
  return old;
end;
$$;
revoke all on function public.keep_sums_of_removed_person() from public, anon, authenticated;
drop trigger if exists trg_keep_sums_of_removed_person on public.trip_people;
create trigger trg_keep_sums_of_removed_person before delete on public.trip_people
  for each row execute function public.keep_sums_of_removed_person();

-- ── 3) A trip can change hands ────────────────────────────────────────────
-- The new organizer gets one alert. A trip on show in «رحلات جاهزة» comes off
-- it, because the new organizer never chose to put their name on it.
create or replace function public.hand_over_trip(_trip_id uuid, _new_owner uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  trip_title text;
begin
  update public.trips set owner_id = _new_owner, is_published = false
  where id = _trip_id returning title into trip_title;
  delete from public.trip_members where trip_id = _trip_id and profile_id = _new_owner;
  insert into public.notifications (user_id, type, title, body, data)
  values (
    _new_owner, 'trip_added', 'تنظيم الرحلة صار عندك',
    '«' || trip_title || '»: المواعيد والميزانية والأعضاء بيدك الآن',
    jsonb_build_object('tripId', _trip_id, 'kind', 'organizer', 'at', extract(epoch from clock_timestamp())::bigint)
  );
end;
$$;
revoke all on function public.hand_over_trip(uuid, uuid) from public, anon, authenticated;

-- The organizer picks a member. The old organizer becomes an ordinary member
-- and can leave. The same request arriving twice changes nothing the second time.
create or replace function public.transfer_trip(_trip_id uuid, _new_owner uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  organizer uuid;
begin
  if auth.uid() is null or public.is_suspended() then
    raise exception 'not_allowed';
  end if;
  select t.owner_id into organizer from public.trips t where t.id = _trip_id for update;
  if organizer = _new_owner and organizer <> auth.uid() and public.is_trip_member(_trip_id) then
    return;
  end if;
  if organizer is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  if _new_owner is null or _new_owner = auth.uid()
    or not exists (select 1 from public.trip_members m where m.trip_id = _trip_id and m.profile_id = _new_owner)
    or exists (select 1 from public.suspended_users s where s.profile_id = _new_owner)
    or public.blocked_with_me(_new_owner)
  then
    raise exception 'not_a_member';
  end if;
  perform public.limit_action('transfer-trip', 10, interval '1 day');
  insert into public.trip_members (trip_id, profile_id, role) values (_trip_id, auth.uid(), 'member')
  on conflict (trip_id, profile_id) do update set role = 'member';
  perform public.hand_over_trip(_trip_id, _new_owner);
end;
$$;
revoke all on function public.transfer_trip(uuid, uuid) from public, anon;
grant execute on function public.transfer_trip(uuid, uuid) to authenticated;

-- Same as before, except when the person is still in the trip as its organizer.
create or replace function public.change_code_after_removal()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() <> old.profile_id then
    update public.trips set share_code = public.new_trip_code()
    where id = old.trip_id and owner_id <> old.profile_id;
  end if;
  return null;
end;
$$;

-- The family someone added leaves the trip with them.
create or replace function public.remove_family_with_member()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.trip_people p
  where p.trip_id = old.trip_id and p.added_by = old.profile_id and p.source = 'family'
    and exists (select 1 from public.trips t where t.id = old.trip_id and t.owner_id <> old.profile_id);
  return null;
end;
$$;
revoke all on function public.remove_family_with_member() from public, anon, authenticated;
drop trigger if exists trg_remove_family_with_member on public.trip_members;
create trigger trg_remove_family_with_member after delete on public.trip_members
  for each row execute function public.remove_family_with_member();

-- Deleting an account. A trip with other members passes to whoever joined
-- first, editors before viewers. Then the person's place in every trip's sums
-- becomes «عضو سابق». The rest is as before, plus alerts about the person.
create or replace function public.forget_deleted_profile()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  gone text := old.id::text;
  trip uuid;
  heir uuid;
begin
  for trip in select t.id from public.trips t where t.owner_id = old.id order by t.id for update loop
    select m.profile_id into heir
    from public.trip_members m
    join public.profiles p on p.id = m.profile_id
    left join public.suspended_users s on s.profile_id = m.profile_id
    where m.trip_id = trip and m.profile_id <> old.id
    order by (s.profile_id is not null), (m.role = 'viewer'), m.joined_at, m.profile_id
    limit 1;
    if heir is not null then
      perform public.hand_over_trip(trip, heir);
    end if;
  end loop;

  for trip in
    select b.trip_id from public.budget_items b where b.paid_by = old.id or old.id = any(b.split_between)
    union
    select s.trip_id from public.trip_settlements s where old.id in (s.from_id, s.to_id, s.created_by)
  loop
    perform public.keep_sums_without(trip, old.id);
  end loop;

  delete from public.notifications n
  where n.user_id <> old.id
    and (
      -- friend_request and direct_message, friend_request_accepted,
      -- new_follower, trip_joined, person_post and person_trip and person_visit
      gone in (n.data ->> 'senderId', n.data ->> 'friendId', n.data ->> 'followerId', n.data ->> 'profileId', n.data ->> 'personId')
      -- trip_added and trip_joined, for trips that go with the account
      or n.data ->> 'tripId' in (select t.id::text from public.trips t where t.owner_id = old.id)
      -- guide_message, from either side
      or n.data ->> 'conversationId' in (
        select c.id::text from public.tour_guide_conversations c where c.tourist_user_id = old.id
      )
      or n.data ->> 'guideId' in (select g.id::text from public.tour_guides g where g.applicant_id = old.id)
    );
  update public.analytics_events e
  set props = e.props - array['userId', 'recipientId', 'requesterId', 'friendId']
  where e.name in ('user_followed', 'friend_request_sent', 'friend_request_accepted', 'location_share_started')
    and gone in (e.props ->> 'userId', e.props ->> 'recipientId', e.props ->> 'requesterId', e.props ->> 'friendId');
  return old;
end;
$$;

-- The files deleted with an account. Same as before, except that a trip with
-- other members stays, so their files in it stay too.
create or replace function public.account_files(_user_id uuid)
returns table (bucket_id text, name text)
language sql
stable
security definer set search_path = public
as $$
  select o.bucket_id, o.name
  from storage.objects o
  where
    (
      o.bucket_id in ('avatars', 'covers', 'travel-posts', 'check-in-photos')
      and split_part(o.name, '/', 1) = _user_id::text
    )
    -- {tripId or media_key}/{userId}/{file}
    or (o.bucket_id in ('trip-chat', 'community-chat') and split_part(o.name, '/', 2) = _user_id::text)
    -- {tripId}/private/{userId}/{file} and {tripId}/shared/{file}. Only storage
    -- knows for sure who uploaded a shared file: the path in trip_documents is
    -- whatever the app sent.
    or (
      o.bucket_id = 'trip-documents'
      and (
        (split_part(o.name, '/', 2) = 'private' and split_part(o.name, '/', 3) = _user_id::text)
        or (split_part(o.name, '/', 2) = 'shared' and o.owner_id = _user_id::text)
      )
    )
    or (
      o.bucket_id in ('trip-chat', 'trip-documents')
      and split_part(o.name, '/', 1) in (
        select t.id::text from public.trips t
        where t.owner_id = _user_id
          and not exists (select 1 from public.trip_members m where m.trip_id = t.id and m.profile_id <> _user_id)
      )
    )
    or (
      o.bucket_id = 'tour-guide-photos'
      and split_part(o.name, '/', 1) in (select g.id::text from public.tour_guides g where g.applicant_id = _user_id)
    )
  order by o.bucket_id, o.name;
$$;
revoke all on function public.account_files(uuid) from public, anon, authenticated;

-- ── 4) The trip in the browser ────────────────────────────────────────────
-- Closed until the organizer opens it. Then whoever has the full invite code
-- sees what is listed in web_trip and nothing more. A new code closes the page
-- for everyone who had the old one.
alter table public.trips add column if not exists web_open boolean not null default false;
-- A new trip gets its code the same way as a trip whose code is changed.
alter table public.trips alter column share_code set default public.new_trip_code();

-- The secret that proves a browser is the person who joined from it. Kept as a
-- hash, and no app account can read this table.
create table if not exists public.web_guests (
  person_id uuid primary key references public.trip_people (id) on delete cascade,
  secret_hash bytea not null
);
alter table public.web_guests enable row level security;
revoke all on public.web_guests from anon, authenticated;

-- Their days. Kept apart from trip_date_votes, which is for accounts.
create table if not exists public.trip_web_votes (
  person_id uuid not null references public.trip_people (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  date date not null,
  primary key (person_id, date)
);
create index if not exists trip_web_votes_trip_idx on public.trip_web_votes (trip_id);
alter table public.trip_web_votes enable row level security;
revoke all on public.trip_web_votes from anon, authenticated;
grant select on public.trip_web_votes to authenticated;
drop policy if exists "members read web votes" on public.trip_web_votes;
create policy "members read web votes" on public.trip_web_votes for select
  to authenticated using (public.is_trip_member(trip_id));

-- How much one connection asked of the page, by the hour. The address itself is
-- not kept, only a mark that changes every day (0094), and rows go after a day.
-- Wrong codes are counted in 0094, with every other use of a code.
create table if not exists public.web_tries (
  who text not null,
  kind text not null,
  at_hour timestamptz not null default date_trunc('hour', now()),
  tries integer not null default 1,
  primary key (who, kind, at_hour)
);
alter table public.web_tries enable row level security;
revoke all on public.web_tries from anon, authenticated;
create or replace function public.web_try(_who text, _kind text, _max integer)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  so_far integer;
begin
  if _who is null then return; end if;
  insert into public.web_tries as w (who, kind) values (_who, _kind)
  on conflict (who, kind, at_hour) do update set tries = w.tries + 1
  returning w.tries into so_far;
  if so_far > _max then
    raise exception 'too_many_tries';
  end if;
  if random() < 0.01 then
    delete from public.web_tries where at_hour < now() - interval '1 day';
  end if;
end;
$$;
revoke all on function public.web_try(text, text, integer) from public, anon, authenticated;

-- The trip behind a full code, when its page is open.
create or replace function public.web_open_trip(_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  found_id uuid;
begin
  if not public.code_allowed() then
    raise exception 'too_many_tries';
  end if;
  perform public.web_try(public.visitor_mark(false), 'request', 600);
  select t.id into found_id from public.trips t
  where length(btrim(_code)) >= 8 and upper(t.share_code) = upper(btrim(_code)) and t.web_open
    and not exists (select 1 from public.suspended_users s where s.profile_id = t.owner_id);
  if found_id is null then
    perform public.count_wrong_code();
  end if;
  return found_id;
end;
$$;
revoke all on function public.web_open_trip(text) from public, anon, authenticated;

-- The same, and the person is really who joined from this browser.
create or replace function public.web_person_trip(_code text, _person_id uuid, _secret text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  trip uuid := public.web_open_trip(_code);
begin
  if trip is null then return null; end if;
  if exists (
    select 1 from public.trip_people p join public.web_guests g on g.person_id = p.id
    where p.id = _person_id and p.trip_id = trip and p.source = 'web'
      and g.secret_hash = sha256(convert_to(coalesce(_secret, ''), 'UTF8'))
  ) then
    return trip;
  end if;
  perform public.count_wrong_code();
  return null;
end;
$$;
revoke all on function public.web_person_trip(text, uuid, text) from public, anon, authenticated;

-- What the page shows. Null for a wrong code or a closed page.
-- Not in it: flights, stays, notes, documents, chat, expenses, usernames, last
-- names, family, people from the browser, and any title with a link or a phone.
create or replace function public.web_trip(_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  trip uuid := public.web_open_trip(_code);
begin
  if trip is null then return null; end if;
  return (
    select jsonb_build_object(
      'title', t.title,
      'destination', t.destination,
      'cover_image_url', t.cover_image_url,
      'start_date', t.start_date,
      'end_date', t.end_date,
      'dates_mode', t.dates_mode,
      'days', t.flexible_days,
      'currency', t.currency,
      'members', (
        select jsonb_agg(coalesce(nullif(split_part(btrim(p.name), ' ', 1), ''), 'مسافر') order by x.place, x.joined_at)
        from (
          select t.owner_id as id, 0 as place, t.created_at as joined_at
          union all
          select m.profile_id, 1, m.joined_at from public.trip_members m
          where m.trip_id = t.id and m.profile_id <> t.owner_id
        ) x
        join public.profiles p on p.id = x.id
        where not exists (select 1 from public.suspended_users s where s.profile_id = x.id)
      ),
      'schedule', coalesce((
        select jsonb_agg(jsonb_build_object(
          'date', i.item_date, 'day', i.day, 'time', i.time, 'slot', i.slot, 'title', left(i.title, 200), 'place', i.place
        ) order by i.item_date nulls last, i.day, i.time, i.id)
        from (
          select i.id, i.item_date, i.day, i.time, i.slot, i.title, pl.name as place
          from public.itinerary_items i
          left join public.places pl on pl.id = i.place_id
          where i.trip_id = t.id and i.kind in ('place', 'note') and not public.has_contact_or_link(i.title)
          order by i.item_date nulls last, i.day, i.time, i.id
          limit 300
        ) i
      ), '[]'::jsonb),
      'date_votes', case when t.dates_mode = 'exact' then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('date', v.date, 'votes', v.votes) order by v.date)
        from (
          select a.date, count(*) as votes
          from (
            select d.date from public.trip_date_votes d where d.trip_id = t.id
            union all
            select w.date from public.trip_web_votes w where w.trip_id = t.id
          ) a
          where a.date >= current_date
          group by a.date order by a.date limit 120
        ) v
      ), '[]'::jsonb) end
    )
    from public.trips t where t.id = trip
  );
end;
$$;
revoke all on function public.web_trip(text) from public;
grant execute on function public.web_trip(text) to anon, authenticated;

-- «أنا معكم». The secret is shown this once. No row for a wrong code.
create or replace function public.web_join(_code text, _name text)
returns table (person_id uuid, secret text)
language plpgsql
security definer set search_path = public
as $$
declare
  trip uuid;
  who text := btrim(regexp_replace(coalesce(_name, ''), '[[:cntrl:]\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+', ' ', 'g'));
begin
  if length(who) not between 1 and 40 or who !~ '[[:alpha:]]' or public.has_contact_or_link(who) then
    raise exception 'invalid_name';
  end if;
  if public.reserved_name(who) then
    raise exception 'reserved_name';
  end if;
  trip := public.web_open_trip(_code);
  if trip is null then return; end if;
  perform public.web_try(public.visitor_mark(false), 'join', 10);
  perform public.web_try('trip:' || trip, 'join', 40);
  secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.trip_people (trip_id, name, added_by, source) values (trip, who, null, 'web')
  returning id into person_id;
  insert into public.web_guests values (person_id, sha256(convert_to(secret, 'UTF8')));
  return next;
end;
$$;
revoke all on function public.web_join(text, text) from public;
grant execute on function public.web_join(text, text) to anon, authenticated;

-- What the page knows about its own person: the name, the days they picked,
-- and their part of the expenses someone in the app counted them in. The part
-- is worked out the way the app works out «نصيبك», and is null when nobody
-- counted them in anything.
create or replace function public.web_me(_code text, _person_id uuid, _secret text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  trip uuid := public.web_person_trip(_code, _person_id, _secret);
begin
  if trip is null then return null; end if;
  return jsonb_build_object(
    'name', (select p.name from public.trip_people p where p.id = _person_id),
    'dates', coalesce((select jsonb_agg(w.date order by w.date) from public.trip_web_votes w where w.person_id = _person_id), '[]'::jsonb),
    'share', (
      select round(sum(b.amount / cardinality(b.split_between)), 2)
      from public.budget_items b where b.trip_id = trip and _person_id = any(b.split_between)
    ),
    'currency', (select t.currency from public.trips t where t.id = trip)
  );
end;
$$;
revoke all on function public.web_me(text, uuid, text) from public;
grant execute on function public.web_me(text, uuid, text) to anon, authenticated;

-- One day, on or off. False when the code or the secret is wrong.
create or replace function public.web_vote(_code text, _person_id uuid, _secret text, _date date, _on boolean)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  trip uuid := public.web_person_trip(_code, _person_id, _secret);
begin
  if trip is null then return false; end if;
  if exists (select 1 from public.trips t where t.id = trip and t.dates_mode = 'exact') then
    raise exception 'voting_closed';
  end if;
  if _on is not true then
    delete from public.trip_web_votes w where w.person_id = _person_id and w.date = _date;
    return true;
  end if;
  if (_date between current_date - 1 and current_date + 730) is not true then
    raise exception 'invalid_date';
  end if;
  perform 1 from public.web_guests g where g.person_id = _person_id for update;
  if (select count(*) from public.trip_web_votes w where w.person_id = _person_id and w.date <> _date) >= 60 then
    raise exception 'too_many_dates';
  end if;
  insert into public.trip_web_votes (person_id, trip_id, date) values (_person_id, trip, _date) on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.web_vote(text, uuid, text, date, boolean) from public;
grant execute on function public.web_vote(text, uuid, text, date, boolean) to anon, authenticated;

create or replace function public.web_leave(_code text, _person_id uuid, _secret text)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if public.web_person_trip(_code, _person_id, _secret) is null then return false; end if;
  delete from public.trip_people p where p.id = _person_id;
  return true;
end;
$$;
revoke all on function public.web_leave(text, uuid, text) from public;
grant execute on function public.web_leave(text, uuid, text) to anon, authenticated;

-- An organizer takes someone from the browser out. As with a member, the code
-- changes so the old link doesn't bring them back. Returns the new code.
create or replace function public.remove_web_guest(_person_id uuid)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  trip uuid;
begin
  select p.trip_id into trip from public.trip_people p where p.id = _person_id and p.source = 'web';
  if trip is null or not public.is_trip_organizer(trip) or public.is_suspended() then
    raise exception 'not_allowed';
  end if;
  delete from public.trip_people p where p.id = _person_id;
  return public.reset_trip_code(trip);
end;
$$;
revoke all on function public.remove_web_guest(uuid) from public, anon;
grant execute on function public.remove_web_guest(uuid) to authenticated;

-- ── 5) Who sees where I have been ─────────────────────────────────────────
-- Friends only until the person chooses. For the app's staff too.
alter table public.profiles add column if not exists visited_visibility text not null default 'friends';
alter table public.profiles drop constraint if exists profiles_visited_visibility_check;
alter table public.profiles add constraint profiles_visited_visibility_check
  check (visited_visibility in ('everyone', 'friends', 'me'));

create or replace function public.visits_open_to(_person uuid, _viewer uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(_person = _viewer or (
    not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = _viewer and b.blocked_id = _person) or (b.blocker_id = _person and b.blocked_id = _viewer)
    )
    and case (select p.visited_visibility from public.profiles p where p.id = _person)
      when 'everyone' then _viewer is not null
      when 'friends' then exists (
        select 1 from public.friendships f
        where (f.user_id = _viewer and f.friend_id = _person) or (f.user_id = _person and f.friend_id = _viewer)
      )
      else false
    end
  ), false);
$$;
revoke all on function public.visits_open_to(uuid, uuid) from public, anon, authenticated;

create or replace function public.can_see_visits(_user_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$ select public.visits_open_to(_user_id, auth.uid()); $$;
revoke all on function public.can_see_visits(uuid) from public, anon;
grant execute on function public.can_see_visits(uuid) to authenticated;

drop policy if exists "visited stamps are readable by any signed-in user" on public.visited_stamps;
drop policy if exists "visited stamps follow their owner's choice" on public.visited_stamps;
create policy "visited stamps follow their owner's choice" on public.visited_stamps for select
  to authenticated using (public.can_see_visits(profile_id));
drop policy if exists "manual visited places are readable by any signed-in user" on public.manual_visited_places;
drop policy if exists "manual visited places follow their owner's choice" on public.manual_visited_places;
create policy "manual visited places follow their owner's choice" on public.manual_visited_places for select
  to authenticated using (public.can_see_visits(profile_id));

-- The dashboard warns how many stamps go with a city before it is deleted. A
-- number only, so nobody on the team reads who has been where.
create or replace function public.admin_stamp_count(_destination_id text)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when public.admin_has_role(array['owner', 'editor', 'mod'])
    then (select count(*)::integer from public.visited_stamps v where v.destination_id = _destination_id) end;
$$;
revoke all on function public.admin_stamp_count(text) from public, anon;
grant execute on function public.admin_stamp_count(text) to authenticated;

-- Same as before, and a new stamp only reaches whoever may see the stamps.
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
    and (_type <> 'person_visit' or public.visits_open_to(_person, a.subscriber_id))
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

-- Alerts already sent name the city, so they follow the choice too.
create or replace function public.hide_old_visit_alerts()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.notifications n
  where n.type = 'person_visit' and n.data ->> 'personId' = new.id::text
    and not public.visits_open_to(new.id, n.user_id);
  return null;
end;
$$;
revoke all on function public.hide_old_visit_alerts() from public, anon, authenticated;
drop trigger if exists trg_hide_old_visit_alerts on public.profiles;
create trigger trg_hide_old_visit_alerts after update of visited_visibility on public.profiles
  for each row when (new.visited_visibility is distinct from old.visited_visibility)
  execute function public.hide_old_visit_alerts();
delete from public.notifications n
  where n.type = 'person_visit'
    and exists (
      select 1 from public.profiles p
      where p.id::text = n.data ->> 'personId' and not public.visits_open_to(p.id, n.user_id)
    );

-- ── 6) Official names are the team's ──────────────────────────────────────
-- True when a name reads as the app, its support or its management. Accents,
-- spacing, repeated letters, digits and look-alike letters don't change the
-- answer. A word that only contains one of these (داعم, Adminah) is fine.
create or replace function public.reserved_name(_text text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  -- After folding: no hamza, ة is ه, ى is ي, l is i, and no doubled letters.
  ar_official constant text := '(دعم|اداره|ادمن|سابورت|سبورت|اوفيشا?ي?ال)';
  ar_with constant text := '(ال|لل|ل)?(فني|فريق|رسمي|تطبيق|خدمه|عملا|موقع|حساب|مركز|عام|يلا|نسافر|سفر)';
  en_official constant text := '((admin(istrator|istration)?|suport|oficiai|moderator|heipdesk|staf)s?)';
  en_with constant text := '(the|reai|my|ap|team|heip|yaia|nsafer|sa|ksa|service|customer|care|desk|center|chat|info|contact|travei|saudi|acount)';
  brand constant text := '(y[aei]?i[aei]h?|يا?ل[اه]ه?)(n[aeiou]?saf[aei]?r|ن[اوي]?[سص]ا?فر)';
  base text;
  spelled text;
  words text;
  squeezed text;
  word text;
begin
  base := lower(normalize(left(coalesce(_text, ''), 100), NFKD));
  -- Accents, Arabic vowel marks, the long dash inside words, hidden characters.
  base := regexp_replace(base, '[\u0300-\u036f\u0610-\u061a\u0621\u0640\u064b-\u065f\u0670\u0674\u06d6-\u06ed\u00ad\u034f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\ufeff]', '', 'g');
  base := translate(base, 'ىیېےةہھەۃٱکڪګگپ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', 'ييييههههه' || 'ا' || 'كككك' || 'ب' || '01234567890123456789');
  base := translate(base, 'аеорсухіѕԁмткнвпјӏαεοικμντυηρσıøđłɑɡɩᴀᴅᴍɪɴꜱᴜᴘᴏʀᴛꜰᴄʟᴇ', 'aeopcyxisdmtkhbnjiaeoikmntunpsiodiagiadminsuportfcie');
  if base ~ '(^|[^a-z0-9])(a[il])?[ _.-]*d[ae]?3a?m([^a-z0-9]|$)' then return true; end if;

  foreach spelled in array array[
    base,
    regexp_replace(base, '[0-9!]+(?![a-z0-9@$!|])', '', 'g'),
    regexp_replace(base, '(?<![a-z0-9@$!|])[0-9]+|[0-9!]+(?![a-z0-9@$!|])', '', 'g'),
    regexp_replace(base, '[0-9]+', '', 'g'),
    regexp_replace(base, '[0-9]+', ' ', 'g')
  ] loop
    spelled := translate(spelled, '0134578@$!|€l', 'oieastbasiiei');
    foreach words in array array[
      spelled,
      regexp_replace(spelled, '[^a-zا-ي\s]+', '', 'g'),
      replace(spelled, 'rn', 'm')
    ] loop
      words := regexp_replace(words, '[^a-zا-ي]+', ' ', 'g');
      words := regexp_replace(words, '([a-zا-ي])\1+', '\1', 'g');
      -- "د ع م" is one word.
      words := btrim(regexp_replace(words, '(?<![^ ])([a-zا-ي]) (?=[a-zا-ي](?![^ ]))', '\1', 'g'));
      words := regexp_replace(words, '([a-zا-ي])\1+', '\1', 'g');
      squeezed := regexp_replace(replace(words, ' ', ''), '([a-zا-ي])\1+', '\1', 'g');
      if squeezed ~ brand
        or squeezed ~ ('^' || en_with || '*' || en_official || '(' || en_with || '|' || en_official || ')*$')
        or squeezed ~ '^(ال)?(دعم|اداره)$'
        or squeezed ~ '(customer|cient)s?(service|suport|care)'
        or squeezed ~ '^(the)?yaia?(team|ap)$|^(team|ap)yaia$'
        or squeezed ~ '(فريق|تطبيق|خدمه|حساب|صفحه|شركه|موقع)(ال)?يلا'
        or squeezed ~ '(فريق|تطبيق|حساب|صفحه|موقع|ممثل)(ال)?رسمي'
        or squeezed ~ 'خدمه(ال)?عملا'
        or squeezed ~ '(مدير|مشرف|مسول|موظف|صاحب|مالك)ي?(ال|لل|ل)?(تطبيق|موقع)'
      then
        return true;
      end if;
      foreach word in array string_to_array(words, ' ') loop
        if word ~ ('^' || en_with || '*' || en_official || '(' || en_with || '|' || en_official || ')*$')
          or word ~ ('^[وف]?(' || ar_with || ')*(ال|لل|ل)?' || ar_official || '((ال|لل|ل)?' || ar_official || '|' || ar_with || ')*$')
        then
          return true;
        end if;
      end loop;
    end loop;
  end loop;
  return false;
end;
$$;
revoke all on function public.reserved_name(text) from public;
grant execute on function public.reserved_name(text) to anon, authenticated;

-- Same as before, plus the official names. The team may use them. Whoever has
-- one already keeps saving the rest of their profile.
create or replace function public.check_profile_text()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- Signing up must not fail over a name: clean it instead.
    new.name := left(btrim(regexp_replace(coalesce(new.name, ''), '[[:cntrl:]]+', ' ', 'g')), 40);
    if new.name = '' or public.has_contact_or_link(new.name) or public.reserved_name(new.name) then new.name := 'مسافر'; end if;
    if public.reserved_name(new.username) then new.username := 'user_' || substr(new.id::text, 1, 8); end if;
    return new;
  end if;
  if new.name is distinct from old.name then
    new.name := btrim(regexp_replace(coalesce(new.name, ''), '[[:cntrl:]]+', ' ', 'g'));
    if length(new.name) not between 1 and 40 then
      raise exception 'الاسم لازم يكون من حرف إلى 40 حرف';
    end if;
    if public.has_contact_or_link(new.name) then
      raise exception 'الاسم ما يقبل روابط أو أرقام جوال';
    end if;
    if not new.is_admin and public.reserved_name(new.name) then
      raise exception 'هذا الاسم محجوز، اختر اسم ثاني';
    end if;
  end if;
  if new.username is distinct from old.username then
    if length(new.username) > 40 then
      raise exception 'اسم المستخدم طويل';
    end if;
    if not new.is_admin and public.reserved_name(new.username) then
      raise exception 'هذا الاسم محجوز، اختر اسم ثاني';
    end if;
  end if;
  if new.bio is distinct from old.bio and length(new.bio) > 500 then
    raise exception 'النبذة طويلة، خلها 500 حرف أو أقل';
  end if;
  -- An official name stays with the team when its owner leaves it. The username
  -- stays, because people sign in with it.
  if old.is_admin and not new.is_admin and public.reserved_name(new.name) then
    new.name := 'مسافر';
  end if;
  return new;
end;
$$;

-- Every version of the app asks this before saving a username.
create or replace function public.username_available(check_username text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select not exists (select 1 from public.profiles where username = check_username)
    and (not public.reserved_name(check_username) or public.is_admin());
$$;

-- The team's mark next to a name. The owner gives it, to staff only, and it
-- goes when they leave the team.
alter table public.profiles add column if not exists team_badge boolean not null default false;
grant select (team_badge) on public.profiles to anon, authenticated;

create or replace function public.guard_team_badge()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not new.is_admin then
    new.team_badge := false;
  elsif new.team_badge is distinct from old.team_badge and auth.uid() is not null and not public.is_owner_admin() then
    new.team_badge := old.team_badge;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_team_badge() from public, anon, authenticated;
-- After protect_is_admin_column, which has the last word on who is staff.
drop trigger if exists trg_guard_team_badge on public.profiles;
create trigger trg_guard_team_badge before update on public.profiles
  for each row execute function public.guard_team_badge();

-- Writes its own line in the activity log, so the dashboard doesn't add another.
create or replace function public.set_team_badge(_user_id uuid, _on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  member record;
begin
  if not public.is_owner_admin() then
    raise exception 'not_allowed';
  end if;
  select p.name, p.team_badge into member
  from public.profiles p where p.id = _user_id and p.is_admin for update;
  if not found then
    raise exception 'not_staff';
  end if;
  if _on is null or member.team_badge = _on then return; end if;
  update public.profiles set team_badge = _on where id = _user_id;
  insert into public.admin_audit_log (actor_id, type, action, target, diff)
  values (
    auth.uid(), 'security', case when _on then 'إعطاء شارة الفريق' else 'إزالة شارة الفريق' end, member.name,
    jsonb_build_object('team_badge', jsonb_build_object('before', member.team_badge, 'after', _on))
  );
end;
$$;
revoke all on function public.set_team_badge(uuid, boolean) from public, anon;
grant execute on function public.set_team_badge(uuid, boolean) to authenticated;

-- ── 7) School holidays ────────────────────────────────────────────────────
create table if not exists public.school_holidays (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  starts_on date not null,
  ends_on date check (ends_on >= starts_on),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.school_holidays enable row level security;
revoke all on public.school_holidays from anon, authenticated;
grant select on public.school_holidays to anon, authenticated;
grant insert, update, delete on public.school_holidays to authenticated;
drop policy if exists "school holidays are public" on public.school_holidays;
create policy "school holidays are public" on public.school_holidays for select
  using (enabled or (select public.is_admin()));
drop policy if exists "owner and editor manage school holidays" on public.school_holidays;
create policy "owner and editor manage school holidays" on public.school_holidays for all
  to authenticated
  using ((select public.admin_has_role(array['owner', 'editor'])))
  with check ((select public.admin_has_role(array['owner', 'editor'])));
-- Only into an empty table, so running this again never undoes an edit.
insert into public.school_holidays (name, starts_on, ends_on)
select v.name, v.starts_on, v.ends_on
from (values
  ('إجازة عيد الفطر', date '2027-02-26', date '2027-03-13'),
  ('إجازة عيد الأضحى', date '2027-05-07', date '2027-05-22'),
  ('إجازة الصيف', date '2027-06-24', null)
) as v (name, starts_on, ends_on)
where not exists (select 1 from public.school_holidays);

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
