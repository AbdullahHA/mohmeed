-- A tour guide is now a regular app user who applies from inside the app.
-- Accepting the application labels that same account as a guide, so
-- travelers message them in the app and they answer from the app. Replaces
-- 0074's anonymous web form, which created a separate login per guide and
-- never asked for a way to reach the applicant.
--
-- Safe to run more than once.

alter table public.tour_guides
  add column if not exists applicant_id uuid references public.profiles (id) on delete cascade;
create unique index if not exists tour_guides_applicant_id_idx
  on public.tour_guides (applicant_id) where applicant_id is not null;

-- Kept out of tour_guides because approved rows there are readable by every
-- signed-in user.
create table if not exists public.tour_guide_contacts (
  guide_id uuid primary key references public.tour_guides (id) on delete cascade,
  phone text not null,
  -- Guiding in Saudi Arabia needs a Ministry of Tourism licence; staff check
  -- this number before accepting.
  license_number text
);
alter table public.tour_guide_contacts enable row level security;
drop policy if exists "admins read guide contacts" on public.tour_guide_contacts;
create policy "admins read guide contacts" on public.tour_guide_contacts for select
  to authenticated
  using (public.admin_has_role(array['owner', 'mod']));
drop policy if exists "applicant reads own contact" on public.tour_guide_contacts;
create policy "applicant reads own contact" on public.tour_guide_contacts for select
  to authenticated
  using (exists (
    select 1 from public.tour_guides g where g.id = guide_id and g.applicant_id = auth.uid()
  ));

drop policy if exists "applicant reads own application" on public.tour_guides;
create policy "applicant reads own application" on public.tour_guides for select
  to authenticated
  using (applicant_id = auth.uid());

-- Applications go through the function below, so the open insert and the
-- anonymous photo upload are no longer needed.
drop policy if exists "anyone can submit a guide application" on public.tour_guides;
drop policy if exists "anyone can submit a guide photo" on storage.objects;

-- ── Applying ───────────────────────────────────────────────────────────────

create or replace function public.submit_tour_guide_application(
  _full_name text,
  _phone text,
  _license_number text,
  _destination_id text,
  _bio text,
  _languages text[],
  _specialties text[],
  _price_label text
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  existing public.tour_guides;
  result_id uuid;
  my_avatar text;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  if length(trim(coalesce(_full_name, ''))) not between 3 and 80
    or coalesce(_phone, '') !~ '^\+?[0-9]{8,15}$'
    or length(coalesce(_license_number, '')) > 40
    or length(coalesce(_bio, '')) > 1000
    or length(coalesce(_price_label, '')) > 80
    or cardinality(coalesce(_languages, '{}')) not between 1 and 10
    or cardinality(coalesce(_specialties, '{}')) > 10
    or exists (
      select 1 from unnest(coalesce(_languages, '{}') || coalesce(_specialties, '{}')) t
      where t is null or length(t) > 40
    )
  then
    raise exception 'invalid_application';
  end if;

  select * into existing from public.tour_guides where applicant_id = me for update;
  if existing.status in ('approved', 'suspended') then
    raise exception 'already_reviewed';
  end if;
  select avatar_url into my_avatar from public.profiles where id = me;

  if existing.id is null then
    insert into public.tour_guides
      (applicant_id, full_name, destination_id, bio, languages, specialties, price_label, photo_url)
    values
      (me, trim(_full_name), _destination_id, trim(coalesce(_bio, '')), _languages,
       coalesce(_specialties, '{}'), trim(coalesce(_price_label, '')), my_avatar)
    returning id into result_id;
  else
    -- Editing a pending application, or applying again after a rejection.
    update public.tour_guides set
      full_name = trim(_full_name),
      destination_id = _destination_id,
      bio = trim(coalesce(_bio, '')),
      languages = _languages,
      specialties = coalesce(_specialties, '{}'),
      price_label = trim(coalesce(_price_label, '')),
      photo_url = my_avatar,
      status = 'pending',
      submitted_at = now(),
      reviewed_at = null,
      reviewed_by = null
    where id = existing.id
    returning id into result_id;
  end if;

  insert into public.tour_guide_contacts (guide_id, phone, license_number)
  values (result_id, _phone, nullif(trim(coalesce(_license_number, '')), ''))
  on conflict (guide_id) do update
    set phone = excluded.phone, license_number = excluded.license_number;
  return result_id;
end;
$$;
revoke all on function public.submit_tour_guide_application(text, text, text, text, text, text[], text[], text) from public, anon;
grant execute on function public.submit_tour_guide_application(text, text, text, text, text, text[], text[], text) to authenticated;

-- ── Reviewing ──────────────────────────────────────────────────────────────

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower',
    'guide_application', 'guide_message'
  ));

-- _submitted_at is the version the reviewer was looking at: an applicant can
-- edit the name or licence number while the application is open on screen.
create or replace function public.review_tour_guide_application(_guide_id uuid, _approve boolean, _submitted_at timestamptz)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  guide public.tour_guides;
begin
  if not public.admin_has_role(array['owner', 'mod']) then
    raise exception 'forbidden';
  end if;
  select * into guide from public.tour_guides where id = _guide_id for update;
  if guide.id is null or guide.status <> 'pending' then
    raise exception 'not_pending';
  end if;
  if guide.submitted_at is distinct from _submitted_at then
    raise exception 'application_changed';
  end if;
  -- Applications from the old web form have no app account to label.
  if _approve and guide.applicant_id is null then
    raise exception 'no_account';
  end if;

  update public.tour_guides set
    status = case when _approve then 'approved' else 'rejected' end,
    auth_user_id = case when _approve then guide.applicant_id else auth_user_id end,
    reviewed_at = now(),
    reviewed_by = auth.uid()
  where id = _guide_id;

  if guide.applicant_id is not null then
    insert into public.notifications (user_id, type, title, body, data)
    values (
      guide.applicant_id,
      'guide_application',
      case when _approve then 'مبروك، صرت مرشد سياحي معتمد' else 'طلبك كمرشد سياحي ما انقبل' end,
      case when _approve
        then 'ملفك ظهر في دليل المرشدين، والمسافرين يقدرون يراسلونك من الحين.'
        else 'تقدر تعدّل بياناتك وتقدّم مرة ثانية.' end,
      jsonb_build_object('guideId', _guide_id, 'approved', _approve)
    );
  end if;
end;
$$;
revoke all on function public.review_tour_guide_application(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.review_tour_guide_application(uuid, boolean, timestamptz) to authenticated;

-- A guide may edit their own listing, but not whose it is. Without this they
-- could hand it to another user, who would then show as an approved guide and
-- receive the travellers' message notifications.
create or replace function public.pin_tour_guide_identity()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    new.id := old.id;
    new.applicant_id := old.applicant_id;
  end if;
  return new;
end;
$$;
drop trigger if exists tour_guides_pin_identity on public.tour_guides;
create trigger tour_guides_pin_identity
  before update on public.tour_guides
  for each row execute function public.pin_tour_guide_identity();

-- ── Messaging ──────────────────────────────────────────────────────────────

-- Whether either side of a conversation blocked the other. Security definer
-- because a user can only read the blocks they made themselves. Takes the
-- guide's row id and answers only about the caller's own conversations.
create or replace function public.guide_chat_blocked(_guide_id uuid, _tourist_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.tour_guides g
    join public.blocked_users b
      on (b.blocker_id = g.auth_user_id and b.blocked_id = _tourist_id)
      or (b.blocker_id = _tourist_id and b.blocked_id = g.auth_user_id)
    where g.id = _guide_id and auth.uid() in (_tourist_id, g.auth_user_id)
  );
$$;
revoke all on function public.guide_chat_blocked(uuid, uuid) from public, anon;
grant execute on function public.guide_chat_blocked(uuid, uuid) to authenticated;

drop policy if exists "tourist starts own conversations" on public.tour_guide_conversations;
create policy "tourist starts own conversations" on public.tour_guide_conversations for insert
  to authenticated
  with check (
    tourist_user_id = auth.uid()
    and exists (
      select 1 from public.tour_guides g
      where g.id = guide_id and g.status = 'approved' and g.auth_user_id is distinct from auth.uid()
    )
    and not public.guide_chat_blocked(guide_id, tourist_user_id)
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
        and not public.guide_chat_blocked(c.guide_id, c.tourist_user_id)
    )
  );

-- Also stops a suspended guide from sending, which 0074 allowed.
drop policy if exists "guide posts in own conversation" on public.tour_guide_messages;
create policy "guide posts in own conversation" on public.tour_guide_messages for insert
  to authenticated
  with check (
    sender_type = 'guide'
    and exists (
      select 1 from public.tour_guide_conversations c
      join public.tour_guides g on g.id = c.guide_id
      where c.id = conversation_id and g.auth_user_id = auth.uid() and g.id = sender_id
        and g.status = 'approved'
        and not public.guide_chat_blocked(c.guide_id, c.tourist_user_id)
    )
  );

-- One unread notification per conversation, so a burst of messages doesn't
-- fill the list.
create or replace function public.notify_tour_guide_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  tourist uuid;
  guide public.tour_guides;
  recipient uuid;
  sender_name text;
begin
  select c.tourist_user_id into tourist from public.tour_guide_conversations c where c.id = new.conversation_id;
  select g.* into guide from public.tour_guides g
    join public.tour_guide_conversations c on c.guide_id = g.id
    where c.id = new.conversation_id;
  if new.sender_type = 'tourist' then
    recipient := guide.applicant_id;
    select name into sender_name from public.profiles where id = tourist;
  else
    recipient := tourist;
    sender_name := guide.full_name;
  end if;
  if recipient is null or exists (
    select 1 from public.notifications n
    where n.user_id = recipient and n.type = 'guide_message' and not n.read
      and n.data ->> 'conversationId' = new.conversation_id::text
  ) then
    return new;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (
    recipient,
    'guide_message',
    'رسالة من ' || coalesce(sender_name, 'مستخدم'),
    left(new.body, 120),
    jsonb_build_object(
      'conversationId', new.conversation_id,
      'guideId', guide.id,
      'name', coalesce(sender_name, 'مستخدم'),
      'asGuide', new.sender_type = 'tourist'
    )
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_tour_guide_message on public.tour_guide_messages;
create trigger trg_notify_tour_guide_message
  after insert on public.tour_guide_messages
  for each row execute function public.notify_tour_guide_message();
