-- Fixes before the App Store release. Run after 0083, in one go.
-- Blocks 1-10 change nothing people see. The last block, "Upcoming trips", does:
-- delete it before running if followers should keep seeing upcoming trips.
--
-- Safe to run more than once, and with app 1.0.0 still in use.

-- ── 1) Reports say which post, comment or message they are about ──────────
-- All three are optional, so reports from 1.0.0 keep working. The table's
-- existing grants and policies cover new columns.
-- content_text comes from the reporter's phone: it is a hint, not evidence.
alter table public.user_reports
  add column if not exists content_kind text,
  add column if not exists content_id text,
  add column if not exists content_text text;

alter table public.user_reports drop constraint if exists user_reports_content_kind_check;
alter table public.user_reports add constraint user_reports_content_kind_check
  check (content_kind in (
    'post', 'trip_message', 'check_in_comment', 'place_rating', 'guide_review', 'community_message'
  ));
alter table public.user_reports drop constraint if exists user_reports_content_id_length;
alter table public.user_reports add constraint user_reports_content_id_length
  check (char_length(content_id) <= 100);
alter table public.user_reports drop constraint if exists user_reports_content_text_length;
alter table public.user_reports add constraint user_reports_content_text_length
  check (char_length(content_text) <= 300);

-- ── 2) A deleted account leaves other people's records too ────────────────
-- Everything the person owns already goes with the account. What stayed was
-- their name in other people's notifications ("فلان أرسل لك طلب صداقة") and
-- their id in other people's usage events. Runs before the delete, while their
-- trips and conversations can still be looked up.
create or replace function public.forget_deleted_profile()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  gone text := old.id::text;
begin
  delete from public.notifications n
  where n.user_id <> old.id
    and (
      -- friend_request and direct_message, friend_request_accepted,
      -- new_follower, trip_joined
      gone in (n.data ->> 'senderId', n.data ->> 'friendId', n.data ->> 'followerId', n.data ->> 'profileId')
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
revoke all on function public.forget_deleted_profile() from public, anon, authenticated;

drop trigger if exists trg_forget_deleted_profile on public.profiles;
create trigger trg_forget_deleted_profile
  before delete on public.profiles
  for each row execute function public.forget_deleted_profile();

-- ── 3) The files that go with an account ──────────────────────────────────
-- Used by the delete-account function, which removes them through the Storage
-- API (deleting rows here would leave the files themselves behind). Includes
-- every file of the trips the person owns, since those trips are deleted too.
-- Photos staff added for destinations and places are the app's, so the
-- 'images' and 'dashboard-photos' buckets are left out on purpose.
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
    -- {tripId}/{userId}/{file}
    or (o.bucket_id = 'trip-chat' and split_part(o.name, '/', 2) = _user_id::text)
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
      and split_part(o.name, '/', 1) in (select t.id::text from public.trips t where t.owner_id = _user_id)
    )
    or (
      o.bucket_id = 'tour-guide-photos'
      and split_part(o.name, '/', 1) in (select g.id::text from public.tour_guides g where g.applicant_id = _user_id)
    )
  order by o.bucket_id, o.name;
$$;
revoke all on function public.account_files(uuid) from public, anon, authenticated;
grant execute on function public.account_files(uuid) to service_role;

-- ── 4) A daily limit on saving Google places ──────────────────────────────
-- Same function as 0079, plus: one person adds at most 200 new places in 24
-- hours. Opening a place that is already saved is never counted or refused.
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
  if exists (select 1 from public.places p where p.id = _id) then
    return;
  end if;
  if (
    select count(*) from public.api_call_log l
    where l.profile_id = auth.uid() and l.endpoint = 'cache-google-place'
      and l.created_at > now() - interval '1 day'
  ) >= 200 then
    raise exception 'daily_limit';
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
  if found then
    insert into public.api_call_log (profile_id, endpoint) values (auth.uid(), 'cache-google-place');
  end if;
end;
$$;
revoke all on function public.cache_google_place(
  text, text, text, text, text, numeric, smallint, text, double precision, double precision, text
) from public, anon;
grant execute on function public.cache_google_place(
  text, text, text, text, text, numeric, smallint, text, double precision, double precision, text
) to authenticated;

-- ── 5) Staff can remove a community member ────────────────────────────────
-- Same roles that manage communities. The person can join again: there is no
-- ban list.
drop policy if exists "staff remove community members" on public.community_members;
create policy "staff remove community members" on public.community_members for delete
  to authenticated
  using (public.admin_has_role(array['owner', 'mod']));

-- ── 6) New check-in comments show up live ─────────────────────────────────
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'check_in_comments'
  ) then
    alter publication supabase_realtime add table public.check_in_comments;
  end if;
end $$;

-- ── 7) Private check-ins and push tokens ──────────────────────────────────
-- Any admin account could read where people privately checked in, and the
-- tokens that let anyone send notifications to their phones.
-- From 0001, before check-ins could be private: it let everyone read them all.
-- Normally gone already.
drop policy if exists "check-ins visible to signed-in users" on public.check_ins;
alter policy "admins read all check-ins" on public.check_ins
  using (
    public.admin_has_role(array['owner', 'mod', 'support'])
    or (not is_private and public.is_admin())
  );
alter policy "admins read all push tokens" on public.push_tokens
  using (public.admin_has_role(array['owner', 'mod', 'support']));

-- ── 8) What the dashboard's charts need from those two tables ─────────────
-- Counts, dates and who, never the place or the token, so the overview,
-- analytics and notifications pages stay correct for editors and analysts.
create or replace function public.admin_check_in_activity()
returns table (id uuid, user_id uuid, created_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select c.id, c.user_id, c.created_at from public.check_ins c where public.is_admin();
$$;
revoke all on function public.admin_check_in_activity() from public, anon;
grant execute on function public.admin_check_in_activity() to authenticated;

create or replace function public.admin_push_devices()
returns table (id uuid, profile_id uuid, created_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select t.id, t.profile_id, t.created_at from public.push_tokens t where public.is_admin();
$$;
revoke all on function public.admin_push_devices() from public, anon;
grant execute on function public.admin_push_devices() to authenticated;

-- ── 9) Reported trip messages and check-in comments can be removed ────────
-- Staff still can't open a trip's chat. Only a message that someone reported,
-- written by the person they reported, can be read and deleted.
drop policy if exists "staff read reported trip messages" on public.trip_messages;
create policy "staff read reported trip messages" on public.trip_messages for select
  to authenticated
  using (
    (select public.admin_has_role(array['owner', 'mod']))
    and exists (
      select 1 from public.user_reports r
      where r.content_kind = 'trip_message'
        and r.content_id = trip_messages.id::text
        and r.reported_user_id = trip_messages.from_id
    )
  );
drop policy if exists "staff delete reported trip messages" on public.trip_messages;
create policy "staff delete reported trip messages" on public.trip_messages for delete
  to authenticated
  using (
    (select public.admin_has_role(array['owner', 'mod']))
    and exists (
      select 1 from public.user_reports r
      where r.content_kind = 'trip_message'
        and r.content_id = trip_messages.id::text
        and r.reported_user_id = trip_messages.from_id
    )
  );
create index if not exists user_reports_content_idx on public.user_reports (content_kind, content_id);

drop policy if exists "staff delete check-in comments" on public.check_in_comments;
create policy "staff delete check-in comments" on public.check_in_comments for delete
  to authenticated
  using ((select public.admin_has_role(array['owner', 'mod'])));

-- ── 10) "قيّم تجربتك" reaches the team ────────────────────────────────────
-- The card only ever saved on the phone. The table has been there since 0001
-- with a three-way rating; these keep the stars and what the person wrote.
alter table public.feedback
  add column if not exists stars smallint,
  add column if not exists reasons text[],
  add column if not exists note text;
alter table public.feedback drop constraint if exists feedback_details_check;
alter table public.feedback add constraint feedback_details_check
  check (
    (stars is null or stars between 1 and 5)
    and coalesce(cardinality(reasons), 0) <= 10
    and char_length(coalesce(array_to_string(reasons, ''), '')) <= 500
    and char_length(coalesce(note, '')) <= 1000
  );

-- ═══ OPTIONAL: Upcoming trips are for friends only ═════════════════════════
-- Following needs no approval, so anyone could follow a person and read where
-- they will be and when. After this, "نلتقي؟" matches accepted friends only.
-- To keep it as it is, delete from here down to the END OPTIONAL line.
drop policy if exists "users see own trip windows and those they follow" on public.trip_windows;
drop policy if exists "users see own and friends' trip windows" on public.trip_windows;
create policy "users see own and friends' trip windows" on public.trip_windows for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.friendships f
      where (f.user_id = auth.uid() and f.friend_id = trip_windows.user_id)
         or (f.user_id = trip_windows.user_id and f.friend_id = auth.uid())
    )
  );
-- ═══ END OPTIONAL ══════════════════════════════════════════════════════════

select 'تم' as "النتيجة";
