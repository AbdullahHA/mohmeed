-- يلا نسافر: January. No new app version needed: works with every version in use.
-- Safe to run more than once. Run after 0093.

-- ── 1) Two-step login counts on the server too ────────────────────────────
-- Whoever turned on two-step login is staff only in a session that passed the
-- code. Without it the account is an ordinary traveler. Accounts that never
-- turned it on work as before.
--
-- Lost phone: add the saved key to an authenticator on the new phone. No saved
-- key: in Supabase, Authentication > Users > the account > Remove MFA factors,
-- then sign in with the password and turn two-step login on again.
create or replace function public.session_is_confirmed()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'
    );
$$;
revoke all on function public.session_is_confirmed() from public, anon, authenticated;
-- Every staff rule depends on it: if it can't run here, stop before changing them.
select public.session_is_confirmed();

-- The three questions every staff rule asks. Same as before, plus the above.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select p.is_admin and public.session_is_confirmed() from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

create or replace function public.admin_has_role(required_roles text[])
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select p.is_admin and coalesce(p.admin_role, 'owner') = any(required_roles) and public.session_is_confirmed()
     from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

create or replace function public.is_owner_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$ select public.admin_has_role(array['owner']); $$;

-- ── 2) Reported content hides itself ──────────────────────────────────────
-- Three different people report the same thing: it disappears for everyone but
-- its writer and the moderators, until a moderator decides.
create table if not exists public.hidden_content (
  content_kind text not null,
  content_id text not null,
  -- Empty once the writer's account is gone. A review stays after its writer.
  reported_user_id uuid references public.profiles (id) on delete set null,
  reports integer not null,
  hidden_at timestamptz not null default now(),
  decision text check (decision in ('restored', 'removed')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  primary key (content_kind, content_id)
);
alter table public.hidden_content enable row level security;

-- Everything else goes with its writer's account, and so does its row here.
create or replace function public.forget_hidden_content()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.hidden_content where content_kind = new.content_kind and content_id = new.content_id;
  return null;
end;
$$;
revoke all on function public.forget_hidden_content() from public, anon, authenticated;
drop trigger if exists trg_forget_hidden_content on public.hidden_content;
create trigger trg_forget_hidden_content after update of reported_user_id on public.hidden_content
  for each row when (new.reported_user_id is null and new.content_kind <> 'guide_review')
  execute function public.forget_hidden_content();

revoke all on public.hidden_content from anon, authenticated;
grant select on public.hidden_content to authenticated;
drop policy if exists "moderators read hidden content" on public.hidden_content;
create policy "moderators read hidden content" on public.hidden_content for select
  to authenticated using ((select public.admin_has_role(array['owner', 'mod', 'support'])));

-- What the caller should not be shown. The writer still sees their own.
create or replace function public.hidden_content_ids(_kind text)
returns setof uuid
language sql
stable
security definer set search_path = public
as $$
  select h.content_id::uuid from public.hidden_content h
  where h.content_kind = _kind
    and h.decision is distinct from 'restored'
    and (h.reported_user_id = auth.uid()) is not true
    and not public.admin_has_role(array['owner', 'mod', 'support']);
$$;
revoke all on function public.hidden_content_ids(text) from public, anon;
grant execute on function public.hidden_content_ids(text) to authenticated;

-- "restrictive": on top of each table's own rules.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('travel_posts', 'post'),
      ('trip_messages', 'trip_message'),
      ('check_in_comments', 'check_in_comment'),
      ('place_quick_ratings', 'place_rating'),
      ('guide_reviews', 'guide_review'),
      ('community_messages', 'community_message')
    ) as x (tab, kind)
  loop
    execute format('drop policy if exists "not hidden by reports" on public.%I', t.tab);
    execute format(
      'create policy "not hidden by reports" on public.%I as restrictive for select to authenticated using (id not in (select public.hidden_content_ids(%L)))',
      t.tab, t.kind);
  end loop;
end $$;

-- Hides one thing if enough people reported it. Counts one report per person,
-- and leaves out: suspended accounts, accounts under three days old, and
-- anyone its writer had already blocked. Staff content is for people to judge.
-- After a moderator brings something back, only new people count.
create or replace function public.hide_if_reported(_kind text, _id text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  item uuid;
  writer uuid;
  last record;
  people integer;
begin
  if (_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') is not true then return; end if;
  item := _id::uuid;
  writer := case _kind
    when 'post' then (select x.user_id from public.travel_posts x where x.id = item)
    when 'trip_message' then (select x.from_id from public.trip_messages x where x.id = item)
    when 'check_in_comment' then (select x.user_id from public.check_in_comments x where x.id = item)
    when 'place_rating' then (select x.user_id from public.place_quick_ratings x where x.id = item)
    when 'guide_review' then (select x.tourist_user_id from public.guide_reviews x where x.id = item)
    when 'community_message' then (select x.from_id from public.community_messages x where x.id = item)
    when 'published_trip' then (select x.owner_id from public.trips x where x.id = item)
  end;
  if writer is null or exists (select 1 from public.profiles p where p.id = writer and p.is_admin) then
    return;
  end if;

  -- Reports of the same thing wait for each other, so none is missed.
  perform pg_advisory_xact_lock(hashtextextended(_kind || ':' || item, 0));
  select h.decision, h.decided_at into last
  from public.hidden_content h where h.content_kind = _kind and h.content_id = item::text;
  if last.decision = 'removed' then return; end if;

  with all_reports as (
    select r.reporter_id, r.created_at from public.user_reports r
    where r.content_kind = _kind and r.content_id = item::text and r.reported_user_id = writer
    union all
    select r.reporter_id, r.created_at from public.community_reports r
    where _kind = 'community_message' and r.reported_message_id = item
  ),
  first_reports as (
    select a.reporter_id, min(a.created_at) as created_at from all_reports a group by a.reporter_id
  )
  select count(*) into people
  from first_reports r
  join auth.users u on u.id = r.reporter_id
  where r.reporter_id <> writer
    and u.created_at <= r.created_at - interval '3 days'
    and (last.decided_at is null or r.created_at > last.decided_at)
    and not exists (select 1 from public.suspended_users s where s.profile_id = r.reporter_id)
    and not exists (
      select 1 from public.blocked_users b
      where b.blocker_id = writer and b.blocked_id = r.reporter_id and b.created_at < r.created_at
    );
  if people < 3 then return; end if;

  insert into public.hidden_content as h (content_kind, content_id, reported_user_id, reports)
  values (_kind, item::text, writer, people)
  on conflict (content_kind, content_id) do update set
    reports = excluded.reports,
    hidden_at = case when h.decision is null then h.hidden_at else now() end,
    decision = null, decided_by = null, decided_at = null;
end;
$$;
revoke all on function public.hide_if_reported(text, text) from public, anon, authenticated;

create or replace function public.check_reported_content()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_table_name = 'community_reports' then
    perform public.hide_if_reported('community_message', new.reported_message_id::text);
  else
    perform public.hide_if_reported(new.content_kind, new.content_id);
  end if;
  return null;
exception when others then
  -- The report itself always gets through.
  raise warning 'reported content not checked: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.check_reported_content() from public, anon, authenticated;
drop trigger if exists trg_check_reported_content on public.user_reports;
create trigger trg_check_reported_content after insert on public.user_reports
  for each row when (new.content_kind is not null and new.content_id is not null)
  execute function public.check_reported_content();
drop trigger if exists trg_check_reported_content on public.community_reports;
create trigger trg_check_reported_content after insert on public.community_reports
  for each row when (new.reported_message_id is not null)
  execute function public.check_reported_content();
create index if not exists community_reports_message_idx on public.community_reports (reported_message_id);

-- Same as before, plus: the time of a report is the server's.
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
    new.created_at := now();
    perform public.limit_action('report', 20, interval '1 day');
  end if;
  return new;
end;
$$;

-- 'restored' shows it again, 'removed' keeps it hidden for good. Writes its own
-- line in the activity log, so the dashboard doesn't add another.
create or replace function public.review_hidden_content(_kind text, _id text, _decision text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  was record;
begin
  if not public.admin_has_role(array['owner', 'mod']) then
    raise exception 'not_allowed';
  end if;
  if (_decision in ('restored', 'removed')) is not true then
    raise exception 'invalid_decision';
  end if;
  select h.decision, coalesce(p.name, 'حساب محذوف') as name into was
  from public.hidden_content h left join public.profiles p on p.id = h.reported_user_id
  where h.content_kind = _kind and h.content_id = _id for update of h;
  if not found then
    raise exception 'not_found';
  end if;
  if was.decision = _decision then return; end if;

  update public.hidden_content
  set decision = _decision, decided_by = auth.uid(), decided_at = now()
  where content_kind = _kind and content_id = _id;
  insert into public.admin_audit_log (actor_id, type, action, target, diff, note)
  values (
    auth.uid(), 'mod',
    case _decision when 'restored' then 'إرجاع محتوى مخفي' else 'إبقاء محتوى مخفي' end,
    was.name,
    jsonb_build_object('decision', jsonb_build_object('before', was.decision, 'after', _decision)),
    _kind || ' ' || _id
  );
end;
$$;
revoke all on function public.review_hidden_content(text, text, text) from public, anon;
grant execute on function public.review_hidden_content(text, text, text) to authenticated;

-- The three readers that don't go through the tables' own rules. Same as
-- before, plus the line about hidden content.
create or replace function public.community_preview(_community_id text)
returns table (id uuid, first_name text, body text, sent_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select m.id, split_part(btrim(coalesce(p.name, 'عضو')), ' ', 1), left(m.text, 200), m.at
  from public.community_messages m
  left join public.profiles p on p.id = m.from_id
  where auth.uid() is not null
    and m.community_id = _community_id
    and m.id not in (select public.hidden_content_ids('community_message'))
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = m.from_id)
         or (b.blocker_id = m.from_id and b.blocked_id = auth.uid())
    )
  order by m.at desc
  limit 5;
$$;

create or replace function public.list_published_trips(_owner_id uuid default null)
returns table (id uuid, title text, destination text, cover_image_url text, owner_id uuid, owner_name text)
language sql
stable
security definer set search_path = public
as $$
  select t.id, t.title, t.destination, t.cover_image_url, t.owner_id, p.name
  from public.trips t
  join public.profiles p on p.id = t.owner_id
  where t.is_published
    and t.id not in (select public.hidden_content_ids('published_trip'))
    and case
      when _owner_id is null then t.owner_id is distinct from auth.uid()
      else t.owner_id = _owner_id
    end
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = t.owner_id)
         or (b.blocker_id = t.owner_id and b.blocked_id = auth.uid())
    )
  order by t.created_at desc
  limit 50;
$$;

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
    and t.id not in (select public.hidden_content_ids('published_trip'))
    and not public.blocked_with_me(t.owner_id);
$$;

-- ── 3) Is سند answering? ──────────────────────────────────────────────────
-- The guide-chat function adds a row for every answer, with nobody's name on
-- it. No numbers come out of here: only the four words the outage watch needs.
create index if not exists api_call_log_endpoint_idx on public.api_call_log (endpoint, created_at desc);

create or replace function public.guide_health()
returns table (ok boolean, last_answer_at timestamptz, near_limit boolean, recent_failures boolean)
language sql
stable
security definer set search_path = public
as $$
  with last_two as (
    select l.endpoint from public.api_call_log l
    where l.profile_id is null and l.endpoint in ('guide-chat-answered', 'guide-chat-failed')
    order by l.created_at desc, l.id desc
    limit 2
  )
  select
    -- One failure can be bad luck. Two in a row is an outage until he answers.
    (select count(*) from last_two where endpoint = 'guide-chat-failed') < 2,
    (select max(l.created_at) from public.api_call_log l
     where l.profile_id is null and l.endpoint = 'guide-chat-answered'),
    -- 80% of the app's 500 questions a day (guide-chat).
    (select count(*) from public.api_call_log l
     where l.endpoint = 'guide-chat-question' and l.created_at > now() - interval '1 day') >= 400,
    (select count(*) from public.api_call_log l
     where l.profile_id is null and l.endpoint = 'guide-chat-failed' and l.created_at > now() - interval '6 hours') >= 3;
$$;
revoke all on function public.guide_health() from public;
grant execute on function public.guide_health() to anon, authenticated;

-- ── 4) Correct numbers, without the team ──────────────────────────────────
-- For the pages that count rows themselves: whose rows to leave out.
create or replace function public.admin_staff_ids()
returns setof uuid
language sql
stable
security definer set search_path = public
as $$ select p.id from public.profiles p where p.is_admin and public.is_admin(); $$;
revoke all on function public.admin_staff_ids() from public, anon;
grant execute on function public.admin_staff_ids() to authenticated;

-- Same shape as before (0092).
-- Invited: a trip whose invite was sent. Joined: after that, someone who was
-- not already in it joined with the code. Returned: opened the app, a week or
-- more after signing up.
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
  with staff as (
    select p.id from public.profiles p where p.is_admin
  ),
  real_trips as (
    select t.id, t.owner_id from public.trips t where t.owner_id not in (select id from staff)
  ),
  shares as (
    select e.props ->> 'tripId' as trip, min(e.created_at) as first_at
    from public.analytics_events e
    where e.name = 'trip_shared' and (e.profile_id is null or e.profile_id not in (select id from staff))
    group by 1
  ),
  invited as (
    select t.id, t.owner_id, s.first_at from shares s join real_trips t on t.id::text = s.trip
  ),
  joins as (
    select e.props ->> 'tripId' as trip, e.profile_id, e.created_at
    from public.analytics_events e
    where e.name = 'trip_joined' and (e.profile_id is null or e.profile_id not in (select id from staff))
  ),
  joined as (
    select distinct i.id
    from invited i
    join joins j on j.trip = i.id::text and j.created_at >= i.first_at and j.profile_id is distinct from i.owner_id
    where not exists (
      select 1 from public.trip_members m
      where m.trip_id = i.id and m.profile_id = j.profile_id and m.joined_at < j.created_at - interval '1 minute'
    )
  ),
  old_enough as (
    select p.id, p.created_at from public.profiles p
    where not p.is_admin and p.created_at <= now() - interval '7 days'
  )
  select
    (select count(*) from invited),
    (select count(*) from joined),
    (select count(*) from real_trips),
    (select count(*) from real_trips t where exists (
      select 1 from public.trip_members m
      where m.trip_id = t.id and m.profile_id <> t.owner_id and m.profile_id not in (select id from staff)
    )),
    (select count(*) from old_enough),
    (select count(*) from old_enough p where exists (
      select 1 from public.analytics_events e
      where e.profile_id = p.id and e.name = 'app_opened' and e.created_at >= p.created_at + interval '7 days'
    ))
  where public.is_admin();
$$;

-- The same "opened the app again", after 7 and after 30 days.
create or replace function public.admin_retention()
returns table (eligible_d7 bigint, returned_d7 bigint, eligible_d30 bigint, returned_d30 bigint)
language sql
stable
security definer set search_path = public
as $$
  with people as (
    select p.id, p.created_at,
      (select max(e.created_at) from public.analytics_events e
       where e.profile_id = p.id and e.name = 'app_opened') as last_open
    from public.profiles p
    where not p.is_admin and p.created_at <= now() - interval '7 days'
  )
  select
    count(*),
    count(*) filter (where last_open >= created_at + interval '7 days'),
    count(*) filter (where created_at <= now() - interval '30 days'),
    count(*) filter (where created_at <= now() - interval '30 days' and last_open >= created_at + interval '30 days')
  from people
  having public.is_admin();
$$;
revoke all on function public.admin_retention() from public, anon;
grant execute on function public.admin_retention() to authenticated;

-- For the last 20 notifications sent from the dashboard: how many people it
-- reached and how many opened it. People, not phones: recipient_count in the
-- log counts phones, and the team's too.
create or replace function public.admin_notification_reach()
returns table (log_id uuid, people bigint, opened bigint)
language sql
stable
security definer set search_path = public
as $$
  with sent as (
    select l.id, l.title, l.body, l.sent_at,
      lag(l.sent_at) over (partition by l.title, l.body order by l.sent_at) as previous_at
    from public.notifications_log l
  ),
  recent as (
    select * from sent order by sent_at desc limit 20
  )
  select r.id,
    count(distinct d.profile_id) filter (where d.delivered_at is not null),
    count(distinct d.profile_id) filter (where d.opened_at is not null)
  from recent r
  left join public.notification_deliveries d
    on d.title = r.title and d.body = r.body
    and d.sent_at <= r.sent_at
    and d.sent_at > greatest(r.sent_at - interval '1 hour', coalesce(r.previous_at, '-infinity'))
    and not exists (select 1 from public.profiles p where p.id = d.profile_id and p.is_admin)
  where public.is_admin()
  group by r.id;
$$;
revoke all on function public.admin_notification_reach() from public, anon;
grant execute on function public.admin_notification_reach() to authenticated;

-- ── 5) A guide's stars and the unread counts leave out what is hidden ──────
create or replace function public.guide_rating(_guide_id uuid)
returns table (average numeric, reviews integer)
language sql
stable
security definer set search_path = public
as $$
  select coalesce(round(avg(r.rating)::numeric, 1), 0), count(*)::integer
  from public.guide_reviews r
  where r.guide_id = _guide_id
    and not exists (
      select 1 from public.hidden_content h
      where h.content_kind = 'guide_review' and h.content_id = r.id::text
        and h.decision is distinct from 'restored'
    );
$$;
revoke all on function public.guide_rating(uuid) from public, anon, authenticated;

create or replace function public.refresh_guide_rating()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op <> 'INSERT' then
    update public.tour_guides g set (rating_avg, rating_count) = (select x.average, x.reviews from public.guide_rating(g.id) x)
    where g.id = old.guide_id;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.guide_id is distinct from new.guide_id) then
    update public.tour_guides g set (rating_avg, rating_count) = (select x.average, x.reviews from public.guide_rating(g.id) x)
    where g.id = new.guide_id;
  end if;
  return null;
end;
$$;

create or replace function public.refresh_rating_after_hiding()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.tour_guides g set (rating_avg, rating_count) = (select x.average, x.reviews from public.guide_rating(g.id) x)
  where g.id = (select r.guide_id from public.guide_reviews r where r.id::text = new.content_id);
  return null;
end;
$$;
revoke all on function public.refresh_rating_after_hiding() from public, anon, authenticated;
drop trigger if exists trg_refresh_rating_after_hiding on public.hidden_content;
create trigger trg_refresh_rating_after_hiding after insert or update of decision on public.hidden_content
  for each row when (new.content_kind = 'guide_review')
  execute function public.refresh_rating_after_hiding();

-- Same as before, but the stars always come from the reviews themselves.
create or replace function public.guard_tour_guide_write()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  -- Staff, the server, and updates the database makes to someone else's row.
  if tg_op = 'UPDATE' and (auth.role() = 'service_role' or public.is_admin() or old.auth_user_id is distinct from auth.uid()) then
    return new;
  end if;
  if tg_op = 'INSERT' and (auth.role() = 'service_role' or public.is_admin()) then
    return new;
  end if;

  -- An application always starts as a fresh one.
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.auth_user_id := null;
    new.login_email := null;
    new.submitted_at := now();
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.rating_avg := 0;
    new.rating_count := 0;
    return new;
  end if;

  -- Guides change their own bio, specialties, price and photo, nothing else.
  new.full_name := old.full_name;
  new.languages := old.languages;
  new.destination_id := old.destination_id;
  new.status := old.status;
  new.auth_user_id := old.auth_user_id;
  new.login_email := old.login_email;
  new.submitted_at := old.submitted_at;
  new.reviewed_at := old.reviewed_at;
  new.reviewed_by := old.reviewed_by;
  select x.average, x.reviews into new.rating_avg, new.rating_count from public.guide_rating(old.id) x;
  return new;
end;
$$;

create or replace function public.trip_unread_counts()
returns table (trip_id uuid, unread integer)
language sql
stable
security definer set search_path = public
as $$
  select x.id, (
    select count(*)::int from (
      select 1 from public.trip_messages m
      where m.trip_id = x.id and m.from_id <> auth.uid() and m.at > coalesce(r.read_at, x.since)
        and m.id not in (select public.hidden_content_ids('trip_message'))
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

-- ── 5) Invite codes ───────────────────────────────────────────────────────
-- Whoever has the full code gets in. Wrong codes are counted by the hour: for
-- the connection they came from, for the network around it, and for the whole
-- app. The apps and the website notice nothing.
create schema if not exists code_guard;
revoke all on schema code_guard from public, anon, authenticated;

-- The counts are sequences: a sequence keeps counting whatever happens to the
-- request around it. Connections share 512 of them and networks 128, so no
-- list of who asked exists anywhere.
do $$
begin
  for i in 0..511 loop
    execute format('create sequence if not exists code_guard.near_%s', i);
  end loop;
  for i in 0..127 loop
    execute format('create sequence if not exists code_guard.far_%s', i);
  end loop;
  create sequence if not exists code_guard.app_0;
end $$;
revoke all on all sequences in schema code_guard from public, anon, authenticated;

create table if not exists code_guard.salt (
  only_row boolean primary key default true check (only_row),
  value text not null default gen_random_uuid()::text || gen_random_uuid()::text
);
alter table code_guard.salt enable row level security;
revoke all on code_guard.salt from public, anon, authenticated;
insert into code_guard.salt default values on conflict do nothing;

-- A mark for the visitor's connection, or for the network around it (_far). It
-- changes every day and can't be turned back into an address. The address is
-- the one Cloudflare reports. Requests without it share one mark, "far" only.
create or replace function public.visitor_mark(_far boolean)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  address inet;
begin
  begin
    address := (nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip')::inet;
  exception when others then
    address := null;
  end;
  if address is null and not _far then return null; end if;
  return case when _far then 'far:' else 'near:' end || encode(sha256(convert_to(
    coalesce(network(set_masklen(address, case
      when family(address) = 4 then case when _far then 24 else 32 end
      else case when _far then 48 else 64 end
    end))::text, 'unknown')
    || '|' || current_date || '|' || (select s.value from code_guard.salt s), 'UTF8')), 'hex');
end;
$$;
revoke all on function public.visitor_mark(boolean) from public, anon, authenticated;

-- The count a mark belongs to.
create or replace function public.code_counter(_mark text)
returns regclass
language sql
stable
set search_path = public
as $$
  select case
    when _mark is null then null
    when _mark = 'app' then 'code_guard.app_0'::regclass
    else format('code_guard.%s_%s', split_part(_mark, ':', 1),
      ('x' || left(split_part(_mark, ':', 2), 7))::bit(28)::integer % case when _mark like 'near:%' then 512 else 128 end
    )::regclass
  end;
$$;
revoke all on function public.code_counter(text) from public, anon, authenticated;

-- Wrong codes in this hour. A count holds the hour and the number together, so
-- a new hour starts from zero by itself.
create or replace function public.wrong_codes(_mark text)
returns bigint
language sql
volatile
security definer set search_path = public
as $$
  select case when c.value / 1000000 = extract(epoch from now())::bigint / 3600 then c.value % 1000000 else 0 end
  from (select coalesce(pg_sequence_last_value(public.code_counter(_mark)), 0) as value) c;
$$;
revoke all on function public.wrong_codes(text) from public, anon, authenticated;

-- Asked before looking at any code. Codes are only answered to a request that
-- may write, and the answer to any other is the same whatever the code is.
-- 60 wrong codes an hour for a connection and 300 for its network. After 3000
-- in the whole app, 3 and 15 until the hour is over: a right code still opens.
create or replace function public.code_allowed()
returns boolean
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  busy boolean;
begin
  if current_setting('transaction_read_only') = 'on' then
    raise exception 'not_allowed';
  end if;
  busy := public.wrong_codes('app') >= 3000;
  return public.wrong_codes(public.visitor_mark(false)) < case when busy then 3 else 60 end
    and public.wrong_codes(public.visitor_mark(true)) < case when busy then 15 else 300 end;
end;
$$;
revoke all on function public.code_allowed() from public, anon, authenticated;

create or replace function public.count_wrong_code()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  this_hour bigint := extract(epoch from now())::bigint / 3600;
  counter regclass;
begin
  foreach counter in array array[
    public.code_counter(public.visitor_mark(false)), public.code_counter(public.visitor_mark(true)), public.code_counter('app')
  ] loop
    if counter is not null and nextval(counter) / 1000000 <> this_hour then
      perform setval(counter, this_hour * 1000000 + 1);
    end if;
  end loop;
end;
$$;
revoke all on function public.count_wrong_code() from public, anon, authenticated;

-- Same as before, plus the above. Joining by code goes through here too.
create or replace function public.trip_id_for_code(_code text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  found_id uuid;
begin
  if auth.uid() is null then return null; end if;
  if not public.code_allowed() or (
    select count(*) from public.api_call_log l
    where l.profile_id = auth.uid() and l.endpoint = 'wrong-trip-code' and l.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'too_many_codes';
  end if;
  select t.id into found_id from public.trips t
    where upper(t.share_code) = upper(btrim(_code)) and not public.blocked_with_me(t.owner_id);
  if found_id is null then
    insert into public.api_call_log (profile_id, endpoint) values (auth.uid(), 'wrong-trip-code');
    perform public.count_wrong_code();
  end if;
  return found_id;
end;
$$;
revoke all on function public.trip_id_for_code(text) from public, anon, authenticated;

-- Same as before, and a guest's wrong codes count too. The invite page on the
-- website goes through here.
create or replace function public.preview_trip_by_code(_code text)
returns table (
  trip_id uuid, title text, destination text, cover_image_url text, start_date text, end_date text,
  owner_name text, member_names text[], member_count integer, itinerary_count integer, already_member boolean
)
language plpgsql
security definer set search_path = public
as $$
declare
  guest boolean := auth.uid() is null;
  _trip_id uuid;
begin
  if guest then
    if not public.code_allowed() then
      raise exception 'too_many_codes';
    end if;
    -- Only full codes, so short guesses never open anything.
    select t.id into _trip_id from public.trips t
      where length(btrim(_code)) >= 8 and upper(t.share_code) = upper(btrim(_code));
    if _trip_id is null then
      perform public.count_wrong_code();
    end if;
  else
    _trip_id := public.trip_id_for_code(_code);
  end if;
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
    case when guest then array[]::text[]
      else coalesce(array_agg(p.name order by tm.joined_at) filter (where p.name is not null), array[]::text[]) end,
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

-- ── What was reported before today ────────────────────────────────────────
select public.hide_if_reported(x.kind, x.id) from (
  select r.content_kind as kind, r.content_id as id from public.user_reports r where r.content_kind is not null
  union
  select 'community_message', r.reported_message_id::text from public.community_reports r where r.reported_message_id is not null
) x;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
