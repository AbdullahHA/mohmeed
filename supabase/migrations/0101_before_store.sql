-- يلا نسافر (Yall Travel): ملف السيرفر لنسخة 1.0.7
-- Works with every app version in use. Safe to run more than once. Run after 0100.

-- ── 1) Alerts ─────────────────────────────────────────────────────────────
-- A chat between two people rings for every message. Trips and communities
-- stay at one ring every ten minutes.
create or replace function private.one_alert_per_chat() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  keys text[] := case new.type
    when 'direct_message' then array['senderId']
    when 'trip_message' then array['tripId']
    when 'guide_message' then array['conversationId']
    when 'community_reply' then array['communityId', 'senderId']
    when 'staff_alert' then array['kind']
  end;
  quiet interval := case when new.type in ('direct_message', 'guide_message') then interval '5 seconds' else interval '10 minutes' end;
  recent uuid;
begin
  if keys is null then return new; end if;
  select n.id into recent from public.notifications n
  where n.user_id = new.user_id and n.type = new.type and not n.read
    and n.created_at > now() - quiet
    and (select bool_and(n.data ->> k is not distinct from new.data ->> k) from unnest(keys) k)
  order by n.created_at desc limit 1;
  if recent is not null then
    update public.notifications set title = new.title, body = new.body, data = new.data where id = recent;
    return null;
  end if;
  delete from public.notifications n
  where n.user_id = new.user_id and n.type = new.type and not n.read
    and (select bool_and(n.data ->> k is not distinct from new.data ->> k) from unnest(keys) k);
  return new;
end;
$$;
revoke all on function private.one_alert_per_chat() from public, anon, authenticated;

-- An alert remembers its message, so it goes when the message is deleted.
do $$
declare
  f record;
  d text;
begin
  for f in select * from (values
    ('public.notify_direct_message()', $q$'senderId', new.sender_id$q$),
    ('public.notify_trip_message()', $q$'senderId', new.from_id$q$),
    ('public.notify_community_reply()', $q$'senderId', new.from_id$q$),
    ('public.notify_tour_guide_message()', $q$'conversationId', new.conversation_id$q$)
  ) as x (name, part) loop
    d := pg_get_functiondef(f.name::regprocedure);
    if position('messageId' in d) = 0 then
      if position(f.part in d) = 0 then raise exception 'unexpected %', f.name; end if;
      execute replace(d, f.part, f.part || $q$, 'messageId', new.id$q$);
    end if;
  end loop;
end $$;
create index if not exists notifications_message_idx on public.notifications ((data ->> 'messageId')) where data ? 'messageId';

create or replace function private.forget_message_alerts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.notifications n where n.data ? 'messageId' and n.data ->> 'messageId' = old.id::text;
  return null;
exception when others then
  -- The message is deleted whatever happens here.
  raise warning 'message alerts not removed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.forget_message_alerts() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['direct_messages', 'trip_messages', 'community_messages', 'tour_guide_messages'] loop
    execute format('drop trigger if exists trg_forget_message_alerts on public.%I', t);
    execute format('create trigger trg_forget_message_alerts after delete on public.%I for each row execute function private.forget_message_alerts()', t);
  end loop;
end $$;

-- The other person hears about an undone payment, as they heard about it.
create or replace function private.notify_settlement_undone() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  trip record;
  writer text;
  other uuid := case when auth.uid() = old.from_id then old.to_id when auth.uid() = old.to_id then old.from_id end;
begin
  if other is null or not exists (select 1 from public.profiles p where p.id = other) then return null; end if;
  select t.title, t.currency into trip from public.trips t where t.id = old.trip_id;
  if not found then return null; end if;
  select p.name into writer from public.profiles p where p.id = auth.uid();
  insert into public.notifications (user_id, type, title, body, data)
  values (
    other, 'trip_added', 'انلغى سداد في «' || coalesce(trip.title, 'رحلتك') || '»',
    'بينك وبين ' || coalesce(writer, 'عضو') || ': '
      || rtrim(to_char(round(old.amount, 2), 'FM999,999,999,999,990.99'), '.') || ' ' || private.currency_sign(trip.currency)
      || '. الحساب رجع مثل ما كان',
    jsonb_build_object('tripId', old.trip_id, 'kind', 'settled', 'undone', true, 'at', extract(epoch from clock_timestamp())::bigint)
  );
  return null;
exception when others then
  raise warning 'undone settlement alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.notify_settlement_undone() from public, anon, authenticated;
drop trigger if exists trg_notify_settlement_undone on public.trip_settlements;
create trigger trg_notify_settlement_undone after delete on public.trip_settlements
  for each row execute function private.notify_settlement_undone();

-- ── 2) Words that don't belong in public ──────────────────────────────────
create or replace function private.has_rude_word(_text text) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  -- After folding: no hamza, ة is ه, ى is ي, and no doubled letters.
  alone constant text := '(كس|كسامك|كسم|كسمك|كسمه|كسمها|كسمكم|كسك|كسها|كسختك|كسخته|زب|زبي|زبك|زبه|نيك|نيكك|نيكه|نيكني|انيك|انيكك|انيكه|ينيك|ينيكك|خرا|عرص|زق)';
  joined constant text := '(طيز|طيزي|طيزك|طيزه|طيزها|شرموط|شرموطه|شراميط|قحبه|قحبات|قحاب|منيوك|منيوكه|منيوكين|منيك|متناك|متناكه|عاهره|عاهرات|دعاره|ديوث|خنيث|مخنث|مخانيث|معرص|لوطي|سكس|سكسي|ممحون|ممحونه|زنجي|زنجيه|زنوج)';
  phrase constant text := '((يلعن|العن|لعن) (ابو|ابوك|ابوكم|امك|امكم|شكلك|والديك)|(يا ?ا?بن|يا ?بنت|ابن|بنت|عيال|ولد) (ال)?(كلب|حرام|زنا)|كل خرا|(يا ?|انت |انتي |انتم |انتوا |انك |واحد )(كلب|كلبه|كلاب|حمار|حماره|حمير|خنزير|خنزيره|خنازير|قواد|قواده))';
  english constant text := '\m((mother)?f+u+c+k+(e+r+s?|e+d|i+n+g?|s)?|(bul+)?s+h+i+t+(t?y|s)?|b+i+t+c+h+(e+s)?|w+h+o+r+e+s?|s+l+u+t+s?|c+u+n+t+s?|p+u+s+s+y+|a+s+s+h+o+l+e+s?|d+i+c+k+h+e+a+d+s?|n+i+g+g+(e+r+|a+)s?|f+a+g+g+o+t+s?|p+o+r+n+)\M';
  plain text;
begin
  plain := lower(normalize(left(coalesce(_text, ''), 5000), NFKC));
  plain := regexp_replace(plain, '[\u0640\u064b-\u065f\u0670\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]', '', 'g');
  if plain ~ english then return true; end if;
  plain := translate(plain, 'أإآٱةىیکگڪ', 'اااا' || 'ه' || 'يي' || 'ككك');
  plain := regexp_replace(plain, '[^ء-ي]+', ' ', 'g');
  -- «ش ر م» is one word.
  plain := regexp_replace(plain, '(?<![^ ])([ء-ي]) (?=[ء-ي](?![^ ]))', '\1', 'g');
  plain := ' ' || regexp_replace(plain, '([ء-ي])\1+', '\1', 'g') || ' ';
  return plain ~ (' ' || alone || ' ')
    or plain ~ (' (و|يا|ال|وال)?' || joined || ' ')
    or plain ~ (' و?' || phrase || ' ');
end;
$$;
revoke all on function private.has_rude_word(text) from public, anon, authenticated;

create or replace function private.refuse_rude_comments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if private.has_rude_word(case tg_table_name when 'guide_reviews' then to_jsonb(new) ->> 'comment' else to_jsonb(new) ->> 'text' end) then
    raise exception 'فيه كلمة ما تليق، عدّل الكلام';
  end if;
  return new;
end;
$$;
revoke all on function private.refuse_rude_comments() from public, anon, authenticated;
drop trigger if exists trg_refuse_rude_words on public.check_in_comments;
create trigger trg_refuse_rude_words before insert or update of text on public.check_in_comments
  for each row execute function private.refuse_rude_comments();
drop trigger if exists trg_refuse_rude_words on public.guide_reviews;
create trigger trg_refuse_rude_words before insert or update of comment on public.guide_reviews
  for each row execute function private.refuse_rude_comments();

-- ── 3) Pictures come from the app ─────────────────────────────────────────
create or replace function private.our_photo(_url text, _folder text) returns boolean
language sql immutable set search_path = public as $$
  select starts_with(_url, 'https://jxsdiumqzbjxrvkmydgu.supabase.co/storage/v1/object/public/' || _folder)
    and position('..' in _url) = 0 and length(_url) < 500;
$$;
revoke all on function private.our_photo(text, text) from public, anon, authenticated;

create or replace function private.only_our_photos() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  refused constant text := 'الصورة لازم تكون مرفوعة من التطبيق';
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'profiles' then
    if (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
      and nullif(new.avatar_url, '') is not null and not private.our_photo(new.avatar_url, 'avatars/' || new.id || '/') then
      raise exception '%', refused;
    end if;
    if (tg_op = 'INSERT' or new.cover_url is distinct from old.cover_url)
      and nullif(new.cover_url, '') is not null and not private.our_photo(new.cover_url, 'covers/' || new.id || '/') then
      raise exception '%', refused;
    end if;
  elsif tg_table_name = 'check_ins' then
    if nullif(new.photo_url, '') is not null and not private.our_photo(new.photo_url, 'check-in-photos/' || new.user_id || '/') then
      raise exception '%', refused;
    end if;
  elsif tg_table_name = 'tour_guides' then
    if (tg_op = 'INSERT' or new.photo_url is distinct from old.photo_url) and nullif(new.photo_url, '') is not null
      and not public.is_admin()
      and not private.our_photo(new.photo_url, 'tour-guide-photos/' || new.id || '/')
      and private.our_photo(new.photo_url, 'avatars/' || coalesce(new.applicant_id, new.auth_user_id) || '/') is not true then
      -- An application must not fail over its photo.
      if tg_op = 'INSERT' or new.status = 'pending' then new.photo_url := null; else raise exception '%', refused; end if;
    end if;
  elsif (tg_op = 'INSERT' or new.cover_image_url is distinct from old.cover_image_url)
    and nullif(new.cover_image_url, '') is not null
    and not private.our_photo(new.cover_image_url, '')
    -- A city's own picture. Without one the app finds it by the city's name.
    and not exists (select 1 from public.destinations d where d.image_url = new.cover_image_url)
    and not exists (select 1 from public.trip_packages p where p.image_url = new.cover_image_url)
    and not exists (select 1 from public.places p where p.image_url = new.cover_image_url)
  then
    new.cover_image_url := case when tg_op = 'UPDATE' then old.cover_image_url end;
  end if;
  return new;
end;
$$;
revoke all on function private.only_our_photos() from public, anon, authenticated;
drop trigger if exists trg_only_our_photos on public.profiles;
create trigger trg_only_our_photos before insert or update of avatar_url, cover_url on public.profiles
  for each row execute function private.only_our_photos();
drop trigger if exists trg_only_our_photos on public.check_ins;
create trigger trg_only_our_photos before insert or update of photo_url on public.check_ins
  for each row execute function private.only_our_photos();
drop trigger if exists trg_only_our_photos on public.trips;
create trigger trg_only_our_photos before insert or update of cover_image_url on public.trips
  for each row execute function private.only_our_photos();
drop trigger if exists trg_only_our_photos on public.tour_guides;
create trigger trg_only_our_photos before insert or update of photo_url on public.tour_guides
  for each row execute function private.only_our_photos();

create or replace function public.limit_reports_and_posts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'travel_posts' then
    if length(new.caption) > 2000 then
      raise exception 'الوصف طويل';
    end if;
    -- Only a photo this person uploaded.
    if private.our_photo(new.image_url, 'travel-posts/' || auth.uid() || '/') is not true then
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

-- ── 4) How much and how long ──────────────────────────────────────────────
-- Far above what anyone writes. Trip text is cut and never refused, because a
-- phone may be sending what was written without internet.
create or replace function private.limit_writing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  case tg_table_name
    when 'trips' then
      new.title := left(new.title, 120);
      new.destination := left(new.destination, 120);
    when 'itinerary_items' then
      new.title := left(new.title, 300);
      new.note := left(new.note, 3000);
      new.day := left(new.day, 60);
      new.time := left(new.time, 60);
    when 'budget_items' then
      new.label := left(new.label, 300);
      new.category := left(new.category, 60);
    when 'trip_checklist' then
      new.title := left(new.title, 300);
      new.group_name := left(new.group_name, 60);
    when 'trip_documents' then
      new.title := left(new.title, 300);
      if length(new.data::text) > 20000 then raise exception 'التفاصيل طويلة، اختصرها شوي'; end if;
    when 'tour_guides' then
      if not public.is_admin() and (
        (new.bio is distinct from old.bio and length(new.bio) > 1000)
        or (new.price_label is distinct from old.price_label and length(new.price_label) > 80)
        or (new.specialties is distinct from old.specialties and (
          cardinality(new.specialties) > 10 or exists (select 1 from unnest(new.specialties) s where s is null or length(s) > 40)))
      ) then
        raise exception 'النص طويل، اختصره شوي';
      end if;
    when 'check_ins' then
      new.note := left(new.note, 1000);
      new.venue_name := left(new.venue_name, 200);
      new.venue_address := left(new.venue_address, 400);
      if cardinality(new.tagged_ids) > 50 then new.tagged_ids := new.tagged_ids[1:50]; end if;
      if tg_op = 'INSERT' then perform public.limit_action('check-in', 40, interval '1 day'); end if;
    when 'support_tickets' then
      if public.is_admin() then return new; end if;
      new.subject := left(new.subject, 200);
      new.app_version := left(new.app_version, 60);
      new.device := left(new.device, 200);
      if tg_op = 'INSERT' then perform public.limit_action('support-ticket', 10, interval '1 day'); end if;
    when 'support_messages' then
      if public.is_admin() then return new; end if;
      if length(new.text) > 5000 then raise exception 'الرسالة طويلة، اختصرها شوي'; end if;
      if tg_op = 'INSERT' then perform public.limit_action('support-message', 60, interval '1 day'); end if;
  end case;
  return new;
end;
$$;
revoke all on function private.limit_writing() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['trips', 'itinerary_items', 'budget_items', 'trip_checklist', 'trip_documents', 'check_ins', 'support_tickets', 'support_messages'] loop
    execute format('drop trigger if exists trg_limit_writing on public.%I', t);
    execute format('create trigger trg_limit_writing before insert or update on public.%I for each row execute function private.limit_writing()', t);
  end loop;
end $$;
-- An application has its own limits when it is sent.
drop trigger if exists trg_limit_writing on public.tour_guides;
create trigger trg_limit_writing before update on public.tour_guides
  for each row execute function private.limit_writing();

-- ── 5) A suspended account changes nothing on a trip ──────────────────────
do $$
declare
  t text;
  c text;
begin
  foreach t in array array[
    'budget_items', 'itinerary_items', 'trip_checklist', 'trip_documents', 'trip_date_votes', 'trip_message_polls',
    'trip_poll_votes', 'trip_people', 'trip_settlements', 'trip_members', 'trips', 'check_in_likes', 'tour_guide_conversations'
  ] loop
    foreach c in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists "suspended: no %s" on public.%I', c, t);
      -- Leaving a trip is always allowed.
      execute format('create policy "suspended: no %s" on public.%I as restrictive for %s to authenticated %s (not (select public.is_suspended())%s)',
        c, t, c, case c when 'insert' then 'with check' else 'using' end,
        case when t = 'trip_members' and c = 'delete' then ' or profile_id = auth.uid()' else '' end);
    end loop;
  end loop;
end $$;

create or replace function public.reset_trip_code(_trip_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  code text;
begin
  if not public.is_trip_organizer(_trip_id) or public.is_suspended() then
    raise exception 'not_allowed';
  end if;
  update public.trips set share_code = public.new_trip_code() where id = _trip_id returning share_code into code;
  return code;
end;
$$;

-- ── 6) Reporting a check-in ───────────────────────────────────────────────
alter table public.user_reports drop constraint if exists user_reports_content_kind_check;
alter table public.user_reports add constraint user_reports_content_kind_check check (content_kind in (
  'post', 'trip_message', 'check_in_comment', 'place_rating', 'guide_review', 'community_message', 'published_trip',
  'direct_message', 'guide_message', 'check_in'
));
do $$
declare d text := pg_get_functiondef('public.hide_if_reported(text,text)'::regprocedure);
  part constant text := $q$when 'check_in_comment' then$q$;
begin
  if position($q$when 'check_in' then$q$ in d) = 0 then
    if position(part in d) = 0 then raise exception 'unexpected hide_if_reported'; end if;
    execute replace(d, part, $q$when 'check_in' then (select x.user_id from public.check_ins x where x.id = item)
    $q$ || part);
  end if;
end $$;
drop policy if exists "not hidden by reports" on public.check_ins;
create policy "not hidden by reports" on public.check_ins as restrictive for select to authenticated
  using (id not in (select public.hidden_content_ids('check_in')));
drop policy if exists "staff read reported check-ins" on public.check_ins;
create policy "staff read reported check-ins" on public.check_ins for select to authenticated
  using ((select public.admin_has_role(array['owner', 'mod', 'support'])) and exists (
    select 1 from public.user_reports r
    where r.content_kind = 'check_in' and r.content_id = check_ins.id::text and r.reported_user_id = check_ins.user_id));
drop policy if exists "staff delete reported check-ins" on public.check_ins;
create policy "staff delete reported check-ins" on public.check_ins for delete to authenticated
  using ((select public.admin_has_role(array['owner', 'mod'])) and exists (
    select 1 from public.user_reports r
    where r.content_kind = 'check_in' and r.content_id = check_ins.id::text and r.reported_user_id = check_ins.user_id));

-- ── 7) Is there any guide? ───────────────────────────────────────────────────
-- A guest can't see the list, so the app asks this before asking them to sign up.
create or replace function public.has_guides() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tour_guides where status = 'approved')
$$;
revoke all on function public.has_guides() from public;
grant execute on function public.has_guides() to anon, authenticated;

select 'تم' as "النتيجة",
  (select count(*) from public.profiles p where nullif(p.avatar_url, '') is not null and not private.our_photo(p.avatar_url, 'avatars/' || p.id || '/'))
  + (select count(*) from public.profiles p where nullif(p.cover_url, '') is not null and not private.our_photo(p.cover_url, 'covers/' || p.id || '/'))
    as "صور حسابات من برا التطبيق";
