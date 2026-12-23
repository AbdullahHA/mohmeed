-- يلا نسافر: travel communities. Photos and replies in a group, a notification
-- when someone replies to you, a look at the group before joining, and the city
-- each group is about.
--
-- Safe to run more than once, and with app 1.0.0 still in use.

-- 1) The city whose places, events and guides show inside the group. Empty for
-- groups that are not about one city.
alter table public.communities
  add column if not exists destination_id text references public.destinations(id) on delete set null;
-- The group's photo folder. Not its id: that can be Arabic, which storage refuses.
alter table public.communities add column if not exists media_key uuid not null default gen_random_uuid();
create unique index if not exists communities_media_key_idx on public.communities (media_key);

-- 2) Photos and replies. A photo message keeps the word "صورة" as its text,
-- which is what 1.0.0 shows.
alter table public.community_messages add column if not exists image_path text;
alter table public.community_messages
  add column if not exists reply_to uuid references public.community_messages(id) on delete set null;
create index if not exists community_messages_latest_idx on public.community_messages (community_id, at desc);
create index if not exists community_messages_reply_idx on public.community_messages (reply_to) where reply_to is not null;

alter table public.community_messages drop constraint if exists community_messages_image_path_check;
alter table public.community_messages add constraint community_messages_image_path_check
  check (length(image_path) <= 300);

-- A message can only show its own sender's photo, {media_key}/{sender}/{file},
-- and quote a message from the same group.
create or replace function public.check_community_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.image_path is not null and not exists (
    select 1 from public.communities c
    where c.id = new.community_id and starts_with(new.image_path, c.media_key || '/' || new.from_id || '/')
  ) then
    raise exception 'invalid_photo';
  end if;
  if new.reply_to is not null and not exists (
    select 1 from public.community_messages m where m.id = new.reply_to and m.community_id = new.community_id
  ) then
    new.reply_to := null;
  end if;
  return new;
end;
$$;
revoke all on function public.check_community_message() from public, anon, authenticated;
drop trigger if exists trg_check_community_message on public.community_messages;
create trigger trg_check_community_message
  before insert on public.community_messages
  for each row execute function public.check_community_message();

-- People can take back what they wrote.
drop policy if exists "authors delete own community messages" on public.community_messages;
create policy "authors delete own community messages" on public.community_messages for delete
  to authenticated using (from_id = auth.uid());

-- 3) "رد عليك فلان". One unread notification per sender and group.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower',
    'guide_application', 'guide_message', 'direct_message', 'community_reply'
  ));

create or replace function public.notify_community_reply()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author uuid;
  sender_name text;
  group_name text;
begin
  select m.from_id into author from public.community_messages m where m.id = new.reply_to;
  if author is null or author = new.from_id then return new; end if;
  -- Nothing to someone who left the group, or when either blocked the other.
  if not exists (
    select 1 from public.community_members cm where cm.community_id = new.community_id and cm.profile_id = author
  ) or exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = author and b.blocked_id = new.from_id) or (b.blocker_id = new.from_id and b.blocked_id = author)
  ) or exists (
    select 1 from public.notifications n
    where n.user_id = author and n.type = 'community_reply' and not n.read
      and n.data ->> 'senderId' = new.from_id::text and n.data ->> 'communityId' = new.community_id
  ) then
    return new;
  end if;
  select p.name into sender_name from public.profiles p where p.id = new.from_id;
  select c.name into group_name from public.communities c where c.id = new.community_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (
    author,
    'community_reply',
    coalesce(sender_name, 'عضو') || ' رد عليك في ' || coalesce(group_name, 'المجتمع'),
    left(new.text, 120),
    jsonb_build_object('senderId', new.from_id, 'communityId', new.community_id)
  );
  return new;
end;
$$;
revoke all on function public.notify_community_reply() from public, anon, authenticated;
drop trigger if exists trg_notify_community_reply on public.community_messages;
create trigger trg_notify_community_reply
  after insert on public.community_messages
  for each row when (new.reply_to is not null)
  execute function public.notify_community_reply();

-- 4) Member counts, for guests too, without downloading every membership.
create or replace function public.community_member_counts()
returns table (community_id text, members bigint)
language sql
stable
security definer set search_path = public
as $$
  select m.community_id, count(*) from public.community_members m group by m.community_id;
$$;
revoke all on function public.community_member_counts() from public;
grant execute on function public.community_member_counts() to anon, authenticated;

-- 5) The last few messages, for someone signed in who hasn't joined yet. First
-- names only and no photos: just enough to see what the group talks about.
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
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = m.from_id)
         or (b.blocker_id = m.from_id and b.blocked_id = auth.uid())
    )
  order by m.at desc
  limit 5;
$$;
revoke all on function public.community_preview(text) from public, anon;
grant execute on function public.community_preview(text) to authenticated;

-- 6) Where the photos are kept. Private: only members open them, and the team
-- when a photo is reported.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-chat', 'community-chat', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_community_photo_member(_media_key text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.communities c
    join public.community_members m on m.community_id = c.id
    where c.media_key::text = _media_key and m.profile_id = auth.uid()
  );
$$;
revoke all on function public.is_community_photo_member(text) from public, anon;
grant execute on function public.is_community_photo_member(text) to authenticated;

drop policy if exists "members read community photos" on storage.objects;
create policy "members read community photos" on storage.objects for select
  to authenticated using (
    bucket_id = 'community-chat'
    and (public.is_community_photo_member((storage.foldername(name))[1]) or public.admin_has_role(array['owner', 'mod']))
  );

drop policy if exists "members upload community photos" on storage.objects;
create policy "members upload community photos" on storage.objects for insert
  to authenticated with check (
    bucket_id = 'community-chat'
    and public.is_community_photo_member((storage.foldername(name))[1])
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "sender or staff delete community photos" on storage.objects;
create policy "sender or staff delete community photos" on storage.objects for delete
  to authenticated using (
    bucket_id = 'community-chat'
    and ((storage.foldername(name))[2] = auth.uid()::text or public.admin_has_role(array['owner', 'mod']))
  );

-- 7) Deleting an account removes its group photos as well. Same function as
-- 0084, plus the new bucket next to 'trip-chat'.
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

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
