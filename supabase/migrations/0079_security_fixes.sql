-- Fixes from the 23 December 2026 security review. Each one was reproduced on
-- a local copy of the database first. Run after 0076.
--
-- Safe to run more than once.

-- ── Blocking works in both directions ─────────────────────────────────────
-- The old policies read blocked_users with the caller's own rights, and a
-- user only sees blocks they made. Someone who had been blocked could still
-- follow, send requests and read upcoming trips.
create or replace function public.blocked_with_me(_other uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = _other)
       or (b.blocker_id = _other and b.blocked_id = auth.uid())
  );
$$;
revoke all on function public.blocked_with_me(uuid) from public, anon;
grant execute on function public.blocked_with_me(uuid) to authenticated;

alter policy "users send requests" on public.friend_requests
  with check (auth.uid() = sender_id and not public.blocked_with_me(recipient_id));
alter policy "users follow others" on public.follows
  with check (auth.uid() = follower_id and not public.blocked_with_me(following_id));
alter policy "friends message each other" on public.direct_messages
  with check (
    auth.uid() = sender_id
    and not public.blocked_with_me(recipient_id)
    and exists (
      select 1 from public.friendships f
      where (f.user_id = sender_id and f.friend_id = recipient_id)
         or (f.user_id = recipient_id and f.friend_id = sender_id)
    )
  );
alter policy "accepting a pending friend request creates the friendship" on public.friendships
  with check (
    auth.uid() = friend_id
    and not public.blocked_with_me(user_id)
    and exists (
      select 1 from public.friend_requests fr
      where fr.sender_id = user_id and fr.recipient_id = friend_id
    )
  );

-- Trip windows are visible to friends and followers, so a block has to end
-- both. Only the app did this until now.
create or replace function public.sever_on_block()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.friendships
    where (user_id, friend_id) in ((new.blocker_id, new.blocked_id), (new.blocked_id, new.blocker_id));
  delete from public.follows
    where (follower_id, following_id) in ((new.blocker_id, new.blocked_id), (new.blocked_id, new.blocker_id));
  delete from public.friend_requests
    where (sender_id, recipient_id) in ((new.blocker_id, new.blocked_id), (new.blocked_id, new.blocker_id));
  return new;
end;
$$;
drop trigger if exists trg_sever_on_block on public.blocked_users;
create trigger trg_sever_on_block
  after insert on public.blocked_users
  for each row execute function public.sever_on_block();

-- ── Trip members ──────────────────────────────────────────────────────────
-- Only friends can be added directly, as the app already does. A stranger
-- could otherwise put any text (the trip title) in a notification to anyone.
drop policy if exists "organizers add members" on public.trip_members;
create policy "organizers add members" on public.trip_members for insert
  to authenticated
  with check (
    public.is_trip_organizer(trip_id)
    and not public.blocked_with_me(profile_id)
    and exists (
      select 1 from public.friendships f
      where (f.user_id = auth.uid() and f.friend_id = profile_id)
         or (f.user_id = profile_id and f.friend_id = auth.uid())
    )
  );
-- Changing a member's row may change their role, not who they are.
revoke update on public.trip_members from anon, authenticated;
grant update (role) on public.trip_members to authenticated;

-- A document could be moved into a trip its owner isn't part of.
alter policy "owner updates their document" on public.trip_documents
  with check (owner_id = auth.uid() and public.is_trip_member(trip_id));

-- Joining a community no longer lets you pick the moderator badge.
alter policy "users join communities" on public.community_members
  with check (
    (profile_id = auth.uid() and role = 'member')
    or public.admin_has_role(array['owner', 'mod'])
  );

-- ── Photos ────────────────────────────────────────────────────────────────
-- These let anyone list every file, private check-in photos included. Public
-- image links don't need them, and owners keep access through their own
-- "users manage their own ..." policies.
drop policy if exists "anyone can view check-in photos" on storage.objects;
drop policy if exists "anyone can view avatars" on storage.objects;
drop policy if exists "anyone can view covers" on storage.objects;
drop policy if exists "anyone can view travel post images" on storage.objects;
drop policy if exists "anyone can view guide photos" on storage.objects;

-- ── Google places ─────────────────────────────────────────────────────────
-- Anyone could overwrite a saved place's name and website for every user.
-- Now it needs an account, only adds places that aren't saved yet, and keeps
-- only ordinary web links and Google photos.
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
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if _id is null or _id !~ '^g-[A-Za-z0-9_-]{10,250}$' or length(trim(coalesce(_name, ''))) = 0 then
    raise exception 'invalid_place';
  end if;
  insert into public.places (
    id, destination_id, name, description, image_url,
    rating, price_level, category, type, latitude, longitude, website
  )
  values (
    _id, _destination_id, left(_name, 200), left(coalesce(_description, ''), 500),
    case when _image_url ~ '^https://places\.googleapis\.com/v1/' then _image_url else '' end,
    greatest(0, least(5, coalesce(_rating, 4.5))),
    greatest(1, least(3, coalesce(_price_level, 2))),
    'الافتراضي', _type, _latitude, _longitude,
    case when _website ~* '^https?://' and length(_website) <= 2000 then _website end
  )
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.cache_google_place(
  text, text, text, text, text, numeric, smallint, text, double precision, double precision, text
) from public, anon;
grant execute on function public.cache_google_place(
  text, text, text, text, text, numeric, smallint, text, double precision, double precision, text
) to authenticated;

-- ── Guides ────────────────────────────────────────────────────────────────
-- A guide could post any number of reviews of themselves. No screen posts
-- reviews yet; the one that does needs a rule of one per real conversation.
drop policy if exists "tourist posts own review" on public.guide_reviews;
-- Readable by every signed-in user, and nothing shows it.
update public.tour_guides set login_email = null where login_email is not null;

-- ── Repeated notifications ────────────────────────────────────────────────
-- Following and unfollowing in a loop sent a notification every time.
create or replace function public.dedupe_notification()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.type in ('friend_request', 'new_follower', 'trip_added', 'trip_joined') and exists (
    select 1 from public.notifications n
    where n.user_id = new.user_id and n.type = new.type and n.data = new.data
      and n.created_at > now() - interval '1 day'
  ) then
    return null;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_dedupe_notification on public.notifications;
create trigger trg_dedupe_notification
  before insert on public.notifications
  for each row execute function public.dedupe_notification();
