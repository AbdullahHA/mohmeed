-- 1.0.5: chat, trips, discover, home and profiles. Safe to run more than once,
-- and earlier app versions keep working with it.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Speed: what each trip, chat and list looks its rows up by
-- ---------------------------------------------------------------------------
create index if not exists itinerary_items_trip_idx on public.itinerary_items (trip_id);
create index if not exists budget_items_trip_idx on public.budget_items (trip_id);
create index if not exists trip_checklist_trip_idx on public.trip_checklist (trip_id);
create index if not exists trip_documents_trip_idx on public.trip_documents (trip_id);
create index if not exists trip_members_profile_idx on public.trip_members (profile_id);
create index if not exists trips_owner_idx on public.trips (owner_id);
create index if not exists trips_published_idx on public.trips (created_at desc) where is_published;
create index if not exists follows_following_idx on public.follows (following_id, created_at desc);
create index if not exists follows_follower_idx on public.follows (follower_id, created_at desc);
create index if not exists friendships_friend_idx on public.friendships (friend_id);
create index if not exists blocked_users_blocked_idx on public.blocked_users (blocked_id);
create index if not exists direct_messages_to_idx on public.direct_messages (recipient_id, created_at desc);

-- The trips someone owns or joined, worked out once for a whole query.
create or replace function private.my_trip_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select t.id from public.trips t where t.owner_id = auth.uid()
  union
  select m.trip_id from public.trip_members m where m.profile_id = auth.uid();
$$;
revoke all on function private.my_trip_ids() from public, anon;
grant execute on function private.my_trip_ids() to authenticated;

drop policy if exists "trip members read their trip" on public.trips;
create policy "trip members read their trip" on public.trips for select to authenticated
  using (owner_id = auth.uid() or id in (select private.my_trip_ids()));

-- ---------------------------------------------------------------------------
-- 2. Blocking reaches profiles and follow lists too
-- ---------------------------------------------------------------------------
create or replace function private.blocked_people() returns setof uuid
language sql stable security definer set search_path = public as $$
  select b.blocked_id from public.blocked_users b where b.blocker_id = auth.uid()
  union
  select b.blocker_id from public.blocked_users b where b.blocked_id = auth.uid();
$$;

-- Whoever blocked me, except people I still share a trip with: its expenses and
-- messages need a name. Someone I blocked stays readable, for my blocked list.
create or replace function private.profiles_closed_to_me() returns setof uuid
language sql stable security definer set search_path = public as $$
  select b.blocker_id from public.blocked_users b
  where b.blocked_id = auth.uid()
    and not public.admin_has_role(array['owner', 'mod', 'support', 'editor', 'analyst'])
    and not exists (
      select 1 from private.my_trip_ids() mine(id)
      join public.trips t on t.id = mine.id
      where t.owner_id = b.blocker_id
         or exists (select 1 from public.trip_members m where m.trip_id = t.id and m.profile_id = b.blocker_id)
    );
$$;
revoke all on function private.blocked_people(), private.profiles_closed_to_me() from public, anon;
grant execute on function private.blocked_people(), private.profiles_closed_to_me() to authenticated;

drop policy if exists "profiles are readable by any signed-in user" on public.profiles;
create policy "profiles are readable by any signed-in user" on public.profiles for select to authenticated
  using (id = auth.uid() or id not in (select private.profiles_closed_to_me()));

drop policy if exists "anyone can read the follow graph" on public.follows;
create policy "anyone can read the follow graph" on public.follows for select to authenticated
  using (
    auth.uid() in (follower_id, following_id)
    or (follower_id not in (select private.blocked_people()) and following_id not in (select private.blocked_people()))
  );

create or replace function public.resolve_username_to_id(check_username text) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
  where p.username = check_username
    and not exists (select 1 from public.blocked_users b where b.blocker_id = p.id and b.blocked_id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- 3. What someone without an account sees of a profile
-- ---------------------------------------------------------------------------
drop policy if exists "published trip owners are publicly readable" on public.profiles;

-- Closed for everyone who already has an account; new accounts start open.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'guest_visible'
  ) then
    alter table public.profiles add column guest_visible boolean not null default false;
    alter table public.profiles alter column guest_visible set default true;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. One request for a profile, and follow lists in pages
-- ---------------------------------------------------------------------------
create or replace function public.profile_head(_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  open_visits boolean;
  result jsonb;
begin
  if me is null then return null; end if;
  -- Closed to whoever they blocked, the same as the table itself.
  if _user_id in (select private.profiles_closed_to_me()) then return null; end if;
  open_visits := public.visits_open_to(_user_id, me);
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'username', p.username, 'bio', p.bio, 'interests', p.interests,
    'avatar_url', p.avatar_url, 'cover_url', p.cover_url, 'team_badge', p.team_badge, 'created_at', p.created_at,
    'followers', (select count(*) from public.follows f where f.following_id = p.id),
    'following', (select count(*) from public.follows f where f.follower_id = p.id),
    'i_follow', exists (select 1 from public.follows f where f.follower_id = me and f.following_id = p.id),
    'follows_me', exists (select 1 from public.follows f where f.follower_id = p.id and f.following_id = me),
    'points', public.traveler_points(p.id),
    'visits_open', open_visits,
    'visited', case when open_visits then coalesce((
      select jsonb_agg(jsonb_build_object('destination_id', v.destination_id, 'visited_at', v.visited_at) order by v.visited_at desc)
      from public.visited_stamps v where v.profile_id = p.id
    ), '[]'::jsonb) end,
    'visited_by_hand', case when open_visits then coalesce((
      select jsonb_agg(jsonb_build_object('name', m.name, 'country', m.country, 'kind', m.kind, 'visited_at', m.visited_at) order by m.visited_at desc)
      from public.manual_visited_places m where m.profile_id = p.id
    ), '[]'::jsonb) end,
    'guide_id', (
      select g.id from public.tour_guides g where g.applicant_id = p.id and g.status = 'approved' limit 1
    ),
    'mutual_friends', case when p.id = me then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'avatar_url', x.avatar_url))
      from (
        select q.id, q.name, q.avatar_url from public.profiles q
        where q.id in (select case when f.user_id = me then f.friend_id else f.user_id end from public.friendships f where me in (f.user_id, f.friend_id))
          and q.id in (select case when f.user_id = p.id then f.friend_id else f.user_id end from public.friendships f where p.id in (f.user_id, f.friend_id))
          and q.id not in (select private.blocked_people())
        order by q.name limit 20
      ) x
    ), '[]'::jsonb) end,
    'mutual_communities', case when p.id = me then '[]'::jsonb else coalesce((
      select jsonb_agg(c.name order by c.name) from public.communities c
      where exists (select 1 from public.community_members a where a.community_id = c.id and a.profile_id = me)
        and exists (select 1 from public.community_members b where b.community_id = c.id and b.profile_id = p.id)
    ), '[]'::jsonb) end
  ) into result
  from public.profiles p where p.id = _user_id;
  return result;
end;
$$;
revoke all on function public.profile_head(uuid) from public, anon;
grant execute on function public.profile_head(uuid) to authenticated;

-- My friends first, then the newest.
create or replace function public.follow_list(_user_id uuid, _kind text, _search text default null, _offset integer default 0)
returns table (id uuid, name text, username text, avatar_url text, i_follow boolean, is_friend boolean, total bigint)
language sql stable security definer set search_path = public as $$
  with people as (
    select case when _kind = 'followers' then f.follower_id else f.following_id end as person, f.created_at
    from public.follows f
    where _kind in ('followers', 'following') and auth.uid() is not null
      and (case when _kind = 'followers' then f.following_id else f.follower_id end) = _user_id
      and _user_id not in (select private.profiles_closed_to_me())
  ),
  listed as (
    select p.id, p.name, p.username, p.avatar_url, x.created_at,
      exists (select 1 from public.follows m where m.follower_id = auth.uid() and m.following_id = p.id) as i_follow,
      exists (
        select 1 from public.friendships f
        where (f.user_id = auth.uid() and f.friend_id = p.id) or (f.user_id = p.id and f.friend_id = auth.uid())
      ) as is_friend
    from people x join public.profiles p on p.id = x.person
    where p.id not in (select private.blocked_people())
      and (coalesce(btrim(_search), '') = ''
        or position(lower(btrim(_search)) in lower(p.name)) > 0
        or position(lower(btrim(_search)) in lower(p.username)) > 0)
  )
  select l.id, l.name, l.username, l.avatar_url, l.i_follow, l.is_friend, count(*) over ()
  from listed l
  order by l.is_friend desc, l.created_at desc, l.id
  limit 50 offset greatest(coalesce(_offset, 0), 0);
$$;
revoke all on function public.follow_list(uuid, text, text, integer) from public, anon;
grant execute on function public.follow_list(uuid, text, text, integer) to authenticated;

-- How a guide answers, once there is enough to tell: the usual minutes to a first reply.
create or replace function public.guide_facts(_guide_id uuid)
returns table (reply_minutes integer, conversations integer)
language sql stable security definer set search_path = public as $$
  with answered as (
    select extract(epoch from (
      (select min(r.created_at) from public.tour_guide_messages r where r.conversation_id = c.id and r.sender_type = 'guide')
      - (select min(q.created_at) from public.tour_guide_messages q where q.conversation_id = c.id and q.sender_type = 'tourist')
    )) / 60 as minutes
    from public.tour_guide_conversations c
    where c.guide_id = _guide_id and c.created_at > now() - interval '90 days'
      and exists (select 1 from public.tour_guide_messages q where q.conversation_id = c.id and q.sender_type = 'tourist')
  )
  select case when count(minutes) >= 5 then greatest(1, percentile_cont(0.5) within group (order by minutes))::integer end,
         count(*)::integer
  from answered where minutes is null or minutes >= 0;
$$;

create or replace function public.guide_review_list(_guide_id uuid)
returns table (id uuid, rating smallint, comment text, created_at timestamptz, first_name text)
language sql stable security definer set search_path = public as $$
  select r.id, r.rating, r.comment, r.created_at, coalesce(nullif(split_part(btrim(p.name), ' ', 1), ''), 'مسافر')
  from public.guide_reviews r
  join public.tour_guides g on g.id = r.guide_id and g.status = 'approved'
  left join public.profiles p on p.id = r.tourist_user_id
  where r.guide_id = _guide_id
    and r.id not in (select public.hidden_content_ids('guide_review'))
    and (r.tourist_user_id is null or r.tourist_user_id not in (select private.blocked_people()))
  order by r.created_at desc limit 50;
$$;
revoke all on function public.guide_facts(uuid), public.guide_review_list(uuid) from public, anon;
grant execute on function public.guide_facts(uuid), public.guide_review_list(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Chats: one list, unread counts, mute, replies and reactions
-- ---------------------------------------------------------------------------
create table if not exists public.chat_prefs (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('direct', 'trip', 'community', 'guide')),
  chat_id text not null check (char_length(chat_id) <= 100),
  read_at timestamptz,
  muted_until timestamptz,
  primary key (profile_id, kind, chat_id)
);
alter table public.chat_prefs enable row level security;
revoke all on public.chat_prefs from anon, authenticated;
grant select on public.chat_prefs to authenticated;
drop policy if exists "people read their own chat settings" on public.chat_prefs;
create policy "people read their own chat settings" on public.chat_prefs for select to authenticated using (profile_id = auth.uid());

-- What was written before today doesn't come back as new.
do $$
begin
  if not exists (select 1 from public.chat_prefs) then
    insert into public.chat_prefs (profile_id, kind, chat_id, read_at)
    select distinct m.recipient_id, 'direct', m.sender_id::text, now() from public.direct_messages m
    union all
    select m.profile_id, 'community', m.community_id, now() from public.community_members m
    on conflict do nothing;
  end if;
end $$;

alter table public.direct_messages add column if not exists reply_to uuid references public.direct_messages (id) on delete set null;
alter table public.trip_messages add column if not exists reply_to uuid references public.trip_messages (id) on delete set null;
create index if not exists direct_messages_reply_idx on public.direct_messages (reply_to) where reply_to is not null;
create index if not exists trip_messages_reply_idx on public.trip_messages (reply_to) where reply_to is not null;

-- A reply stays inside its own chat.
create or replace function public.check_reply() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reply_to is null then return new; end if;
  if tg_table_name = 'direct_messages' then
    if not exists (
      select 1 from public.direct_messages m where m.id = new.reply_to
        and least(m.sender_id, m.recipient_id) = least(new.sender_id, new.recipient_id)
        and greatest(m.sender_id, m.recipient_id) = greatest(new.sender_id, new.recipient_id)
    ) then new.reply_to := null; end if;
  elsif not exists (select 1 from public.trip_messages m where m.id = new.reply_to and m.trip_id = new.trip_id) then
    new.reply_to := null;
  end if;
  return new;
end;
$$;
revoke all on function public.check_reply() from public, anon, authenticated;
drop trigger if exists trg_check_reply on public.direct_messages;
create trigger trg_check_reply before insert on public.direct_messages for each row execute function public.check_reply();
drop trigger if exists trg_check_reply on public.trip_messages;
create trigger trg_check_reply before insert on public.trip_messages for each row execute function public.check_reply();

create table if not exists public.message_reactions (
  kind text not null check (kind in ('direct', 'trip', 'community')),
  message_id uuid not null,
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏')),
  created_at timestamptz not null default now(),
  primary key (kind, message_id, profile_id)
);
create index if not exists message_reactions_person_idx on public.message_reactions (profile_id);
alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;
grant select, insert, update, delete on public.message_reactions to authenticated;

create or replace function private.can_read_message(_kind text, _id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case _kind
    when 'direct' then exists (
      select 1 from public.direct_messages m where m.id = _id and auth.uid() in (m.sender_id, m.recipient_id)
        and not public.blocked_with_me(case when m.sender_id = auth.uid() then m.recipient_id else m.sender_id end)
    )
    when 'trip' then exists (select 1 from public.trip_messages m where m.id = _id and public.is_trip_member(m.trip_id))
    when 'community' then exists (
      select 1 from public.community_messages m
      join public.community_members c on c.community_id = m.community_id and c.profile_id = auth.uid()
      where m.id = _id
    )
    else false
  end;
$$;
revoke all on function private.can_read_message(text, uuid) from public, anon;
grant execute on function private.can_read_message(text, uuid) to authenticated;

drop policy if exists "people in the chat see reactions" on public.message_reactions;
create policy "people in the chat see reactions" on public.message_reactions for select to authenticated
  using (private.can_read_message(kind, message_id));
drop policy if exists "people react for themselves" on public.message_reactions;
create policy "people react for themselves" on public.message_reactions for insert to authenticated
  with check (profile_id = auth.uid() and private.can_read_message(kind, message_id) and not (select public.is_suspended()));
drop policy if exists "people change their reaction" on public.message_reactions;
create policy "people change their reaction" on public.message_reactions for update to authenticated
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid() and private.can_read_message(kind, message_id) and not (select public.is_suspended()));
drop policy if exists "people take back their reaction" on public.message_reactions;
create policy "people take back their reaction" on public.message_reactions for delete to authenticated using (profile_id = auth.uid());

create or replace function public.forget_reactions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.message_reactions r where r.kind = tg_argv[0] and r.message_id = old.id;
  return null;
end;
$$;
revoke all on function public.forget_reactions() from public, anon, authenticated;
drop trigger if exists trg_forget_reactions on public.direct_messages;
create trigger trg_forget_reactions after delete on public.direct_messages for each row execute function public.forget_reactions('direct');
drop trigger if exists trg_forget_reactions on public.trip_messages;
create trigger trg_forget_reactions after delete on public.trip_messages for each row execute function public.forget_reactions('trip');
drop trigger if exists trg_forget_reactions on public.community_messages;
create trigger trg_forget_reactions after delete on public.community_messages for each row execute function public.forget_reactions('community');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

-- The latest message and the number of new ones in each of my chats.
create or replace function public.my_chats()
returns table (
  kind text, chat_id text, title text, photo text, person_id uuid, as_guide boolean, can_write boolean,
  last_text text, last_at timestamptz, last_mine boolean, last_name text, unread integer, muted_until timestamptz
)
language sql stable security definer set search_path = public as $$
  with
  blocked as (select b as id from private.blocked_people() b),
  friends as (
    select case when f.user_id = auth.uid() then f.friend_id else f.user_id end as id
    from public.friendships f where auth.uid() in (f.user_id, f.friend_id)
  ),
  people as (
    select x.id from (
      select m.recipient_id as id from public.direct_messages m where m.sender_id = auth.uid()
      union
      select m.sender_id from public.direct_messages m where m.recipient_id = auth.uid()
    ) x where x.id not in (select id from blocked)
  ),
  mine as (select t as id from private.my_trip_ids() t),
  prefs as (select * from public.chat_prefs c where c.profile_id = auth.uid())
  select 'direct', p.id::text, p.name, p.avatar_url, p.id, false, p.id in (select id from friends),
    l.text, l.created_at, l.sender_id = auth.uid(), null::text,
    (select count(*)::int from (
      select 1 from public.direct_messages m
      where m.recipient_id = auth.uid() and m.sender_id = p.id and m.created_at > coalesce(c.read_at, '-infinity') limit 100
    ) n),
    c.muted_until
  from people x
  join public.profiles p on p.id = x.id
  cross join lateral (
    select m.text, m.created_at, m.sender_id from public.direct_messages m
    where least(m.sender_id, m.recipient_id) = least(auth.uid(), x.id)
      and greatest(m.sender_id, m.recipient_id) = greatest(auth.uid(), x.id)
    order by m.created_at desc limit 1
  ) l
  left join prefs c on c.kind = 'direct' and c.chat_id = x.id::text

  union all
  select 'trip', t.id::text, t.title, t.cover_image_url, null, false, true,
    l.text, l.at, l.from_id = auth.uid(), l.name,
    (select count(*)::int from (
      select 1 from public.trip_messages m
      where m.trip_id = t.id and m.from_id <> auth.uid() and m.at > coalesce(r.read_at, tm.joined_at, t.created_at)
        and m.from_id not in (select id from blocked) and m.id not in (select public.hidden_content_ids('trip_message')) limit 100
    ) n),
    c.muted_until
  from mine
  join public.trips t on t.id = mine.id
  left join public.trip_members tm on tm.trip_id = t.id and tm.profile_id = auth.uid()
  left join public.trip_reads r on r.trip_id = t.id and r.profile_id = auth.uid()
  left join lateral (
    select m.text, m.at, m.from_id, p.name from public.trip_messages m join public.profiles p on p.id = m.from_id
    where m.trip_id = t.id and m.from_id not in (select id from blocked) and m.id not in (select public.hidden_content_ids('trip_message'))
    order by m.at desc limit 1
  ) l on true
  left join prefs c on c.kind = 'trip' and c.chat_id = t.id::text

  union all
  select 'community', g.id, g.name, null, null, false, true,
    l.text, l.at, l.from_id = auth.uid(), l.name,
    (select count(*)::int from (
      select 1 from public.community_messages m
      where m.community_id = g.id and m.from_id <> auth.uid() and m.at > coalesce(c.read_at, cm.joined_at)
        and m.from_id not in (select id from blocked) and m.id not in (select public.hidden_content_ids('community_message')) limit 100
    ) n),
    c.muted_until
  from public.community_members cm
  join public.communities g on g.id = cm.community_id
  left join prefs c on c.kind = 'community' and c.chat_id = g.id
  left join lateral (
    select case when m.text = '' and m.image_path is not null then 'صورة' else m.text end as text, m.at, m.from_id, p.name
    from public.community_messages m join public.profiles p on p.id = m.from_id
    where m.community_id = g.id and m.from_id not in (select id from blocked) and m.id not in (select public.hidden_content_ids('community_message'))
    order by m.at desc limit 1
  ) l on true
  where cm.profile_id = auth.uid()

  union all
  select 'guide', v.id::text,
    case when g.auth_user_id = auth.uid() then p.name else g.full_name end,
    case when g.auth_user_id = auth.uid() then p.avatar_url else g.photo_url end,
    case when g.auth_user_id = auth.uid() then v.tourist_user_id else g.id end,
    g.auth_user_id = auth.uid(), true,
    l.body, coalesce(l.created_at, v.last_message_at), l.mine, null::text,
    (select count(*)::int from (
      select 1 from public.tour_guide_messages m
      where m.conversation_id = v.id and m.read_at is null
        and m.sender_type = case when g.auth_user_id = auth.uid() then 'tourist' else 'guide' end limit 100
    ) n),
    c.muted_until
  from public.tour_guide_conversations v
  join public.tour_guides g on g.id = v.guide_id
  left join public.profiles p on p.id = v.tourist_user_id
  join lateral (
    select m.body, m.created_at, (m.sender_type = 'guide') = (g.auth_user_id = auth.uid()) as mine
    from public.tour_guide_messages m where m.conversation_id = v.id order by m.created_at desc limit 1
  ) l on true
  left join prefs c on c.kind = 'guide' and c.chat_id = v.id::text
  where (v.tourist_user_id = auth.uid() or g.auth_user_id = auth.uid())
    and not public.guide_chat_blocked(g.id, v.tourist_user_id);
$$;
revoke all on function public.my_chats() from public, anon;
grant execute on function public.my_chats() to authenticated;

-- Opening a chat reads it on every phone.
create or replace function public.mark_chat_read(_kind text, _chat_id text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if _kind = 'trip' then
    perform public.mark_trip_read(_chat_id::uuid);
    return;
  end if;
  if _kind = 'community' then
    if not exists (select 1 from public.community_members m where m.community_id = _chat_id and m.profile_id = auth.uid()) then return; end if;
  elsif _kind <> 'direct' or not exists (select 1 from public.profiles p where p.id = _chat_id::uuid) then
    return;
  end if;
  insert into public.chat_prefs (profile_id, kind, chat_id, read_at) values (auth.uid(), _kind, _chat_id, now())
  on conflict (profile_id, kind, chat_id) do update set read_at = now();
  update public.notifications n set read = true
  where n.user_id = auth.uid() and not n.read
    and ((_kind = 'direct' and n.type = 'direct_message' and n.data ->> 'senderId' = _chat_id)
      or (_kind = 'community' and n.type = 'community_reply' and n.data ->> 'communityId' = _chat_id));
end;
$$;

-- _minutes: how long, 0 to end it, null for always.
create or replace function public.mute_chat(_kind text, _chat_id text, _minutes integer) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  until timestamptz := case when _minutes is null then 'infinity' when _minutes <= 0 then null else now() + make_interval(mins => least(_minutes, 525600)) end;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  if (case _kind
    when 'trip' then public.is_trip_member(_chat_id::uuid)
    when 'community' then exists (select 1 from public.community_members m where m.community_id = _chat_id and m.profile_id = auth.uid())
    when 'direct' then exists (select 1 from public.profiles p where p.id = _chat_id::uuid)
    when 'guide' then exists (
      select 1 from public.tour_guide_conversations v join public.tour_guides g on g.id = v.guide_id
      where v.id = _chat_id::uuid and auth.uid() in (v.tourist_user_id, g.auth_user_id))
    else false end) is not true then
    raise exception 'not_allowed';
  end if;
  insert into public.chat_prefs (profile_id, kind, chat_id, muted_until) values (auth.uid(), _kind, _chat_id, until)
  on conflict (profile_id, kind, chat_id) do update set muted_until = excluded.muted_until;
  return until;
end;
$$;
revoke all on function public.mark_chat_read(text, text), public.mute_chat(text, text, integer) from public, anon;
grant execute on function public.mark_chat_read(text, text), public.mute_chat(text, text, integer) to authenticated;

-- A muted chat sends nothing, and the words stay off the lock screen for whoever asked.
alter table public.profiles add column if not exists hide_message_text boolean not null default false;

create or replace function public.quiet_chat_alerts() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  chat_kind text;
  chat text;
begin
  case new.type
    when 'direct_message' then chat_kind := 'direct'; chat := new.data ->> 'senderId';
    when 'trip_message' then chat_kind := 'trip'; chat := new.data ->> 'tripId';
    when 'community_reply' then chat_kind := 'community'; chat := new.data ->> 'communityId';
    when 'guide_message' then chat_kind := 'guide'; chat := new.data ->> 'conversationId';
    else return new;
  end case;
  if exists (
    select 1 from public.chat_prefs c
    where c.profile_id = new.user_id and c.kind = chat_kind and c.chat_id = chat and c.muted_until > now()
  ) then
    return null;
  end if;
  if exists (select 1 from public.profiles p where p.id = new.user_id and p.hide_message_text) then
    new.body := 'رسالة جديدة';
  end if;
  return new;
end;
$$;
revoke all on function public.quiet_chat_alerts() from public, anon, authenticated;
drop trigger if exists trg_a_quiet_chat_alerts on public.notifications;
create trigger trg_a_quiet_chat_alerts before insert on public.notifications for each row execute function public.quiet_chat_alerts();

-- The same numbers for earlier app versions, without people I blocked.
create or replace function public.trip_unread_counts() returns table (trip_id uuid, unread integer)
language sql stable security definer set search_path = public as $$
  select x.id, (
    select count(*)::int from (
      select 1 from public.trip_messages m
      where m.trip_id = x.id and m.from_id <> auth.uid() and m.at > coalesce(r.read_at, x.since)
        and m.id not in (select public.hidden_content_ids('trip_message'))
        and m.from_id not in (select private.blocked_people())
      limit 100
    ) c
  )
  from (
    select t.id, coalesce(tm.joined_at, t.created_at) as since
    from public.trips t
    left join public.trip_members tm on tm.trip_id = t.id and tm.profile_id = auth.uid()
    where t.id in (select private.my_trip_ids())
  ) x
  left join public.trip_reads r on r.trip_id = x.id and r.profile_id = auth.uid();
$$;

-- Everyone can take back a message of their own. A report keeps its copy, and a
-- guide chat under review stays as it is until the review is over.
drop policy if exists "senders delete own messages" on public.direct_messages;
create policy "senders delete own messages" on public.direct_messages for delete to authenticated using (sender_id = auth.uid());
drop policy if exists "authors delete own messages" on public.trip_messages;
create policy "authors delete own messages" on public.trip_messages for delete to authenticated using (from_id = auth.uid());
create or replace function private.can_take_back_guide_message(_conversation_id uuid, _sender_type text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tour_guide_conversations c
    join public.tour_guides g on g.id = c.guide_id
    where c.id = _conversation_id
      and case _sender_type when 'tourist' then c.tourist_user_id when 'guide' then g.auth_user_id end = auth.uid()
      and not exists (
        select 1 from public.user_reports r
        where r.status = 'open' and r.reason like 'محادثة مرشد:%'
          and g.applicant_id in (r.reporter_id, r.reported_user_id)
          and c.tourist_user_id in (r.reporter_id, r.reported_user_id)
      )
  );
$$;
revoke all on function private.can_take_back_guide_message(uuid, text) from public, anon;
grant execute on function private.can_take_back_guide_message(uuid, text) to authenticated;
drop policy if exists "senders delete own messages" on public.tour_guide_messages;
create policy "senders delete own messages" on public.tour_guide_messages for delete to authenticated
  using (private.can_take_back_guide_message(conversation_id, sender_type));

-- ---------------------------------------------------------------------------
-- 6. Limits and checks on what is written
-- ---------------------------------------------------------------------------
create or replace function public.limit_guide_messages() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if length(btrim(coalesce(new.body, ''))) = 0 or length(new.body) > 4000 then
    raise exception 'الرسالة فاضية أو طويلة';
  end if;
  new.created_at := now();
  if (
    select count(*) from public.tour_guide_messages m
    where m.conversation_id = new.conversation_id and m.sender_type = new.sender_type and m.created_at > now() - interval '1 minute'
  ) >= 40 then
    raise exception 'رسائلك كثيرة ورا بعض. انتظر شوي.';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_guide_messages() from public, anon, authenticated;
drop trigger if exists trg_limit_messages on public.tour_guide_messages;
create trigger trg_limit_messages before insert on public.tour_guide_messages for each row execute function public.limit_guide_messages();

-- Not used by any version of the app.
revoke insert, update on public.guide_messages from anon, authenticated;

create or replace function public.check_community_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if length(btrim(new.name)) not between 2 and 60 or length(new.tagline) > 120 or length(new.emoji) > 16 then
    raise exception 'الاسم أو الوصف طويل';
  end if;
  new.status := 'pending';
  new.community_id := null;
  new.reviewed_by := null;
  new.reviewed_at := null;
  new.created_at := now();
  perform public.limit_action('community-request', 5, interval '1 day');
  return new;
end;
$$;
revoke all on function public.check_community_request() from public, anon, authenticated;
drop trigger if exists trg_check_community_request on public.community_requests;
create trigger trg_check_community_request before insert on public.community_requests for each row execute function public.check_community_request();

create or replace function public.check_poll() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if length(btrim(new.question)) not between 1 and 300 or exists (
    select 1 from unnest(new.options) o where o is null or length(btrim(o)) not between 1 and 120
  ) then
    raise exception 'السؤال أو الخيارات طويلة';
  end if;
  perform public.limit_action('poll', 50, interval '1 day');
  return new;
end;
$$;
revoke all on function public.check_poll() from public, anon, authenticated;
drop trigger if exists trg_check_poll on public.trip_message_polls;
create trigger trg_check_poll before insert on public.trip_message_polls for each row execute function public.check_poll();

-- One choice stays one choice.
create or replace function public.check_poll_vote() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  poll record;
begin
  select p.allow_multiple, array_length(p.options, 1) as choices into poll
  from public.trip_message_polls p where p.id = new.poll_id;
  if new.option_index >= coalesce(poll.choices, 0) then raise exception 'invalid_choice'; end if;
  if not poll.allow_multiple then
    perform pg_advisory_xact_lock(hashtextextended(new.poll_id::text || new.voter_id::text, 0));
    delete from public.trip_poll_votes v
    where v.poll_id = new.poll_id and v.voter_id = new.voter_id and v.option_index <> new.option_index;
  end if;
  return new;
end;
$$;
revoke all on function public.check_poll_vote() from public, anon, authenticated;
drop trigger if exists trg_check_poll_vote on public.trip_poll_votes;
create trigger trg_check_poll_vote before insert on public.trip_poll_votes for each row execute function public.check_poll_vote();

-- Staff read and remove community messages. Writing is for members.
drop policy if exists "admins manage community messages" on public.community_messages;
drop policy if exists "staff read community messages" on public.community_messages;
create policy "staff read community messages" on public.community_messages for select to authenticated
  using ((select public.admin_has_role(array['owner', 'mod', 'support'])));
drop policy if exists "staff remove community messages" on public.community_messages;
create policy "staff remove community messages" on public.community_messages for delete to authenticated
  using ((select public.admin_has_role(array['owner', 'mod', 'support'])));

alter table public.communities add column if not exists question text check (char_length(question) <= 200);
alter table public.communities add column if not exists question_at timestamptz;

-- ---------------------------------------------------------------------------
-- 7. Reports keep what they are about
-- ---------------------------------------------------------------------------
alter table public.community_reports add column if not exists message_text text;
alter table public.community_reports add column if not exists message_image text;
alter table public.user_reports add column if not exists verified boolean not null default false;
alter table public.user_reports drop constraint if exists user_reports_content_text_length;
alter table public.user_reports add constraint user_reports_content_text_length check (char_length(content_text) <= 4000);
alter table public.user_reports drop constraint if exists user_reports_content_kind_check;
alter table public.user_reports add constraint user_reports_content_kind_check check (content_kind in (
  'post', 'trip_message', 'check_in_comment', 'place_rating', 'guide_review', 'community_message', 'published_trip',
  'direct_message', 'guide_message'
));

update public.community_reports r set
  reported_user_id = coalesce(r.reported_user_id, m.from_id), message_text = m.text, message_image = m.image_path
from public.community_messages m where m.id = r.reported_message_id and r.message_text is null;

-- The words come from the message itself, never from the phone that reports it.
create or replace function public.copy_reported_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  found_text text;
  writer uuid;
  item uuid;
begin
  if tg_table_name = 'community_reports' then
    new.message_text := null;
    new.message_image := null;
    if new.reported_message_id is not null then
      select m.from_id, m.text, m.image_path into writer, found_text, new.message_image
      from public.community_messages m
      join public.community_members c on c.community_id = m.community_id and c.profile_id = auth.uid()
      where m.id = new.reported_message_id;
      if writer is not null then
        new.reported_user_id := writer;
        new.message_text := found_text;
      end if;
    end if;
    return new;
  end if;

  new.verified := false;
  if new.content_kind is null or new.content_kind not in ('trip_message', 'direct_message', 'guide_message')
    or (new.content_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') is not true then
    if new.content_kind in ('direct_message', 'guide_message') then raise exception 'message_not_found'; end if;
    return new;
  end if;
  item := new.content_id::uuid;
  if new.content_kind = 'trip_message' then
    select m.from_id, m.text into writer, found_text from public.trip_messages m
    where m.id = item and public.is_trip_member(m.trip_id);
  elsif new.content_kind = 'direct_message' then
    select m.sender_id, m.text into writer, found_text from public.direct_messages m
    where m.id = item and m.recipient_id = auth.uid();
  else
    select case when m.sender_type = 'guide' then coalesce(g.applicant_id, g.auth_user_id) else c.tourist_user_id end, m.body
    into writer, found_text
    from public.tour_guide_messages m
    join public.tour_guide_conversations c on c.id = m.conversation_id
    join public.tour_guides g on g.id = c.guide_id
    where m.id = item and auth.uid() in (c.tourist_user_id, g.auth_user_id);
  end if;
  if writer is not null then
    new.reported_user_id := writer;
    new.content_text := left(found_text, 4000);
    new.verified := true;
  elsif new.content_kind <> 'trip_message' then
    raise exception 'message_not_found';
  end if;
  return new;
end;
$$;
revoke all on function public.copy_reported_message() from public, anon, authenticated;
drop trigger if exists trg_copy_reported_message on public.community_reports;
create trigger trg_copy_reported_message before insert on public.community_reports for each row execute function public.copy_reported_message();
drop trigger if exists trg_copy_reported_message on public.user_reports;
create trigger trg_copy_reported_message before insert on public.user_reports for each row execute function public.copy_reported_message();

-- A reported photo waits for the review, and staff see only that one.
create or replace function private.photo_reported(_bucket text, _path text, _open_only boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case _bucket
    when 'community-chat' then exists (
      select 1 from public.community_reports r where r.message_image = _path and (r.status = 'open' or not _open_only))
    when 'trip-chat' then exists (
      select 1 from public.user_reports r
      where r.content_kind = 'trip_message' and r.verified and r.content_text = '__IMAGE__:' || _path and (r.status = 'open' or not _open_only))
    else false
  end;
$$;
revoke all on function private.photo_reported(text, text, boolean) from public, anon;
grant execute on function private.photo_reported(text, text, boolean) to authenticated;

drop policy if exists "sender or staff delete community photos" on storage.objects;
create policy "sender or staff delete community photos" on storage.objects for delete to authenticated
  using (bucket_id = 'community-chat' and (
    ((storage.foldername(name))[2] = auth.uid()::text and not private.photo_reported('community-chat', name, true))
    or public.admin_has_role(array['owner', 'mod'])
  ));
drop policy if exists "uploader deletes own chat image" on storage.objects;
create policy "uploader deletes own chat image" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-chat' and (storage.foldername(name))[2] = auth.uid()::text and not private.photo_reported('trip-chat', name, true));
drop policy if exists "staff see reported trip photos" on storage.objects;
create policy "staff see reported trip photos" on storage.objects for select to authenticated
  using (bucket_id = 'trip-chat' and (select public.admin_has_role(array['owner', 'mod'])) and private.photo_reported('trip-chat', name, false));
drop policy if exists "staff delete reported trip photos" on storage.objects;
create policy "staff delete reported trip photos" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-chat' and (select public.admin_has_role(array['owner', 'mod'])) and private.photo_reported('trip-chat', name, false));

-- Removes the one message a report is about.
create or replace function public.remove_reported_message(_report_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  report record;
begin
  if not public.admin_has_role(array['owner', 'mod']) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select r.content_kind, r.content_id into report from public.user_reports r where r.id = _report_id and r.verified;
  if report.content_kind = 'direct_message' then
    delete from public.direct_messages m where m.id = report.content_id::uuid;
  elsif report.content_kind = 'guide_message' then
    delete from public.tour_guide_messages m where m.id = report.content_id::uuid;
  elsif report.content_kind = 'trip_message' then
    delete from public.trip_messages m where m.id = report.content_id::uuid;
  else
    return false;
  end if;
  return found;
end;
$$;
revoke all on function public.remove_reported_message(uuid) from public, anon;
grant execute on function public.remove_reported_message(uuid) to authenticated;

-- A report outlives a deleted account for 90 days, without anything from the profile.
create table if not exists public.report_archive (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('user', 'community')),
  who_left text not null check (who_left in ('reported', 'reporter')),
  reported_user_id uuid references public.profiles (id) on delete set null,
  reason text not null,
  content_kind text,
  content_text text,
  status text not null,
  reported_at timestamptz not null,
  archived_at timestamptz not null default now()
);
create index if not exists report_archive_archived_idx on public.report_archive (archived_at);
create index if not exists report_archive_person_idx on public.report_archive (reported_user_id);
alter table public.report_archive enable row level security;
revoke all on public.report_archive from anon, authenticated;
grant select on public.report_archive to authenticated;
drop policy if exists "staff read old reports" on public.report_archive;
create policy "staff read old reports" on public.report_archive for select to authenticated
  using (archived_at > now() - interval '90 days' and (select public.admin_has_role(array['owner', 'mod', 'support'])));

create or replace function public.archive_reports() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.report_archive a where a.archived_at <= now() - interval '90 days';
  insert into public.report_archive (source, who_left, reported_user_id, reason, content_kind, content_text, status, reported_at)
  select 'user', case when r.reported_user_id = old.id then 'reported' else 'reporter' end,
    case when r.reported_user_id = old.id then null else r.reported_user_id end,
    r.reason, r.content_kind, r.content_text, r.status, r.created_at
  from public.user_reports r where old.id in (r.reported_user_id, r.reporter_id)
  union all
  select 'community', 'reporter', r.reported_user_id, r.reason, 'community_message', r.message_text, r.status, r.created_at
  from public.community_reports r where r.reporter_id = old.id and r.reported_user_id is distinct from old.id;
  return old;
end;
$$;
revoke all on function public.archive_reports() from public, anon, authenticated;
drop trigger if exists trg_archive_reports on public.profiles;
create trigger trg_archive_reports before delete on public.profiles for each row execute function public.archive_reports();

-- The dashboard calls this when the reports page opens.
create or replace function public.clear_old_reports() returns void
language sql security definer set search_path = public as $$
  delete from public.report_archive a
  where a.archived_at <= now() - interval '90 days' and public.admin_has_role(array['owner', 'mod', 'support']);
$$;
revoke all on function public.clear_old_reports() from public, anon;
grant execute on function public.clear_old_reports() to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Trips
-- ---------------------------------------------------------------------------
-- The currency is saved with the trip, not taken from whoever looks at it.
update public.trips t set currency = case
    when p.country_of_residence in ('الإمارات', 'الإمارات العربية المتحدة') then 'AED'
    when p.country_of_residence = 'الكويت' then 'KWD'
    when p.country_of_residence = 'قطر' then 'QAR'
    when p.country_of_residence = 'البحرين' then 'BHD'
    when p.country_of_residence in ('عمان', 'عُمان', 'سلطنة عمان') then 'OMR'
    else 'SAR' end
from public.profiles p where p.id = t.owner_id and t.currency is null;

-- A plan without dates remembers which day each thing is on.
alter table public.itinerary_items add column if not exists day_number smallint check (day_number between 1 and 366);
alter table public.budget_items add column if not exists spent_on date;
alter table public.budget_items add column if not exists created_at timestamptz;
alter table public.budget_items alter column created_at set default now();

create or replace function public.place_days_on_dates() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  weekdays constant text[] := array['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
begin
  if new.start_date !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  update public.itinerary_items i set
    item_date = new.start_date::date + i.day_number - 1,
    day = weekdays[extract(dow from new.start_date::date + i.day_number - 1)::int + 1],
    day_number = null
  where i.trip_id = new.id and i.item_date is null and i.day_number is not null;
  return null;
end;
$$;
revoke all on function public.place_days_on_dates() from public, anon, authenticated;
drop trigger if exists trg_place_days_on_dates on public.trips;
create trigger trg_place_days_on_dates after update of start_date on public.trips
  for each row when (new.start_date is distinct from old.start_date) execute function public.place_days_on_dates();

-- Moving the trip moves its tasks' dates too.
create or replace function public.shift_trip_schedule(_trip_id uuid, _start_date text, _end_date text, _days integer) returns integer
language plpgsql set search_path = public as $$
declare
  is_day constant text := '^\d{4}-\d{2}-\d{2}$';
  weekdays constant text[] := array['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  before record;
  moved integer := 0;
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

  if _days <> 0 then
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
    update public.trip_checklist c set due_date = c.due_date + _days
    where c.trip_id = _trip_id and c.due_date is not null and not c.done;
  end if;
  -- Last: this also puts the days of a plan that had no dates on theirs.
  update public.trips set start_date = _start_date, end_date = _end_date, dates_mode = 'exact' where id = _trip_id;
  return moved;
end;
$$;

-- Each day by its number, whatever the item was saved with.
-- The number of days in a plan, for the cards that list it.
drop function if exists public.list_published_trips(uuid);
create or replace function public.list_published_trips(_owner_id uuid default null)
returns table (id uuid, title text, destination text, cover_image_url text, owner_id uuid, owner_name text, days integer)
language sql
stable
security definer set search_path = public
as $$
  select t.id, t.title, t.destination, t.cover_image_url, t.owner_id, p.name,
    (select coalesce(max(i.item_date) - min(i.item_date) + 1, max(i.day_number), 0)::int
     from public.itinerary_items i where i.trip_id = t.id and i.kind in ('place', 'note'))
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
revoke all on function public.list_published_trips(uuid) from public;
grant execute on function public.list_published_trips(uuid) to anon, authenticated;

-- First name, photo and published trips only. Never for someone under 18.
create or replace function public.guest_profile(_username text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'first_name', coalesce(nullif(split_part(btrim(p.name), ' ', 1), ''), 'مسافر'),
    'avatar_url', p.avatar_url,
    'trips', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'destination', x.destination, 'cover_image_url', x.cover_image_url, 'days', x.days))
      from (select * from public.list_published_trips(p.id) limit 10) x
    ), '[]'::jsonb)
  )
  from public.profiles p
  where (p.username = lower(btrim(_username)) or p.id::text = btrim(_username))
    and p.guest_visible
    and (p.birth_date is null or p.birth_date <= current_date - interval '18 years')
    and not exists (select 1 from public.suspended_users s where s.profile_id = p.id);
$$;
revoke all on function public.guest_profile(text) from public;
grant execute on function public.guest_profile(text) to anon, authenticated;

create or replace function public.get_published_trip(_trip_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'title', t.title,
    'destination', t.destination,
    'cover_image_url', t.cover_image_url,
    'owner_id', t.owner_id,
    'owner_name', p.name,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'day', i.day, 'time', i.time, 'title', i.title,
        'note', null, 'slot', i.slot, 'place_id', i.place_id, 'kind', i.kind,
        'day_number', case when i.item_date is null then i.day_number else i.item_date - f.first_day + 1 end
      ) order by i.item_date nulls last, i.day_number nulls last, i.day, i.time)
      from public.itinerary_items i
      cross join (
        select least(min(d.item_date), case when t.start_date ~ '^\d{4}-\d{2}-\d{2}$' then t.start_date::date end) as first_day
        from public.itinerary_items d where d.trip_id = t.id
      ) f
      where i.trip_id = t.id and i.kind in ('place', 'note') and not public.has_contact_or_link(i.title)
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

-- What one person still owes another in a trip, the same sum the app shows.
create or replace function private.owed(_trip_id uuid, _from uuid, _to uuid) returns numeric
language sql stable security definer set search_path = public as $$
  with family as (
    select p.id, p.added_by from public.trip_people p where p.trip_id = _trip_id and p.source = 'family' and p.added_by is not null
  ),
  parts as (
    select coalesce(pf.added_by, b.paid_by) as payer, coalesce(sf.added_by, s.person) as person,
      b.amount / array_length(b.split_between, 1) as amount
    from public.budget_items b
    cross join lateral unnest(b.split_between) s(person)
    left join family pf on pf.id = b.paid_by
    left join family sf on sf.id = s.person
    where b.trip_id = _trip_id and b.paid_by is not null
  ),
  paid as (
    select coalesce(ff.added_by, x.from_id) as payer, coalesce(tf.added_by, x.to_id) as person, x.amount
    from public.trip_settlements x
    left join family ff on ff.id = x.from_id
    left join family tf on tf.id = x.to_id
    where x.trip_id = _trip_id
  )
  select coalesce((select sum(case when payer = _to then amount else -amount end) from parts
      where (payer = _to and person = _from) or (payer = _from and person = _to)), 0)
    - coalesce((select sum(case when payer = _from then amount else -amount end) from paid
      where (payer = _from and person = _to) or (payer = _to and person = _from)), 0);
$$;
revoke all on function private.owed(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.check_settlement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  -- Two phones settling at once: the second sees the first.
  perform 1 from public.trips t where t.id = new.trip_id for update;
  if new.amount > private.owed(new.trip_id, new.from_id, new.to_id) + 0.05 then
    raise exception 'more_than_owed';
  end if;
  return new;
end;
$$;
revoke all on function public.check_settlement() from public, anon, authenticated;
drop trigger if exists trg_check_settlement on public.trip_settlements;
create trigger trg_check_settlement before insert on public.trip_settlements for each row execute function public.check_settlement();

create or replace function public.notify_settlement() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  trip record;
  writer text;
  other uuid := case when new.created_by = new.from_id then new.to_id else new.from_id end;
begin
  if not exists (select 1 from public.profiles p where p.id = other) or other = auth.uid() then return null; end if;
  select t.title, t.currency into trip from public.trips t where t.id = new.trip_id;
  select p.name into writer from public.profiles p where p.id = new.created_by;
  insert into public.notifications (user_id, type, title, body, data)
  values (
    other, 'trip_added', 'تسجّل سداد في «' || coalesce(trip.title, 'رحلتك') || '»',
    'بينك وبين ' || coalesce(writer, 'عضو') || ': ' || trim(to_char(new.amount, 'FM999G999G990.##'), '.') || ' '
      || case coalesce(trip.currency, 'SAR') when 'SAR' then 'ر.س' else trip.currency end,
    jsonb_build_object('tripId', new.trip_id, 'kind', 'settled', 'at', extract(epoch from clock_timestamp())::bigint)
  );
  return null;
exception when others then
  raise warning 'settlement alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.notify_settlement() from public, anon, authenticated;
drop trigger if exists trg_notify_settlement on public.trip_settlements;
create trigger trg_notify_settlement after insert on public.trip_settlements for each row execute function public.notify_settlement();

-- Someone who left no longer counts in the vote on dates.
create or replace function public.forget_date_votes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.trip_date_votes v where v.trip_id = old.trip_id and v.user_id = old.profile_id
    and not exists (select 1 from public.trips t where t.id = old.trip_id and t.owner_id = old.profile_id);
  return null;
end;
$$;
revoke all on function public.forget_date_votes() from public, anon, authenticated;
drop trigger if exists trg_forget_date_votes on public.trip_members;
create trigger trg_forget_date_votes after delete on public.trip_members for each row execute function public.forget_date_votes();
delete from public.trip_date_votes v
where not exists (select 1 from public.trip_members m where m.trip_id = v.trip_id and m.profile_id = v.user_id)
  and not exists (select 1 from public.trips t where t.id = v.trip_id and t.owner_id = v.user_id);

-- Someone who only looks at the trip doesn't add shared documents to it.
drop policy if exists "members add documents" on public.trip_documents;
create policy "members add documents" on public.trip_documents for insert to authenticated
  with check (public.is_trip_member(trip_id) and owner_id = auth.uid() and (visibility = 'private' or not public.is_trip_viewer(trip_id)));
drop policy if exists "owner updates their document" on public.trip_documents;
create policy "owner updates their document" on public.trip_documents for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and public.is_trip_member(trip_id) and (visibility = 'private' or not public.is_trip_viewer(trip_id)));
drop policy if exists "trip members upload shared trip documents" on storage.objects;
create policy "trip members upload shared trip documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-documents' and (storage.foldername(name))[2] = 'shared'
    and public.is_trip_member(((storage.foldername(name))[1])::uuid) and not public.is_trip_viewer(((storage.foldername(name))[1])::uuid));

-- Photos of deleted documents: the app removes them for whoever they belong to.
create table if not exists public.leftover_files (
  path text not null,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (path, profile_id)
);
create index if not exists leftover_files_person_idx on public.leftover_files (profile_id);
alter table public.leftover_files enable row level security;
revoke all on public.leftover_files from anon, authenticated;
grant select, delete on public.leftover_files to authenticated;
drop policy if exists "people see their leftover files" on public.leftover_files;
create policy "people see their leftover files" on public.leftover_files for select to authenticated using (profile_id = auth.uid());
drop policy if exists "people clear their leftover files" on public.leftover_files;
create policy "people clear their leftover files" on public.leftover_files for delete to authenticated using (profile_id = auth.uid());

create or replace function public.remember_leftover_file() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.file_url is null or old.file_url ~ '^https?:' then return null; end if;
  insert into public.leftover_files (path, profile_id)
  select old.file_url, x.id from (
    select old.owner_id as id
    union
    select auth.uid() where old.visibility = 'shared'
  ) x
  where exists (select 1 from public.profiles p where p.id = x.id)
  on conflict do nothing;
  return null;
exception when others then
  raise warning 'leftover file not kept: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.remember_leftover_file() from public, anon, authenticated;
drop trigger if exists trg_remember_leftover_file on public.trip_documents;
create trigger trg_remember_leftover_file after delete on public.trip_documents for each row execute function public.remember_leftover_file();

-- Only a file no document uses any more.
create or replace function private.is_my_leftover_file(_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.leftover_files f where f.path = _path and f.profile_id = auth.uid())
    and not exists (select 1 from public.trip_documents d where d.file_url = _path);
$$;
revoke all on function private.is_my_leftover_file(text) from public, anon;
grant execute on function private.is_my_leftover_file(text) to authenticated;
drop policy if exists "leftover trip files are seen by their owner" on storage.objects;
create policy "leftover trip files are seen by their owner" on storage.objects for select to authenticated
  using (bucket_id = 'trip-documents' and private.is_my_leftover_file(name));
drop policy if exists "leftover trip files are removed by their owner" on storage.objects;
create policy "leftover trip files are removed by their owner" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-documents' and private.is_my_leftover_file(name));

-- The organizer counts in the invite, and the copy of my data has the trips I made.
do $$
declare
  source text;
  fixed text;
begin
  source := pg_get_functiondef('public.preview_trip_by_code(text)'::regprocedure);
  if position('m.profile_id = t.owner_id' in source) = 0 then
    fixed := replace(source, 'count(tm.profile_id)::int,',
      '(count(tm.profile_id) + case when exists (select 1 from public.trip_members m where m.trip_id = t.id and m.profile_id = t.owner_id) then 0 else 1 end)::int,');
    if fixed = source then raise exception 'preview_trip_by_code is not the expected version'; end if;
    execute fixed;
  end if;

  source := pg_get_functiondef('public.export_my_data()'::regprocedure);
  if position('place_suggestions' in source) = 0 then
    fixed := replace(source,
      't.start_date, t.end_date, m.role, t.budget_total, t.currency, t.traveler_type, t.needs, t.is_published, m.joined_at from public.trip_members m join public.trips t on t.id = m.trip_id where m.profile_id = $1 order by t.start_date$q$),',
      't.start_date, t.end_date, case when t.owner_id = $1 then ''organizer'' else m.role end as role, t.budget_total, t.currency, t.traveler_type, t.needs, t.is_published, coalesce(m.joined_at, t.created_at) as joined_at from public.trips t left join public.trip_members m on m.trip_id = t.id and m.profile_id = $1 where t.owner_id = $1 or m.profile_id is not null order by t.start_date$q$),
    (''place_suggestions'', $q$select s.name, s.city, s.why, s.status, s.created_at from public.place_suggestions s where s.profile_id = $1$q$),');
    if fixed = source then raise exception 'export_my_data is not the expected version'; end if;
    execute fixed;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 9. Discover
-- ---------------------------------------------------------------------------
-- "Closed" and the like end by themselves, after a week unless a date is set.
alter table public.place_status_flags add column if not exists expires_at timestamptz default (now() + interval '7 days');
drop policy if exists "place status flags are public" on public.place_status_flags;
create policy "place status flags are public" on public.place_status_flags for select to public
  using (expires_at is null or expires_at > now());

alter table public.destinations add column if not exists time_zone text;
update public.destinations d set time_zone = z.zone
from (values
  ('السعودية', 'Asia/Riyadh'), ('المملكة العربية السعودية', 'Asia/Riyadh'), ('الإمارات', 'Asia/Dubai'), ('الكويت', 'Asia/Kuwait'),
  ('قطر', 'Asia/Qatar'), ('البحرين', 'Asia/Bahrain'), ('عمان', 'Asia/Muscat'), ('عُمان', 'Asia/Muscat'), ('مصر', 'Africa/Cairo'),
  ('الأردن', 'Asia/Amman'), ('تركيا', 'Europe/Istanbul'), ('إسبانيا', 'Europe/Madrid'), ('أسبانيا', 'Europe/Madrid'),
  ('المغرب', 'Africa/Casablanca'), ('فرنسا', 'Europe/Paris'), ('إيطاليا', 'Europe/Rome'), ('بريطانيا', 'Europe/London'),
  ('المالديف', 'Indian/Maldives'), ('جورجيا', 'Asia/Tbilisi'), ('أذربيجان', 'Asia/Baku'), ('ماليزيا', 'Asia/Kuala_Lumpur'),
  ('تايلاند', 'Asia/Bangkok'), ('اليابان', 'Asia/Tokyo')
) z (country, zone)
where d.time_zone is null and btrim(d.country) = z.country;

create or replace function public.check_time_zone() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.time_zone is not null and not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.time_zone) then
    raise exception 'المنطقة الزمنية غير معروفة';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_check_time_zone on public.destinations;
create trigger trg_check_time_zone before insert or update of time_zone on public.destinations for each row execute function public.check_time_zone();

create table if not exists public.place_suggestions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  destination_id text references public.destinations (id) on delete set null,
  why text check (char_length(why) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists place_suggestions_status_idx on public.place_suggestions (status, created_at desc);
create index if not exists place_suggestions_person_idx on public.place_suggestions (profile_id);
alter table public.place_suggestions enable row level security;
revoke all on public.place_suggestions from anon, authenticated;
grant select on public.place_suggestions to authenticated;
grant insert (name, city, destination_id, why) on public.place_suggestions to authenticated;
grant update (status, reviewed_by, reviewed_at) on public.place_suggestions to authenticated;
drop policy if exists "people see their own suggestions" on public.place_suggestions;
create policy "people see their own suggestions" on public.place_suggestions for select to authenticated using (profile_id = auth.uid());
drop policy if exists "people suggest places" on public.place_suggestions;
create policy "people suggest places" on public.place_suggestions for insert to authenticated
  with check (profile_id = auth.uid() and status = 'pending' and not (select public.is_suspended()));
drop policy if exists "content team reads suggestions" on public.place_suggestions;
create policy "content team reads suggestions" on public.place_suggestions for select to authenticated
  using ((select public.admin_has_role(array['owner', 'editor', 'mod'])));
drop policy if exists "content team answers suggestions" on public.place_suggestions;
create policy "content team answers suggestions" on public.place_suggestions for update to authenticated
  using ((select public.admin_has_role(array['owner', 'editor', 'mod'])))
  with check ((select public.admin_has_role(array['owner', 'editor', 'mod'])));

create or replace function public.limit_suggestions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.limit_action('place-suggestion', 10, interval '1 day');
  return new;
end;
$$;
revoke all on function public.limit_suggestions() from public, anon, authenticated;
drop trigger if exists trg_limit_suggestions on public.place_suggestions;
create trigger trg_limit_suggestions before insert on public.place_suggestions for each row execute function public.limit_suggestions();

-- What people search for and don't find. Words and a count, never who.
create table if not exists public.missed_searches (
  words text primary key check (char_length(words) between 2 and 40),
  times integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
alter table public.missed_searches enable row level security;
revoke all on public.missed_searches from anon, authenticated;
grant select, delete on public.missed_searches to authenticated;
drop policy if exists "content team reads missed searches" on public.missed_searches;
create policy "content team reads missed searches" on public.missed_searches for select to authenticated
  using ((select public.admin_has_role(array['owner', 'editor', 'mod', 'analyst'])));
drop policy if exists "content team clears missed searches" on public.missed_searches;
create policy "content team clears missed searches" on public.missed_searches for delete to authenticated
  using ((select public.admin_has_role(array['owner', 'editor', 'mod'])));

create or replace function public.log_missed_search(_words text) returns void
language plpgsql security definer set search_path = public as $$
declare
  cleaned text := lower(regexp_replace(btrim(coalesce(_words, '')), '\s+', ' ', 'g'));
begin
  if char_length(cleaned) not between 2 and 40 or cleaned ~ '[@0-9٠-٩]' or public.has_contact_or_link(cleaned) then return; end if;
  update public.missed_searches m set times = m.times + 1, last_at = now() where m.words = cleaned;
  if found then return; end if;
  -- New words have a daily cap, so nobody can fill the table.
  if (select count(*) from public.missed_searches m where m.first_at > now() - interval '1 day') >= 300 then return; end if;
  insert into public.missed_searches (words) values (cleaned) on conflict (words) do nothing;
end;
$$;
revoke all on function public.log_missed_search(text) from public;
grant execute on function public.log_missed_search(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. A thumb up or down on سند's answers, counted without names
-- ---------------------------------------------------------------------------
alter table public.guide_replies add column if not exists liked integer not null default 0;
alter table public.guide_replies add column if not exists disliked integer not null default 0;

create or replace function public.rate_guide_reply(_reply text, _good boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or _good is null or length(coalesce(_reply, '')) not between 1 and 6000 then return; end if;
  perform public.limit_action('rate-guide', 40, interval '1 day');
  update public.guide_replies r set
    liked = r.liked + case when _good then 1 else 0 end,
    disliked = r.disliked + case when _good then 0 else 1 end
  where r.id = (select x.id from public.guide_replies x where x.reply = btrim(_reply) order by x.id desc limit 1);
end;
$$;
revoke all on function public.rate_guide_reply(text, boolean) from public, anon;
grant execute on function public.rate_guide_reply(text, boolean) to authenticated;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
