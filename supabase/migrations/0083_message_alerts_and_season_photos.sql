-- 1) A private message between friends now notifies the other person. Friend
--    requests, trips and guide chats already did; direct_messages never had a
--    trigger, so a friend's message was only seen by opening the app.
-- 2) "لفتات الموسم" on the home screen moves from a list inside the app to a
--    table the dashboard manages, with a real photo and the months it shows in.
-- 3) Photos picked in the dashboard from open-licence libraries are copied to
--    our storage, and the photographer and licence are kept for the credits list
--    in the app (most of these licences require showing them).
--
-- Safe to re-run: idempotent.

-- ── Private messages ──────────────────────────────────────────────────────

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower',
    'guide_application', 'guide_message', 'direct_message'
  ));

-- One unread notification per sender, so a burst of messages doesn't fill the
-- list. The app marks it read when that chat is open.
create or replace function public.notify_direct_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  sender_name text;
begin
  if exists (
    select 1 from public.notifications n
    where n.user_id = new.recipient_id and n.type = 'direct_message' and not n.read
      and n.data ->> 'senderId' = new.sender_id::text
  ) then
    return new;
  end if;
  select name into sender_name from public.profiles where id = new.sender_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (
    new.recipient_id,
    'direct_message',
    'رسالة من ' || coalesce(sender_name, 'مستخدم'),
    -- These two are stored as codes the chat screen turns into cards.
    case
      when new.text like '\_\_PLACE\_SHARE\_\_:%' then 'شارك معك مكان'
      when new.text like '\_\_LOCATION\_SHARE\_\_:%' then 'شارك موقعه معك'
      else left(new.text, 120)
    end,
    jsonb_build_object('senderId', new.sender_id)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_direct_message on public.direct_messages;
create trigger trg_notify_direct_message
  after insert on public.direct_messages
  for each row execute function public.notify_direct_message();

-- ── لفتات الموسم ──────────────────────────────────────────────────────────

create table if not exists public.seasonal_highlights (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 40),
  -- Null shows the destination's own photo.
  image_url text,
  destination_id text not null references public.destinations (id) on delete cascade,
  -- Months it appears in, 1-12. Empty means all year.
  months int[] not null default '{}' check (months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.seasonal_highlights enable row level security;

drop policy if exists "active seasonal highlights are publicly readable" on public.seasonal_highlights;
create policy "active seasonal highlights are publicly readable" on public.seasonal_highlights for select
  using (is_active);

drop policy if exists "admins manage seasonal highlights" on public.seasonal_highlights;
create policy "admins manage seasonal highlights" on public.seasonal_highlights for all
  to authenticated
  using (public.admin_has_role(array['owner', 'editor']))
  with check (public.admin_has_role(array['owner', 'editor']));

grant select on public.seasonal_highlights to anon, authenticated;
grant insert, update, delete on public.seasonal_highlights to authenticated;

-- The six the app shipped with, each only if its destination still exists.
insert into public.seasonal_highlights (label, destination_id, months, sort_order)
select v.label, v.destination_id, v.months, v.sort_order
from (values
  ('مهرجان شتاء العلا', 'alula', array[12, 1, 2, 3], 1),
  ('فعاليات بوليفارد الرياض', 'riyadh', array[10, 11, 12, 1, 2, 3], 2),
  ('أمسيات كورنيش جدة', 'jeddah', array[11, 12, 1, 2, 3, 4], 3),
  ('موسم الغوص بالأحمر', 'redsea', array[]::int[], 4),
  ('طقس أبها المنعش', 'abha', array[5, 6, 7, 8, 9], 5),
  ('صيف ماربيا', 'marbella', array[5, 6, 7, 8, 9], 6)
) as v(label, destination_id, months, sort_order)
join public.destinations d on d.id = v.destination_id
where not exists (select 1 from public.seasonal_highlights);

-- ── Licensed photos ───────────────────────────────────────────────────────

create table if not exists public.image_credits (
  -- The photo as used in image_url columns: our own copy, or Unsplash's address
  -- (their rules require showing it from their servers).
  image_url text primary key,
  title text not null default '' check (char_length(title) <= 300),
  author text not null check (char_length(author) between 1 and 200),
  author_url text check (author_url ~ '^https?://'),
  license text not null check (char_length(license) between 1 and 60),
  license_url text check (license_url ~ '^https?://'),
  source_url text not null check (source_url ~ '^https?://'),
  created_at timestamptz not null default now()
);

alter table public.image_credits enable row level security;

drop policy if exists "image credits are publicly readable" on public.image_credits;
create policy "image credits are publicly readable" on public.image_credits for select using (true);

drop policy if exists "admins add image credits" on public.image_credits;
create policy "admins add image credits" on public.image_credits for insert
  to authenticated
  with check (public.admin_has_role(array['owner', 'editor', 'mod']));

grant select on public.image_credits to anon, authenticated;
grant insert on public.image_credits to authenticated;

-- Only photos in use now: one that was picked and never saved isn't listed.
create or replace function public.used_image_credits()
returns table (title text, author text, author_url text, license text, license_url text, source_url text)
language sql
stable
set search_path = public
as $$
  select c.title, c.author, c.author_url, c.license, c.license_url, c.source_url
  from public.image_credits c
  where exists (select 1 from public.destinations d where d.image_url = c.image_url)
     or exists (select 1 from public.places p where p.image_url = c.image_url)
     or exists (select 1 from public.seasonal_highlights h where h.image_url = c.image_url and h.is_active)
  order by c.author, c.title;
$$;
grant execute on function public.used_image_credits() to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dashboard-photos', 'dashboard-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "anyone can view dashboard photos" on storage.objects;
create policy "anyone can view dashboard photos" on storage.objects for select
  using (bucket_id = 'dashboard-photos');

drop policy if exists "admins add dashboard photos" on storage.objects;
create policy "admins add dashboard photos" on storage.objects for insert
  to authenticated
  with check (bucket_id = 'dashboard-photos' and public.admin_has_role(array['owner', 'editor', 'mod']));

select 'تم' as "النتيجة";
