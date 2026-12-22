-- "تجربة المرشدين السياحيين" (tour guides) MVP backend.
--
-- Tour guides are NOT regular app users and do NOT reuse public.profiles.
-- They start as a public, unauthenticated web-form submission (admin-web,
-- built separately) in status='pending'. An admin approves/rejects them
-- from admin-web. Only on approval does a guide get a real Supabase Auth
-- account (provisioned by the approve-tour-guide edge function, service
-- role) so they can log into a small guide portal (admin-web, separate) to
-- reply to conversations and edit their own profile.
--
-- Naming note: public.guide_messages / "guide-chat" already exist
-- (0001_init.sql) for an unrelated feature — the AI travel-assistant chat
-- ("سند"), keyed by profile_id with from_id 'me'|'guide'. To avoid any
-- confusion/collision with that, this human-tour-guide chat uses
-- tour_guide_conversations / tour_guide_messages, not guide_conversations/
-- guide_messages.
--
-- Safe to re-run: every statement is idempotent.

-- ──────────────────────────────────────────────────────────────────────────
-- tour_guides
-- ──────────────────────────────────────────────────────────────────────────
create table if not exists public.tour_guides (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  bio text not null default '',
  -- Same convention as destinations/places/trip_packages (0001_init,
  -- 0071): a text id into public.destinations. "on delete restrict"
  -- (rather than this codebase's usual "on delete cascade" for
  -- destination_id) is a deliberate deviation here: cascading would
  -- silently delete a guide's whole profile, reviews and conversations —
  -- including a live auth.users account — just because an admin removed a
  -- destination row. Restrict forces that to be a conscious, visible
  -- failure instead.
  destination_id text not null references public.destinations (id) on delete restrict,
  languages text[] not null default '{}',
  specialties text[] not null default '{}',
  -- Free-form, informational only — no payment processing in this phase.
  price_label text not null default '',
  photo_url text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended')),
  -- Set only once approved, by the approve-tour-guide edge function
  -- (service role). Nullable until then.
  auth_user_id uuid references auth.users (id) on delete set null,
  -- The login email the guide account was provisioned with; kept here so
  -- admin-web can display/resend without needing auth.admin lookups.
  login_email text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  -- Query-time aggregation would mean every directory listing has to
  -- re-aggregate guide_reviews per guide; kept as columns maintained by a
  -- trigger (same pattern as support_tickets.updated_at via
  -- touch_support_ticket, 0039) so the directory list is a plain select.
  rating_avg numeric(2, 1) not null default 0,
  rating_count int not null default 0
);

create unique index if not exists tour_guides_auth_user_id_idx
  on public.tour_guides (auth_user_id) where auth_user_id is not null;
create index if not exists tour_guides_status_idx on public.tour_guides (status);
create index if not exists tour_guides_destination_id_idx on public.tour_guides (destination_id);

alter table public.tour_guides enable row level security;

-- RLS can only gate whether a row is touchable at all, not which columns
-- change within an allowed write — Postgres has no declarative
-- column-level USING/CHECK. So column-level protection (an anonymous
-- applicant can't self-approve; an approved guide can't rewrite their own
-- status, destination, rating, or auth link) is enforced here with a
-- BEFORE INSERT/UPDATE trigger, not by RLS alone. auth.role() =
-- 'service_role' lets the approve-tour-guide edge function (and any other
-- service-role write) through untouched; public.is_admin() lets admin-web
-- through untouched.
create or replace function public.guard_tour_guide_write()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and (auth.role() = 'service_role' or public.is_admin() or old.auth_user_id is distinct from auth.uid()) then
    -- Not a genuine "guide editing their own row via their own RLS-gated
    -- update" case: either a trusted service-role/admin write, or — just as
    -- important — a security-definer internal write that targets a row
    -- the current caller doesn't even own (e.g. refresh_guide_rating()
    -- syncing tour_guides.rating_avg/rating_count after a review by some
    -- unrelated tourist). RLS's own UPDATE policy already means no other
    -- untrusted caller could reach this trigger for a row they don't own
    -- in the first place, so there is nothing to protect against here —
    -- and without this carve-out, every legitimate internal update from
    -- another trigger would get silently reverted by the block below.
    return new;
  end if;
  if tg_op = 'INSERT' and (auth.role() = 'service_role' or public.is_admin()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- A public, unauthenticated submission (or a signed-in tourist using
    -- the same form) can only ever create a fresh pending application —
    -- never self-approve, never claim an auth account, rating, or review
    -- history that doesn't exist yet.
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

  -- UPDATE: the only non-admin, non-service caller who can reach this row
  -- at all (per RLS below) is the guide themself, editing their own
  -- profile. They may change bio/specialties/price_label/photo_url only —
  -- full_name, languages and destination_id are treated as identity/scope
  -- facts that should require admin re-review, same call the task
  -- description explicitly left open for destination_id, applied
  -- consistently to the other identity-ish fields too.
  new.full_name := old.full_name;
  new.languages := old.languages;
  new.destination_id := old.destination_id;
  new.status := old.status;
  new.auth_user_id := old.auth_user_id;
  new.login_email := old.login_email;
  new.submitted_at := old.submitted_at;
  new.reviewed_at := old.reviewed_at;
  new.reviewed_by := old.reviewed_by;
  new.rating_avg := old.rating_avg;
  new.rating_count := old.rating_count;
  return new;
end;
$$;

drop trigger if exists tour_guides_guard_write on public.tour_guides;
create trigger tour_guides_guard_write
  before insert or update on public.tour_guides
  for each row execute function public.guard_tour_guide_write();

-- Public directory: approved guides only, signed-in tourists only (no
-- anon read — matches how every other "browse" read in this app is scoped
-- `to authenticated`, and the task's own wording).
drop policy if exists "approved guides are public to signed-in users" on public.tour_guides;
create policy "approved guides are public to signed-in users" on public.tour_guides for select
  to authenticated
  using (status = 'approved');

-- A guide reads their own row regardless of status (so a suspended guide's
-- portal can at least show them why they're locked out).
drop policy if exists "guide reads own profile" on public.tour_guides;
create policy "guide reads own profile" on public.tour_guides for select
  to authenticated
  using (auth_user_id = auth.uid());

-- The public, unauthenticated registration form. anon is the real actor
-- here (no login); authenticated is also allowed in case a signed-in
-- tourist lands on the same public form. Real safety is the trigger above,
-- not this check — a crafted payload can't buy itself anything beyond a
-- pending row no matter what it sends.
drop policy if exists "anyone can submit a guide application" on public.tour_guides;
create policy "anyone can submit a guide application" on public.tour_guides for insert
  to anon, authenticated
  with check (true);

-- A guide edits their own row (trigger above restricts this to
-- bio/specialties/price_label/photo_url in practice).
drop policy if exists "guide updates own profile" on public.tour_guides;
create policy "guide updates own profile" on public.tour_guides for update
  to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- Admins: full control, including status transitions (approve/reject/
-- suspend) and editing any field. Scoped to owner/mod, the same role pair
-- 0047/0057 already use for the closest analog in this codebase
-- (communities/community-requests moderation). admin_has_role() is
-- security definer (0057) so this doesn't reintroduce the is_admin
-- column-read trap documented in docs/daily-audit-log.md.
drop policy if exists "admins manage tour guides" on public.tour_guides;
create policy "admins manage tour guides" on public.tour_guides for all
  to authenticated
  using (public.admin_has_role(array['owner', 'mod']))
  with check (public.admin_has_role(array['owner', 'mod']));

-- ──────────────────────────────────────────────────────────────────────────
-- guide_reviews
-- ──────────────────────────────────────────────────────────────────────────
create table if not exists public.guide_reviews (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.tour_guides (id) on delete cascade,
  -- Nullable: MVP ships with a handful of real-but-editorially-entered
  -- review rows (no "leave a review after a completed trip" flow yet, per
  -- the task), which may not have a real tourist behind them. Future real
  -- reviews from the chat flow will always set this to auth.uid().
  tourist_user_id uuid references public.profiles (id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists guide_reviews_guide_id_idx on public.guide_reviews (guide_id);

alter table public.guide_reviews enable row level security;

-- Reviews for a guide are visible to the same audience that can see the
-- guide's profile at all. The explicit status check here is intentionally
-- redundant with tour_guides' own "approved guides are public" policy
-- (which also applies to the exists() subquery under this same evaluating
-- role) — kept explicit rather than relying solely on composition, in case
-- tour_guides' policies change later.
drop policy if exists "reviews of approved guides are public" on public.guide_reviews;
create policy "reviews of approved guides are public" on public.guide_reviews for select
  to authenticated
  using (
    exists (
      select 1 from public.tour_guides g
      where g.id = guide_reviews.guide_id and g.status = 'approved'
    )
  );

-- Schema is future-proofed for a real tourist to leave their own review
-- (no eligibility gate like "only after a completed trip" yet — the task
-- explicitly says that flow isn't needed for this MVP).
drop policy if exists "tourist posts own review" on public.guide_reviews;
create policy "tourist posts own review" on public.guide_reviews for insert
  to authenticated
  with check (
    tourist_user_id = auth.uid()
    and exists (
      select 1 from public.tour_guides g
      where g.id = guide_reviews.guide_id and g.status = 'approved'
    )
  );

drop policy if exists "admins manage reviews" on public.guide_reviews;
create policy "admins manage reviews" on public.guide_reviews for all
  to authenticated
  using (public.admin_has_role(array['owner', 'mod']))
  with check (public.admin_has_role(array['owner', 'mod']));

-- Keeps tour_guides.rating_avg/rating_count in sync so the directory list
-- never has to aggregate guide_reviews itself.
create or replace function public.refresh_guide_rating()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    update public.tour_guides g set
      rating_avg = coalesce((select round(avg(r.rating)::numeric, 1) from public.guide_reviews r where r.guide_id = old.guide_id), 0),
      rating_count = (select count(*) from public.guide_reviews r where r.guide_id = old.guide_id)
    where g.id = old.guide_id;
    return old;
  end if;

  update public.tour_guides g set
    rating_avg = coalesce((select round(avg(r.rating)::numeric, 1) from public.guide_reviews r where r.guide_id = new.guide_id), 0),
    rating_count = (select count(*) from public.guide_reviews r where r.guide_id = new.guide_id)
  where g.id = new.guide_id;

  if tg_op = 'UPDATE' and old.guide_id is distinct from new.guide_id then
    update public.tour_guides g set
      rating_avg = coalesce((select round(avg(r.rating)::numeric, 1) from public.guide_reviews r where r.guide_id = old.guide_id), 0),
      rating_count = (select count(*) from public.guide_reviews r where r.guide_id = old.guide_id)
    where g.id = old.guide_id;
  end if;

  return new;
end;
$$;

drop trigger if exists guide_reviews_refresh_rating on public.guide_reviews;
create trigger guide_reviews_refresh_rating
  after insert or update or delete on public.guide_reviews
  for each row execute function public.refresh_guide_rating();

-- ──────────────────────────────────────────────────────────────────────────
-- tour_guide_conversations / tour_guide_messages (realtime chat)
-- ──────────────────────────────────────────────────────────────────────────
create table if not exists public.tour_guide_conversations (
  id uuid primary key default gen_random_uuid(),
  tourist_user_id uuid not null references public.profiles (id) on delete cascade,
  guide_id uuid not null references public.tour_guides (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (tourist_user_id, guide_id)
);

create index if not exists tour_guide_conversations_tourist_idx on public.tour_guide_conversations (tourist_user_id);
create index if not exists tour_guide_conversations_guide_idx on public.tour_guide_conversations (guide_id);

alter table public.tour_guide_conversations enable row level security;

drop policy if exists "tourist reads own conversations" on public.tour_guide_conversations;
create policy "tourist reads own conversations" on public.tour_guide_conversations for select
  to authenticated
  using (tourist_user_id = auth.uid());

-- "بدء محادثة" — a tourist can only ever open a conversation with a guide
-- who is actually approved/visible to them right now.
drop policy if exists "tourist starts own conversations" on public.tour_guide_conversations;
create policy "tourist starts own conversations" on public.tour_guide_conversations for insert
  to authenticated
  with check (
    tourist_user_id = auth.uid()
    and exists (select 1 from public.tour_guides g where g.id = guide_id and g.status = 'approved')
  );

drop policy if exists "guide reads own conversations" on public.tour_guide_conversations;
create policy "guide reads own conversations" on public.tour_guide_conversations for select
  to authenticated
  using (
    exists (select 1 from public.tour_guides g where g.id = tour_guide_conversations.guide_id and g.auth_user_id = auth.uid())
  );

-- No update/delete policy for tourist or guide: last_message_at is only
-- ever advanced by the trigger below (security definer, bypasses RLS), and
-- there's no "archive/delete a conversation" feature in this MVP.
drop policy if exists "admins manage guide conversations" on public.tour_guide_conversations;
create policy "admins manage guide conversations" on public.tour_guide_conversations for all
  to authenticated
  using (public.admin_has_role(array['owner', 'mod', 'support']))
  with check (public.admin_has_role(array['owner', 'mod', 'support']));

create table if not exists public.tour_guide_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.tour_guide_conversations (id) on delete cascade,
  sender_type text not null check (sender_type in ('tourist', 'guide')),
  -- Deliberately no FK: depending on sender_type this is either a
  -- profiles.id (tourist) or a tour_guides.id (guide) — a single column
  -- can't target two tables declaratively. Correctness is enforced by the
  -- insert policies below, which check sender_id against the matching
  -- table for the given sender_type.
  sender_id uuid not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists tour_guide_messages_conversation_idx
  on public.tour_guide_messages (conversation_id, created_at);

alter table public.tour_guide_messages enable row level security;

-- Same reasoning as tour_guides' trigger: RLS can gate the UPDATE row, but
-- not which columns change within it. The only legitimate non-admin update
-- to a message is a participant marking it read, so everything else snaps
-- back to its old value.
create or replace function public.guard_tour_guide_message_update()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;
  new.conversation_id := old.conversation_id;
  new.sender_type := old.sender_type;
  new.sender_id := old.sender_id;
  new.body := old.body;
  new.created_at := old.created_at;
  return new;
end;
$$;

drop trigger if exists tour_guide_messages_guard_update on public.tour_guide_messages;
create trigger tour_guide_messages_guard_update
  before update on public.tour_guide_messages
  for each row execute function public.guard_tour_guide_message_update();

drop policy if exists "tourist reads own conversation messages" on public.tour_guide_messages;
create policy "tourist reads own conversation messages" on public.tour_guide_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.tour_guide_conversations c
      where c.id = tour_guide_messages.conversation_id and c.tourist_user_id = auth.uid()
    )
  );

drop policy if exists "tourist posts in own conversation" on public.tour_guide_messages;
create policy "tourist posts in own conversation" on public.tour_guide_messages for insert
  to authenticated
  with check (
    sender_type = 'tourist'
    and sender_id = auth.uid()
    and exists (
      select 1 from public.tour_guide_conversations c
      where c.id = conversation_id and c.tourist_user_id = auth.uid()
    )
  );

drop policy if exists "guide reads own conversation messages" on public.tour_guide_messages;
create policy "guide reads own conversation messages" on public.tour_guide_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.tour_guide_conversations c
      join public.tour_guides g on g.id = c.guide_id
      where c.id = tour_guide_messages.conversation_id and g.auth_user_id = auth.uid()
    )
  );

drop policy if exists "guide posts in own conversation" on public.tour_guide_messages;
create policy "guide posts in own conversation" on public.tour_guide_messages for insert
  to authenticated
  with check (
    sender_type = 'guide'
    and exists (
      select 1 from public.tour_guide_conversations c
      join public.tour_guides g on g.id = c.guide_id
      where c.id = conversation_id and g.auth_user_id = auth.uid() and g.id = sender_id
    )
  );

-- Either participant may mark messages in their own conversation read
-- (the trigger above is what actually limits this to read_at only).
drop policy if exists "participant marks messages read" on public.tour_guide_messages;
create policy "participant marks messages read" on public.tour_guide_messages for update
  to authenticated
  using (
    exists (
      select 1 from public.tour_guide_conversations c
      where c.id = tour_guide_messages.conversation_id and c.tourist_user_id = auth.uid()
    )
    or exists (
      select 1 from public.tour_guide_conversations c
      join public.tour_guides g on g.id = c.guide_id
      where c.id = tour_guide_messages.conversation_id and g.auth_user_id = auth.uid()
    )
  )
  with check (true);

drop policy if exists "admins manage guide messages" on public.tour_guide_messages;
create policy "admins manage guide messages" on public.tour_guide_messages for all
  to authenticated
  using (public.admin_has_role(array['owner', 'mod', 'support']))
  with check (public.admin_has_role(array['owner', 'mod', 'support']));

-- Keeps last_message_at honest for conversation-list sorting, same pattern
-- as touch_support_ticket (0039).
create or replace function public.touch_tour_guide_conversation()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.tour_guide_conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists tour_guide_messages_touch_conversation on public.tour_guide_messages;
create trigger tour_guide_messages_touch_conversation
  after insert on public.tour_guide_messages
  for each row execute function public.touch_tour_guide_conversation();

-- Realtime: the mobile app subscribes via postgres_changes the same way
-- SupportTicketScreen.tsx does for support_messages/support_tickets
-- (0064_realtime_polls_likes_support.sql is the matching precedent).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tour_guide_messages'
  ) then
    alter publication supabase_realtime add table public.tour_guide_messages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tour_guide_conversations'
  ) then
    alter publication supabase_realtime add table public.tour_guide_conversations;
  end if;
end $$;

-- ──────────────────────────────────────────────────────────────────────────
-- Storage: guide profile photos
-- ──────────────────────────────────────────────────────────────────────────
-- Same shape as covers/avatars (0007, 0045): a public bucket, size/mime
-- capped like every other bucket (0055). Public-write (anon insert) is
-- deliberate here, not an oversight: the registration form that uploads
-- this photo is itself public/unauthenticated by product design, so there
-- is no "owner" to scope the upload to yet. Capped at 10MB/images-only, so
-- the only residual risk is storage-space spam from anonymous junk
-- uploads, not a billing-drain or data-leak vector — flagged in the
-- handoff summary as a follow-up to watch, not something blocking this.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tour-guide-photos', 'tour-guide-photos', true,
  10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "anyone can view guide photos" on storage.objects;
create policy "anyone can view guide photos"
  on storage.objects for select
  using (bucket_id = 'tour-guide-photos');

drop policy if exists "anyone can submit a guide photo" on storage.objects;
create policy "anyone can submit a guide photo"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'tour-guide-photos');

-- Once approved, a guide can replace their own photo in the guide portal.
-- Convention: upload under `<tour_guide_id>/<filename>` so this folder
-- check can match it to their own row — the registration-time upload (no
-- tour_guides.id exists yet) doesn't need to follow this convention, the
-- guide portal's own re-upload does.
drop policy if exists "guide manages own photo" on storage.objects;
create policy "guide manages own photo"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'tour-guide-photos'
    and exists (
      select 1 from public.tour_guides g
      where g.auth_user_id = auth.uid() and g.id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'tour-guide-photos'
    and exists (
      select 1 from public.tour_guides g
      where g.auth_user_id = auth.uid() and g.id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "admins manage guide photos" on storage.objects;
create policy "admins manage guide photos"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'tour-guide-photos' and public.is_admin())
  with check (bucket_id = 'tour-guide-photos' and public.is_admin());
