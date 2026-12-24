-- يلا نسافر: the database side of app 1.0.3, second batch
-- Works with 1.0.1 and 1.0.2 too. Safe to run more than once.

-- ── 1) One currency for the whole trip ────────────────────────────────────
-- Empty means nobody has chosen yet. The trip's own rules cover it: whoever
-- may edit the trip may change it, and its members read it.
alter table public.trips add column if not exists currency text;
alter table public.trips drop constraint if exists trips_currency_check;
alter table public.trips add constraint trips_currency_check check (currency ~ '^[A-Z]{3}$');

-- ── 2) Hiding a city instead of deleting it ───────────────────────────────
-- A hidden city and its places stop showing in the app. Staff still see them.
-- Stamps, favourites and trips are not touched.
alter table public.destinations add column if not exists is_hidden boolean not null default false;

-- Ids only. The rule on places needs it, and the app can use it to leave out
-- the cities that ship inside the app itself.
create or replace function public.hidden_destinations()
returns setof text
language sql
stable
security definer set search_path = public
as $$ select d.id from public.destinations d where d.is_hidden; $$;
revoke all on function public.hidden_destinations() from public;
grant execute on function public.hidden_destinations() to anon, authenticated;

-- Guests read cities too, so they need to be able to ask.
grant execute on function public.is_admin() to anon, authenticated;

drop policy if exists "destinations are public" on public.destinations;
create policy "destinations are public" on public.destinations for select
  using (not is_hidden or (select public.is_admin()));

drop policy if exists "places are public" on public.places;
create policy "places are public" on public.places for select
  using (
    (visible_to_all or id in (select public.my_opened_places()))
    and (destination_id not in (select public.hidden_destinations()) or (select public.is_admin()))
  );

-- Same staff as before. The role is looked up once, not once per row.
drop policy if exists "admins manage destinations" on public.destinations;
create policy "admins manage destinations" on public.destinations for all
  to authenticated
  using ((select public.admin_has_role(array['owner', 'editor', 'mod'])))
  with check ((select public.admin_has_role(array['owner', 'editor', 'mod'])));
drop policy if exists "admins manage places" on public.places;
create policy "admins manage places" on public.places for all
  to authenticated
  using ((select public.admin_has_role(array['owner', 'editor', 'mod'])))
  with check ((select public.admin_has_role(array['owner', 'editor', 'mod'])));

-- Same as before, plus the hidden cities.
create or replace function public.open_shared_place(_id text)
returns setof public.places
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() and exists (
    select 1 from public.places p join public.destinations d on d.id = p.destination_id
    where p.id = _id and d.is_hidden
  ) then
    return;
  end if;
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

-- ── 3) New dates, and the schedule moves with them ────────────────────────
-- Runs with the caller's own rights, so only whoever may edit the trip's dates
-- can use it. Changing the row once also sends the "dates changed" alert once.
-- The same request arriving twice (weak connection) moves nothing the second
-- time. Returns how many schedule items moved.
create or replace function public.shift_trip_schedule(_trip_id uuid, _start_date text, _end_date text, _days integer)
returns integer
language plpgsql
set search_path = public
as $$
declare
  is_day constant text := '^\d{4}-\d{2}-\d{2}$';
  weekdays constant text[] := array['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  before record;
  moved integer;
begin
  if (_start_date ~ is_day and _end_date ~ is_day) is not true
    or _start_date::date > _end_date::date
    or (_days between -3660 and 3660) is not true
  then
    raise exception 'invalid_dates';
  end if;

  select t.start_date, t.end_date into before from public.trips t where t.id = _trip_id for update;
  if not found then
    raise exception 'not_allowed';
  end if;
  if before.start_date = _start_date and before.end_date = _end_date then
    return 0;
  end if;

  update public.trips set start_date = _start_date, end_date = _end_date, dates_mode = 'exact' where id = _trip_id;
  if _days = 0 then
    return 0;
  end if;

  -- "day" is the written name of the day. It follows the date only when it was
  -- the name of that date; anything else the person wrote stays.
  update public.itinerary_items i set
    item_date = i.item_date + _days,
    day = case
      when i.day = i.item_date::text then (i.item_date + _days)::text
      when i.day = weekdays[extract(dow from i.item_date)::int + 1] then weekdays[extract(dow from i.item_date + _days)::int + 1]
      else i.day
    end
  where i.trip_id = _trip_id and i.item_date is not null;
  get diagnostics moved = row_count;
  return moved;
end;
$$;
revoke all on function public.shift_trip_schedule(uuid, text, text, integer) from public, anon;
grant execute on function public.shift_trip_schedule(uuid, text, text, integer) to authenticated;

-- ── 4) The invite page on the website ─────────────────────────────────────
-- What an invited person needs to decide, with the full code only, and through
-- the same checks as the app's own preview. "members" includes the organizer.
create index if not exists trips_share_code_upper_idx on public.trips (upper(share_code));

create or replace function public.invite_page(_code text)
returns table (
  title text,
  destination text,
  cover_image_url text,
  start_date text,
  end_date text,
  inviter_first_name text,
  members integer
)
language sql
security definer set search_path = public
as $$
  select
    v.title, v.destination, v.cover_image_url, v.start_date, v.end_date,
    coalesce(nullif(split_part(btrim(v.owner_name), ' ', 1), ''), 'مسافر'),
    (select count(*) from (
      select m.profile_id from public.trip_members m where m.trip_id = t.id
      union
      select t.owner_id
    ) going)::integer
  from public.preview_trip_by_code(_code) v
  join public.trips t on t.id = v.trip_id
  where not exists (select 1 from public.suspended_users s where s.profile_id = t.owner_id);
$$;
revoke all on function public.invite_page(text) from public;
grant execute on function public.invite_page(text) to anon, authenticated;

-- ── 5) Taking someone off the team ────────────────────────────────────────
-- Staff access changes only from the server side, with one exception: the
-- owner taking it away from someone else.
create or replace function public.protect_is_admin()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null
    or (new.is_admin is not distinct from old.is_admin and new.admin_role is not distinct from old.admin_role)
  then
    return new;
  end if;
  if old.is_admin and not new.is_admin and new.admin_role is null
    and old.id <> auth.uid() and public.is_owner_admin()
  then
    return new;
  end if;
  new.is_admin := old.is_admin;
  new.admin_role := old.admin_role;
  return new;
end;
$$;

-- The account stays as a normal traveler's account. Writes its own line in the
-- activity log, so the dashboard doesn't add another.
create or replace function public.remove_staff_member(_user_id uuid)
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
  if _user_id = auth.uid() then
    raise exception 'cannot_remove_yourself';
  end if;
  -- One removal at a time, so two owners can't remove each other together.
  perform 1 from public.profiles p where p.is_admin order by p.id for update;
  if not public.is_owner_admin() then
    raise exception 'not_allowed';
  end if;

  select p.name, coalesce(p.admin_role, 'owner') as role into member
  from public.profiles p where p.id = _user_id and p.is_admin;
  if not found then
    raise exception 'not_staff';
  end if;
  if member.role = 'owner' and not exists (
    select 1 from public.profiles p
    where p.is_admin and coalesce(p.admin_role, 'owner') = 'owner' and p.id <> _user_id
  ) then
    raise exception 'cannot_remove_last_owner';
  end if;

  update public.profiles set is_admin = false, admin_role = null where id = _user_id;
  insert into public.admin_audit_log (actor_id, type, action, target, diff)
  values (
    auth.uid(), 'security', 'إزالة عضو من الفريق', member.name,
    jsonb_build_object('admin_role', jsonb_build_object('before', member.role, 'after', null))
  );
end;
$$;
revoke all on function public.remove_staff_member(uuid) from public, anon;
grant execute on function public.remove_staff_member(uuid) to authenticated;

-- ── 6) Staff see what their job needs ─────────────────────────────────────
-- Usage events count what happened. An invite code has no place in them, from
-- any version of the app.
create or replace function public.drop_invite_code()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.props := new.props - 'code';
  return new;
end;
$$;
revoke all on function public.drop_invite_code() from public, anon, authenticated;
drop trigger if exists trg_drop_invite_code on public.analytics_events;
create trigger trg_drop_invite_code before insert or update on public.analytics_events
  for each row when (jsonb_typeof(new.props) = 'object' and new.props ? 'code')
  execute function public.drop_invite_code();
update public.analytics_events set props = props - 'code'
  where jsonb_typeof(props) = 'object' and props ? 'code';

-- A private check-in is its owner's alone.
drop policy if exists "admins read all check-ins" on public.check_ins;
create policy "admins read all check-ins" on public.check_ins for select
  to authenticated using (not is_private and (select public.is_admin()));

-- A reported comment can still be reviewed, wherever it was written.
drop policy if exists "staff read reported check-in comments" on public.check_in_comments;
create policy "staff read reported check-in comments" on public.check_in_comments for select
  to authenticated
  using (
    (select public.admin_has_role(array['owner', 'mod', 'support']))
    and exists (
      select 1 from public.user_reports r
      where r.content_kind = 'check_in_comment'
        and r.content_id = check_in_comments.id::text
        and r.reported_user_id = check_in_comments.user_id
    )
  );

-- A traveler's chat with a guide opens to staff only when one of the two
-- reported the other from that chat, and only for reading.
create or replace function public.reported_guide_conversations()
returns setof uuid
language sql
stable
security definer set search_path = public
as $$
  select c.id
  from public.user_reports r
  join public.tour_guides g on g.applicant_id in (r.reporter_id, r.reported_user_id)
  join public.tour_guide_conversations c on c.guide_id = g.id
    and c.tourist_user_id in (r.reporter_id, r.reported_user_id)
    and c.tourist_user_id <> g.applicant_id
  where r.reason like 'محادثة مرشد:%'
    and public.admin_has_role(array['owner', 'mod', 'support']);
$$;
revoke all on function public.reported_guide_conversations() from public, anon;
grant execute on function public.reported_guide_conversations() to authenticated;

drop policy if exists "admins manage guide conversations" on public.tour_guide_conversations;
drop policy if exists "staff read reported guide conversations" on public.tour_guide_conversations;
create policy "staff read reported guide conversations" on public.tour_guide_conversations for select
  to authenticated using (id in (select public.reported_guide_conversations()));

drop policy if exists "admins manage guide messages" on public.tour_guide_messages;
drop policy if exists "staff read reported guide messages" on public.tour_guide_messages;
create policy "staff read reported guide messages" on public.tour_guide_messages for select
  to authenticated using (conversation_id in (select public.reported_guide_conversations()));

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
