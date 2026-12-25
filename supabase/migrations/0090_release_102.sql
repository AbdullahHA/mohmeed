-- يلا نسافر 1.0.2: protection, trip chat alerts, settling up, suspending an
-- account, support replies inside the app, and the "update the app" message.
--
-- Safe to run more than once, and with app 1.0.1 still in use.

-- ── Helpers ───────────────────────────────────────────────────────────────
create index if not exists api_call_log_recent_idx on public.api_call_log (profile_id, endpoint, created_at desc);

-- Logs one action and refuses it once there are too many. The log row of a
-- refused action goes away with it.
create or replace function public.limit_action(_endpoint text, _max int, _window interval)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  if (
    select count(*) from public.api_call_log l
    where l.profile_id = auth.uid() and l.endpoint = _endpoint and l.created_at > now() - _window
  ) >= _max then
    raise exception 'وصلت الحد المسموح. جرّب مرة ثانية بعدين.';
  end if;
  insert into public.api_call_log (profile_id, endpoint) values (auth.uid(), _endpoint);
end;
$$;
revoke all on function public.limit_action(text, int, interval) from public, anon, authenticated;

create or replace function public.has_contact_or_link(_text text)
returns boolean
language sql
immutable
as $$
  select coalesce(_text, '') ~* '(https?:|www\.|t\.me|wa\.me|\.(com|net|org|sa|ae|me|io|co|app|link|shop|store|site|online|xyz|info|ly)(\M|/))'
      or regexp_replace(translate(coalesce(_text, ''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '[\s().+-]', '', 'g') ~ '[0-9]{8,}';
$$;

-- ── 1) Suspended accounts ─────────────────────────────────────────────────
create table if not exists public.suspended_users (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  reason text not null default '' check (length(reason) <= 300),
  suspended_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.suspended_users enable row level security;
revoke all on public.suspended_users from anon, authenticated;
grant select (profile_id, reason, created_at) on public.suspended_users to authenticated;
drop policy if exists "own suspension or staff" on public.suspended_users;
create policy "own suspension or staff" on public.suspended_users for select
  to authenticated using (profile_id = auth.uid() or public.is_admin());

create or replace function public.is_suspended()
returns boolean
language sql
stable
security definer set search_path = public
as $$ select exists (select 1 from public.suspended_users s where s.profile_id = auth.uid()); $$;
revoke all on function public.is_suspended() from public;
grant execute on function public.is_suspended() to anon, authenticated;

-- An open session lasts up to an hour after sign-in is closed, so writing is
-- refused as well. "restrictive": on top of each table's own rules.
do $$
declare
  t text;
begin
  foreach t in array array[
    'trips', 'trip_members', 'trip_messages', 'community_messages', 'community_members', 'community_requests',
    'direct_messages', 'friend_requests', 'follows', 'travel_posts', 'check_ins', 'check_in_comments',
    'recommended_places', 'place_quick_ratings', 'tour_guide_messages'
  ] loop
    execute format('drop policy if exists "not while suspended" on public.%I', t);
    execute format(
      'create policy "not while suspended" on public.%I as restrictive for insert to authenticated with check (not (select public.is_suspended()))', t);
  end loop;
  foreach t in array array['trips', 'profiles'] loop
    execute format('drop policy if exists "no edits while suspended" on public.%I', t);
    execute format(
      'create policy "no edits while suspended" on public.%I as restrictive for update to authenticated using (not (select public.is_suspended()))', t);
  end loop;
end $$;

-- Suspends or brings back an account. Returns whether sign-in was closed too.
create or replace function public.admin_set_suspended(_user_id uuid, _suspend boolean, _reason text default '')
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  sign_in_closed boolean := true;
begin
  if not public.admin_has_role(array['owner', 'mod']) then
    raise exception 'not_allowed';
  end if;
  if exists (select 1 from public.profiles p where p.id = _user_id and p.is_admin) then
    raise exception 'staff_account';
  end if;
  if _suspend then
    insert into public.suspended_users (profile_id, reason, suspended_by)
    values (_user_id, left(coalesce(_reason, ''), 300), auth.uid())
    on conflict (profile_id) do update set reason = excluded.reason, suspended_by = excluded.suspended_by;
    update public.trips set is_published = false where owner_id = _user_id and is_published;
    update public.travel_posts set hidden = true where user_id = _user_id and not hidden;
    delete from public.push_tokens where profile_id = _user_id;
  else
    delete from public.suspended_users where profile_id = _user_id;
  end if;
  begin
    execute 'update auth.users set banned_until = $1 where id = $2'
      using case when _suspend then timestamptz '2999-01-01' end, _user_id;
    if _suspend then
      execute 'delete from auth.sessions where user_id = $1' using _user_id;
    end if;
  exception when others then
    sign_in_closed := false;
    raise warning 'sign-in not changed: %', sqlerrm;
  end;
  return sign_in_closed;
end;
$$;
revoke all on function public.admin_set_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_suspended(uuid, boolean, text) to authenticated;

-- ── 2) Names ──────────────────────────────────────────────────────────────
-- A name shows in other people's notifications, so no links or phone numbers.
create or replace function public.check_profile_text()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- Signing up must not fail over a name: clean it instead.
    new.name := left(btrim(regexp_replace(coalesce(new.name, ''), '[[:cntrl:]]+', ' ', 'g')), 40);
    if new.name = '' or public.has_contact_or_link(new.name) then new.name := 'مسافر'; end if;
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
  end if;
  if new.username is distinct from old.username and length(new.username) > 40 then
    raise exception 'اسم المستخدم طويل';
  end if;
  if new.bio is distinct from old.bio and length(new.bio) > 500 then
    raise exception 'النبذة طويلة، خلها 500 حرف أو أقل';
  end if;
  return new;
end;
$$;
revoke all on function public.check_profile_text() from public, anon, authenticated;
drop trigger if exists trg_check_profile_text on public.profiles;
create trigger trg_check_profile_text
  before insert or update on public.profiles
  for each row execute function public.check_profile_text();

-- ── 3) How often people can send requests and messages ────────────────────
create or replace function public.limit_requests()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_table_name = 'friend_requests' then
    perform public.limit_action('friend-request', 50, interval '1 day');
  else
    perform public.limit_action('follow', 200, interval '1 day');
  end if;
  return new;
end;
$$;
revoke all on function public.limit_requests() from public, anon, authenticated;
drop trigger if exists trg_limit_requests on public.friend_requests;
create trigger trg_limit_requests before insert on public.friend_requests
  for each row execute function public.limit_requests();
drop trigger if exists trg_limit_requests on public.follows;
create trigger trg_limit_requests before insert on public.follows
  for each row execute function public.limit_requests();

create index if not exists community_messages_from_idx on public.community_messages (from_id, at desc);
create index if not exists trip_messages_from_idx on public.trip_messages (from_id, at desc);
create index if not exists trip_messages_latest_idx on public.trip_messages (trip_id, at desc);
create index if not exists direct_messages_from_idx on public.direct_messages (sender_id, created_at desc);

-- The time is always the server's, and one person can't flood a chat.
create or replace function public.limit_messages()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  recent int;
begin
  if auth.uid() is null then return new; end if;
  if length(btrim(coalesce(new.text, ''))) = 0 or length(new.text) > 4000 then
    raise exception 'الرسالة فاضية أو طويلة';
  end if;
  if tg_table_name = 'direct_messages' then
    new.created_at := now();
    select count(*) into recent from public.direct_messages m
      where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute';
  elsif tg_table_name = 'trip_messages' then
    new.at := now();
    select count(*) into recent from public.trip_messages m
      where m.from_id = new.from_id and m.at > now() - interval '1 minute';
  else
    new.at := now();
    select count(*) into recent from public.community_messages m
      where m.from_id = new.from_id and m.at > now() - interval '1 minute';
    if recent < 15 and (
      select count(*) from public.community_messages m
      where m.from_id = new.from_id and m.at > now() - interval '1 day'
    ) >= 500 then
      recent := 1000;
    end if;
  end if;
  if recent >= (case tg_table_name when 'community_messages' then 15 else 40 end) then
    raise exception 'رسائلك كثيرة ورا بعض. انتظر شوي.';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_messages() from public, anon, authenticated;
drop trigger if exists trg_limit_messages on public.direct_messages;
create trigger trg_limit_messages before insert on public.direct_messages
  for each row execute function public.limit_messages();
drop trigger if exists trg_limit_messages on public.trip_messages;
create trigger trg_limit_messages before insert on public.trip_messages
  for each row execute function public.limit_messages();
drop trigger if exists trg_limit_messages on public.community_messages;
create trigger trg_limit_messages before insert on public.community_messages
  for each row execute function public.limit_messages();

-- ── 4) Someone removed from a community stays out ─────────────────────────
create table if not exists public.community_bans (
  community_id text not null references public.communities (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  banned_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (community_id, profile_id)
);
alter table public.community_bans enable row level security;
revoke all on public.community_bans from anon;
grant select, insert, delete on public.community_bans to authenticated;
drop policy if exists "staff manage community bans" on public.community_bans;
create policy "staff manage community bans" on public.community_bans for all
  to authenticated
  using (public.admin_has_role(array['owner', 'mod']))
  with check (public.admin_has_role(array['owner', 'mod']));

create or replace function public.ban_removed_community_member()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() <> old.profile_id
    and exists (select 1 from public.communities c where c.id = old.community_id)
    and exists (select 1 from public.profiles p where p.id = old.profile_id) then
    insert into public.community_bans (community_id, profile_id, banned_by)
    values (old.community_id, old.profile_id, auth.uid())
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.ban_removed_community_member() from public, anon, authenticated;
drop trigger if exists trg_ban_removed_community_member on public.community_members;
create trigger trg_ban_removed_community_member after delete on public.community_members
  for each row execute function public.ban_removed_community_member();

create or replace function public.check_community_ban()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is distinct from new.profile_id then
    -- Added back by the team.
    delete from public.community_bans b where b.community_id = new.community_id and b.profile_id = new.profile_id;
  elsif exists (
    select 1 from public.community_bans b where b.community_id = new.community_id and b.profile_id = new.profile_id
  ) then
    raise exception 'ما تقدر تنضم لهذا المجتمع';
  end if;
  return new;
end;
$$;
revoke all on function public.check_community_ban() from public, anon, authenticated;
drop trigger if exists trg_check_community_ban on public.community_members;
create trigger trg_check_community_ban before insert on public.community_members
  for each row execute function public.check_community_ban();

-- ── 5) Places people open from Google ─────────────────────────────────────
-- What a phone sends about a Google place can't be checked, so it shows only to
-- those who opened it and to those it was shared with, until the team shows it
-- to everyone. Its website is left out. Places already saved stay as they are.
alter table public.places add column if not exists visible_to_all boolean not null default true;
create table if not exists public.place_openers (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  place_id text not null references public.places (id) on delete cascade,
  primary key (profile_id, place_id)
);
create index if not exists place_openers_place_idx on public.place_openers (place_id);
alter table public.place_openers enable row level security;
revoke all on public.place_openers from anon, authenticated;

create or replace function public.my_opened_places()
returns setof text
language sql
stable
security definer set search_path = public
as $$
  select o.place_id from public.place_openers o where o.profile_id = auth.uid()
  union
  select i.place_id from public.itinerary_items i
    where i.place_id is not null and i.trip_id in (
      select m.trip_id from public.trip_members m where m.profile_id = auth.uid()
      union select t.id from public.trips t where t.owner_id = auth.uid()
    )
  union
  select substr(d.text, 17) from public.direct_messages d
    where d.recipient_id = auth.uid() and starts_with(d.text, '__PLACE_SHARE__:')
  union
  select c.place_id from public.curated_list_items c;
$$;
revoke all on function public.my_opened_places() from public;
grant execute on function public.my_opened_places() to anon, authenticated;

drop policy if exists "places are public" on public.places;
create policy "places are public" on public.places for select
  using (visible_to_all or id in (select public.my_opened_places()));

-- Opening a shared link counts as opening the place.
create or replace function public.open_shared_place(_id text)
returns setof public.places
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.places p where p.id = _id and not p.visible_to_all) then
    if (select count(*) from public.place_openers o where o.profile_id = auth.uid()) < 5000 then
      insert into public.place_openers (profile_id, place_id) values (auth.uid(), _id) on conflict do nothing;
    end if;
  end if;
  return query select p.* from public.places p where p.id = _id and (p.visible_to_all or auth.uid() is not null);
end;
$$;
revoke all on function public.open_shared_place(text) from public;
grant execute on function public.open_shared_place(text) to anon, authenticated;

create or replace function public.cache_google_place(
  _id text,
  _destination_id text,
  _name text,
  _description text,
  _image_url text,
  _rating numeric,
  _price_level smallint,
  _type text,
  _latitude double precision,
  _longitude double precision,
  _website text
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  shown boolean;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if _id is null or _id !~ '^g-[A-Za-z0-9_-]{10,250}$' or length(trim(coalesce(_name, ''))) = 0
    or public.has_contact_or_link(_name) then
    raise exception 'invalid_place';
  end if;
  select p.visible_to_all into shown from public.places p where p.id = _id;
  if shown then return; end if;
  if shown is null then
    if (
      select count(*) from public.api_call_log l
      where l.profile_id = auth.uid() and l.endpoint = 'cache-google-place'
        and l.created_at > now() - interval '1 day'
    ) >= 60 then
      raise exception 'daily_limit';
    end if;
    insert into public.places (
      id, destination_id, name, description, image_url,
      rating, price_level, category, type, latitude, longitude, website, visible_to_all
    )
    values (
      _id, _destination_id, left(_name, 200),
      case when public.has_contact_or_link(regexp_replace(_description, '[0-9]+', '', 'g')) then '' else left(coalesce(_description, ''), 500) end,
      case when _image_url ~ '^https://places\.googleapis\.com/v1/' then _image_url else '' end,
      greatest(0, least(5, coalesce(_rating, 0))),
      greatest(1, least(3, coalesce(_price_level, 2))),
      'الافتراضي', _type, _latitude, _longitude, null, false
    )
    on conflict (id) do nothing;
    insert into public.api_call_log (profile_id, endpoint) values (auth.uid(), 'cache-google-place');
  end if;
  insert into public.place_openers (profile_id, place_id) values (auth.uid(), _id) on conflict do nothing;
end;
$$;

-- ── 6) Trip invites ───────────────────────────────────────────────────────
-- The trip a code opens, unless one of the two blocked the other. Someone
-- trying many wrong codes is stopped for an hour.
create or replace function public.trip_id_for_code(_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  found_id uuid;
begin
  if auth.uid() is null then return null; end if;
  if (
    select count(*) from public.api_call_log l
    where l.profile_id = auth.uid() and l.endpoint = 'wrong-trip-code' and l.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'too_many_codes';
  end if;
  select t.id into found_id from public.trips t
    where upper(t.share_code) = upper(btrim(_code)) and not public.blocked_with_me(t.owner_id);
  if found_id is null then
    insert into public.api_call_log (profile_id, endpoint) values (auth.uid(), 'wrong-trip-code');
  end if;
  return found_id;
end;
$$;
revoke all on function public.trip_id_for_code(text) from public, anon, authenticated;

create or replace function public.join_trip_by_code(_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  _trip_id uuid := public.trip_id_for_code(_code);
begin
  if _trip_id is null or public.is_suspended() then
    return null;
  end if;
  insert into public.trip_members (trip_id, profile_id)
  values (_trip_id, auth.uid())
  on conflict (trip_id, profile_id) do nothing;
  return _trip_id;
end;
$$;

create or replace function public.preview_trip_by_code(_code text)
returns table (
  trip_id uuid,
  title text,
  destination text,
  cover_image_url text,
  start_date text,
  end_date text,
  owner_name text,
  member_names text[],
  member_count int,
  itinerary_count int,
  already_member boolean
)
language plpgsql
security definer set search_path = public
as $$
declare
  _trip_id uuid := public.trip_id_for_code(_code);
begin
  if _trip_id is null then
    return;
  end if;
  return query
  select
    t.id,
    t.title,
    t.destination,
    t.cover_image_url,
    t.start_date,
    t.end_date,
    o.name,
    coalesce(array_agg(p.name order by tm.joined_at) filter (where p.name is not null), array[]::text[]),
    count(tm.profile_id)::int,
    (select count(*) from public.itinerary_items i where i.trip_id = t.id)::int,
    exists (select 1 from public.trip_members m where m.trip_id = t.id and m.profile_id = auth.uid())
  from public.trips t
  join public.profiles o on o.id = t.owner_id
  left join public.trip_members tm on tm.trip_id = t.id
  left join public.profiles p on p.id = tm.profile_id
  where t.id = _trip_id
  group by t.id, o.name;
end;
$$;
revoke all on function public.join_trip_by_code(text), public.preview_trip_by_code(text) from public, anon;
grant execute on function public.join_trip_by_code(text), public.preview_trip_by_code(text) to authenticated;

create or replace function public.new_trip_code()
returns text
language sql
volatile
set search_path = public
as $$ select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)); $$;

create or replace function public.reset_trip_code(_trip_id uuid)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  code text;
begin
  if not public.is_trip_organizer(_trip_id) then
    raise exception 'not_allowed';
  end if;
  update public.trips set share_code = public.new_trip_code() where id = _trip_id returning share_code into code;
  return code;
end;
$$;
revoke all on function public.reset_trip_code(uuid) from public, anon;
grant execute on function public.reset_trip_code(uuid) to authenticated;

-- Someone removed from a trip still has its old code, so the code changes.
create or replace function public.change_code_after_removal()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() <> old.profile_id then
    update public.trips set share_code = public.new_trip_code() where id = old.trip_id;
  end if;
  return null;
end;
$$;
revoke all on function public.change_code_after_removal() from public, anon, authenticated;
drop trigger if exists trg_change_code_after_removal on public.trip_members;
create trigger trg_change_code_after_removal after delete on public.trip_members
  for each row execute function public.change_code_after_removal();

-- ── 7) Notifications: trip chat and support replies ───────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower',
    'guide_application', 'guide_message', 'direct_message', 'community_reply',
    'person_post', 'person_trip', 'person_visit', 'trip_message', 'support_reply'
  ));

-- How far each person has read in each trip's chat.
create table if not exists public.trip_reads (
  trip_id uuid not null references public.trips (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (trip_id, profile_id)
);
alter table public.trip_reads enable row level security;
revoke all on public.trip_reads from anon, authenticated;
-- Messages from before today count as read.
insert into public.trip_reads (trip_id, profile_id)
select m.trip_id, m.profile_id from public.trip_members m
union
select t.id, t.owner_id from public.trips t
on conflict do nothing;

create or replace function public.trip_unread_counts()
returns table (trip_id uuid, unread int)
language sql
stable
security definer set search_path = public
as $$
  select x.id, (
    select count(*)::int from (
      select 1 from public.trip_messages m
      where m.trip_id = x.id and m.from_id <> auth.uid() and m.at > coalesce(r.read_at, x.since)
      limit 100
    ) c
  )
  from (
    select t.id, coalesce(tm.joined_at, t.created_at) as since
    from public.trips t
    left join public.trip_members tm on tm.trip_id = t.id and tm.profile_id = auth.uid()
    where t.owner_id = auth.uid() or tm.profile_id is not null
  ) x
  left join public.trip_reads r on r.trip_id = x.id and r.profile_id = auth.uid();
$$;
revoke all on function public.trip_unread_counts() from public, anon;
grant execute on function public.trip_unread_counts() to authenticated;

create or replace function public.mark_trip_read(_trip_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_trip_member(_trip_id) then return; end if;
  insert into public.trip_reads (trip_id, profile_id) values (_trip_id, auth.uid())
  on conflict (trip_id, profile_id) do update set read_at = now();
  update public.notifications set read = true
    where user_id = auth.uid() and type = 'trip_message' and not read and data ->> 'tripId' = _trip_id::text;
end;
$$;
revoke all on function public.mark_trip_read(uuid) from public, anon;
grant execute on function public.mark_trip_read(uuid) to authenticated;

-- One unread notification per trip, however many messages follow it.
create or replace function public.notify_trip_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  trip_title text;
  sender_name text;
begin
  select t.title into trip_title from public.trips t where t.id = new.trip_id;
  select p.name into sender_name from public.profiles p where p.id = new.from_id;
  insert into public.notifications (user_id, type, title, body, data)
  select
    x.id,
    'trip_message',
    coalesce(nullif(trip_title, ''), 'رحلتك'),
    coalesce(sender_name, 'عضو') || case
      when new.text like '\_\_IMAGE\_\_:%' then ' أرسل صورة'
      when new.text like '\_\_POLL\_\_:%' then ' سوى تصويت'
      when new.text like '\_\_PLACE\_SHARE\_\_:%' then ' شارك مكان'
      when new.text like '\_\_LOCATION\_SHARE\_\_:%' then ' شارك موقعه'
      else ': ' || left(new.text, 120)
    end,
    jsonb_build_object('tripId', new.trip_id, 'senderId', new.from_id)
  from (
    select m.profile_id as id from public.trip_members m where m.trip_id = new.trip_id
    union
    select t.owner_id from public.trips t where t.id = new.trip_id
  ) x
  where x.id <> new.from_id
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = x.id and b.blocked_id = new.from_id) or (b.blocker_id = new.from_id and b.blocked_id = x.id)
    )
    and not exists (
      select 1 from public.notifications n
      where n.user_id = x.id and n.type = 'trip_message' and not n.read and n.data ->> 'tripId' = new.trip_id::text
    );
  return null;
exception when others then
  raise warning 'trip message alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.notify_trip_message() from public, anon, authenticated;
drop trigger if exists trg_notify_trip_message on public.trip_messages;
create trigger trg_notify_trip_message after insert on public.trip_messages
  for each row execute function public.notify_trip_message();

create or replace function public.notify_support_reply()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, body, data)
  select t.user_id, 'support_reply', 'فريق الدعم رد عليك', left(new.text, 120), jsonb_build_object('ticketId', t.id)
  from public.support_tickets t
  where t.id = new.ticket_id;
  return null;
exception when others then
  raise warning 'support reply alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.notify_support_reply() from public, anon, authenticated;
drop trigger if exists trg_notify_support_reply on public.support_messages;
create trigger trg_notify_support_reply after insert on public.support_messages
  for each row when (new.from_admin) execute function public.notify_support_reply();

-- ── 8) «تم السداد» ────────────────────────────────────────────────────────
create table if not exists public.trip_settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric not null check (amount > 0 and amount <= 10000000),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index if not exists trip_settlements_trip_idx on public.trip_settlements (trip_id);
alter table public.trip_settlements enable row level security;
revoke all on public.trip_settlements from anon;
grant select, insert, delete on public.trip_settlements to authenticated;
drop policy if exists "trip members read settlements" on public.trip_settlements;
create policy "trip members read settlements" on public.trip_settlements for select
  to authenticated using (public.is_trip_member(trip_id));
drop policy if exists "people settle their own debts" on public.trip_settlements;
create policy "people settle their own debts" on public.trip_settlements for insert
  to authenticated with check (
    created_by = auth.uid() and auth.uid() in (from_id, to_id)
    and public.is_trip_member(trip_id) and not (select public.is_suspended())
  );
drop policy if exists "people undo their own settlements" on public.trip_settlements;
create policy "people undo their own settlements" on public.trip_settlements for delete
  to authenticated using (auth.uid() in (from_id, to_id) and public.is_trip_member(trip_id));
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_settlements'
  ) then
    alter publication supabase_realtime add table public.trip_settlements;
  end if;
end $$;

-- ── 9) Reporting a published trip ─────────────────────────────────────────
alter table public.user_reports drop constraint if exists user_reports_content_kind_check;
alter table public.user_reports add constraint user_reports_content_kind_check
  check (content_kind in (
    'post', 'trip_message', 'check_in_comment', 'place_rating', 'guide_review', 'community_message', 'published_trip'
  ));

create or replace function public.admin_unpublish_trip(_trip_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_role(array['owner', 'mod']) then
    raise exception 'not_allowed';
  end if;
  update public.trips set is_published = false where id = _trip_id;
end;
$$;
revoke all on function public.admin_unpublish_trip(uuid) from public, anon;
grant execute on function public.admin_unpublish_trip(uuid) to authenticated;

-- ── 10) Staff see counts, not private trips and chats ─────────────────────
create or replace function public.admin_trip_stats()
returns table (id uuid, owner_id uuid, destination text, created_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select t.id, t.owner_id, t.destination, t.created_at from public.trips t where public.is_admin();
$$;
revoke all on function public.admin_trip_stats() from public, anon;
grant execute on function public.admin_trip_stats() to authenticated;
drop policy if exists "admins read all trips" on public.trips;
drop policy if exists "admins read all guide messages" on public.guide_messages;

-- ── 11) «حدّث التطبيق» ────────────────────────────────────────────────────
create table if not exists public.app_update_notice (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  min_version text not null default '1.0.2' check (min_version ~ '^[0-9]{1,3}(\.[0-9]{1,3}){1,2}$'),
  message text not null default 'حدّث التطبيق عشان تشوف الجديد.' check (length(btrim(message)) between 1 and 160),
  updated_at timestamptz not null default now()
);
insert into public.app_update_notice (id) values (true) on conflict do nothing;
alter table public.app_update_notice enable row level security;
revoke all on public.app_update_notice from anon, authenticated;
grant select on public.app_update_notice to anon, authenticated;
grant update (enabled, min_version, message, updated_at) on public.app_update_notice to authenticated;
drop policy if exists "update notice readable by everyone" on public.app_update_notice;
create policy "update notice readable by everyone" on public.app_update_notice for select to anon, authenticated using (true);
drop policy if exists "owner edits the update notice" on public.app_update_notice;
create policy "owner edits the update notice" on public.app_update_notice for update
  to authenticated
  using (public.admin_has_role(array['owner'])) with check (public.admin_has_role(array['owner']));

-- ── 12) Jeddah's best months were its hottest ─────────────────────────────
update public.destinations set best_months = array[11, 12, 1, 2, 3, 4]
  where id = 'jeddah' and best_months @> array[7, 8, 9]::int[] and cardinality(best_months) = 3;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة",
  case when has_table_privilege(current_user, 'auth.users', 'update') then 'نعم' else 'لا' end as "إيقاف الدخول يشتغل";
