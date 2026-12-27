-- يلا نسافر (Yall Travel): إصلاحات الاختبار الثاني على السيرفر
-- Works with every app version in use. Safe to run more than once. Run after 0099.

-- ── 1) The name on a published trip ───────────────────────────────────────
-- Without an account: the first name only, or «مسافر» when the owner said no
-- or is under 18.
create or replace function private.trip_owner_name(p public.profiles) returns text
language sql stable set search_path = public as $$
  select case
    when auth.uid() is not null then p.name
    when p.guest_visible and (p.birth_date is null or p.birth_date <= current_date - interval '18 years')
      then coalesce(nullif(split_part(btrim(p.name), ' ', 1), ''), 'مسافر')
    else 'مسافر'
  end;
$$;
revoke all on function private.trip_owner_name(public.profiles) from public, anon, authenticated;

do $$
declare f text; d text;
begin
  foreach f in array array['public.get_published_trip(uuid)', 'public.list_published_trips(uuid)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if d ~ '\mp\.name\M' then
      execute regexp_replace(d, '\mp\.name\M', 'private.trip_owner_name(p)', 'g');
    elsif d !~ 'trip_owner_name' then
      raise exception 'الدالة % مختلفة عن المتوقع، أرسل لي هالرسالة', f;
    end if;
  end loop;
end $$;

-- ── 2) A family's part stays with whoever added them ──────────────────────
-- Before, a child who left became a «عضو سابق» of their own, and the parent's
-- settled account opened again.
create or replace function private.count_family_on(_trip_id uuid, _person_id uuid, _parent uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.trips t where t.id = _trip_id) then return; end if;
  update public.budget_items b set
    paid_by = case when b.paid_by = _person_id then _parent else b.paid_by end,
    split_between = array_replace(b.split_between, _person_id, _parent)
  where b.trip_id = _trip_id and (b.paid_by = _person_id or _person_id = any(b.split_between));
  -- Between the two of them it was never a debt.
  delete from public.trip_settlements s
  where s.trip_id = _trip_id and _person_id in (s.from_id, s.to_id) and _parent in (s.from_id, s.to_id);
  update public.trip_settlements s set
    from_id = case when s.from_id = _person_id then _parent else s.from_id end,
    to_id = case when s.to_id = _person_id then _parent else s.to_id end
  where s.trip_id = _trip_id and _person_id in (s.from_id, s.to_id);
end;
$$;
revoke all on function private.count_family_on(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.keep_sums_of_removed_person()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if old.source = 'family' and exists (select 1 from public.profiles p where p.id = old.added_by) then
    perform private.count_family_on(old.trip_id, old.id, old.added_by);
  end if;
  perform public.keep_sums_without(old.trip_id, old.id);
  return old;
end;
$$;
revoke all on function public.keep_sums_of_removed_person() from public, anon, authenticated;

-- Deleting an account: the family's part joins the person's before both become
-- one «عضو سابق». The name puts it ahead of trg_forget_deleted_profile.
create or replace function private.count_family_of_deleted_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  x record;
begin
  for x in select p.id, p.trip_id from public.trip_people p where p.added_by = old.id and p.source = 'family' loop
    perform private.count_family_on(x.trip_id, x.id, old.id);
  end loop;
  return old;
end;
$$;
revoke all on function private.count_family_of_deleted_profile() from public, anon, authenticated;
drop trigger if exists trg_a_count_family on public.profiles;
create trigger trg_a_count_family before delete on public.profiles
  for each row execute function private.count_family_of_deleted_profile();

-- ── 3) Settlements: the exact amount, the app's currency signs, a higher limit ──
create or replace function private.currency_sign(_code text) returns text
language sql immutable as $$
  select coalesce(
    (select s.sign from (values
      ('SAR', 'ر.س'), ('AED', 'د.إ'), ('QAR', 'ر.ق'), ('KWD', 'د.ك'), ('BHD', 'د.ب'), ('USD', '$'), ('EUR', '€'),
      ('GBP', '£'), ('EGP', 'ج.م'), ('INR', '₹'), ('OMR', 'ر.ع'), ('TRY', '₺'), ('MYR', 'RM'), ('THB', '฿'),
      ('IDR', 'Rp'), ('GEL', '₾'), ('AZN', '₼'), ('CHF', 'CHF'), ('JPY', '¥')
    ) as s (code, sign) where s.code = coalesce(_code, 'SAR')),
    _code
  );
$$;
revoke all on function private.currency_sign(text) from public, anon, authenticated;

create or replace function public.notify_settlement()
returns trigger
language plpgsql
security definer set search_path = public
as $$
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
    'بينك وبين ' || coalesce(writer, 'عضو') || ': '
      || rtrim(to_char(round(new.amount, 2), 'FM999,999,999,999,990.99'), '.') || ' ' || private.currency_sign(trip.currency),
    jsonb_build_object('tripId', new.trip_id, 'kind', 'settled', 'at', extract(epoch from clock_timestamp())::bigint)
  );
  return null;
exception when others then
  raise warning 'settlement alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.notify_settlement() from public, anon, authenticated;

-- Ten million is about 2,300 riyals in Indonesian rupiah.
alter table public.trip_settlements drop constraint if exists trip_settlements_amount_check;
alter table public.trip_settlements add constraint trip_settlements_amount_check
  check (amount > 0 and amount <= 100000000000);

-- ── 4) One alert for each chat, that rings again ──────────────────────────
-- An unread alert used to silence every message after it. Now a new message
-- within ten minutes only changes the text, and a later one takes its place
-- and rings. Runs after trg_a_quiet_chat_alerts, which drops muted chats.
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
  recent uuid;
begin
  if keys is null then return new; end if;
  select n.id into recent from public.notifications n
  where n.user_id = new.user_id and n.type = new.type and not n.read
    and n.created_at > now() - interval '10 minutes'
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
drop trigger if exists trg_b_one_alert_per_chat on public.notifications;
create trigger trg_b_one_alert_per_chat before insert on public.notifications
  for each row execute function private.one_alert_per_chat();
create index if not exists notifications_unread_idx on public.notifications (user_id, type) where not read;

create or replace function public.notify_direct_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  sender_name text;
begin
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

create or replace function public.notify_trip_message()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  trip_title text;
  sender_name text;
begin
  select t.title into trip_title from public.trips t where t.id = new.trip_id;
  select p.name into sender_name from public.profiles p where p.id = new.from_id;
  insert into public.notifications (user_id, type, title, body, data)
  select
    x.id,
    'trip_message',
    coalesce(nullif(trip_title, ''), 'رحلتك'),
    coalesce(sender_name, 'عضو') || case
      when new.text like '\_\_IMAGE\_\_:%' then ' أرسل صورة'
      when new.text like '\_\_POLL\_\_:%' then ' سوى تصويت'
      when new.text like '\_\_PLACE\_SHARE\_\_:%' then ' شارك مكان'
      when new.text like '\_\_LOCATION\_SHARE\_\_:%' then ' شارك موقعه'
      else ': ' || left(new.text, 120)
    end,
    jsonb_build_object('tripId', new.trip_id, 'senderId', new.from_id)
  from (
    select m.profile_id as id from public.trip_members m where m.trip_id = new.trip_id
    union
    select t.owner_id from public.trips t where t.id = new.trip_id
  ) x
  where x.id <> new.from_id
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = x.id and b.blocked_id = new.from_id) or (b.blocker_id = new.from_id and b.blocked_id = x.id)
    );
  return null;
exception when others then
  raise warning 'trip message alert failed: %', sqlerrm;
  return null;
end;
$$;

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
  if recipient is null then return new; end if;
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

-- ── 5) Rude words don't go out ────────────────────────────────────────────
-- Community messages, posts, names and bios. Whole words only: «بكس» (a car),
-- «فخرًا» and «النيجر» must pass. Add a word to the list it fits.
create or replace function private.has_rude_word(_text text) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  -- After folding: no hamza, ة is ه, ى is ي, and no doubled letters.
  alone constant text := '(كس|كسامك|كسم|كسمك|كسمه|كسمها|كسمكم|كسك|كسها|زب|زبي|زبك|زبه|نيك|نيكك|نيكه|نيكني|انيك|انيكك|انيكه|ينيك|ينيكك|خرا|عرص)';
  joined constant text := '(طيز|طيزك|طيزه|طيزها|شرموط|شرموطه|شراميط|قحبه|قحبات|قحاب|منيوك|منيوكه|منيك|متناك|متناكه|عاهره|عاهرات|ديوث|خنيث|مخنث|مخانيث|معرص|لوطي|سكس|سكسي|ممحون|ممحونه)';
  phrase constant text := '((يلعن|العن|لعن) (ابو|ابوك|ابوكم|امك|امكم|شكلك|والديك)|(يا ?ا?بن|يا ?بنت|ابن|بنت|عيال|ولد) (ال)?(كلب|حرام|زنا)|كل خرا)';
  english constant text := '\m((mother)?f+u+c+k+(e+r+s?|e+d|i+n+g?|s)?|(bul+)?s+h+i+t+(t?y|s)?|b+i+t+c+h+(e+s)?|w+h+o+r+e+s?|s+l+u+t+s?|c+u+n+t+s?|p+u+s+s+y+|a+s+s+h+o+l+e+s?|n+i+g+g+(e+r+|a+)s?|f+a+g+g+o+t+s?|p+o+r+n+)\M';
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

create or replace function private.refuse_rude_words() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'community_messages' then
    if private.has_rude_word(new.text) then raise exception 'فيه كلمة ما تليق، عدّل الكلام'; end if;
  elsif tg_table_name = 'travel_posts' then
    if (tg_op = 'INSERT' or new.caption is distinct from old.caption) and private.has_rude_word(new.caption) then
      raise exception 'فيه كلمة ما تليق، عدّل الكلام';
    end if;
  elsif tg_op = 'INSERT' then
    -- Signing up must not fail over a name: clean it instead.
    if private.has_rude_word(new.name) then new.name := 'مسافر'; end if;
    if private.has_rude_word(new.username) then new.username := 'user_' || substr(new.id::text, 1, 8); end if;
  else
    if (new.name is distinct from old.name and private.has_rude_word(new.name))
      or (new.username is distinct from old.username and private.has_rude_word(new.username))
      or (new.bio is distinct from old.bio and private.has_rude_word(new.bio)) then
      raise exception 'فيه كلمة ما تليق، عدّل الكلام';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.refuse_rude_words() from public, anon, authenticated;
drop trigger if exists trg_refuse_rude_words on public.community_messages;
create trigger trg_refuse_rude_words before insert or update of text on public.community_messages
  for each row execute function private.refuse_rude_words();
drop trigger if exists trg_refuse_rude_words on public.travel_posts;
create trigger trg_refuse_rude_words before insert or update of caption on public.travel_posts
  for each row execute function private.refuse_rude_words();
drop trigger if exists trg_refuse_rude_words on public.profiles;
create trigger trg_refuse_rude_words before insert or update of name, username, bio on public.profiles
  for each row execute function private.refuse_rude_words();

-- ── 6) The team hears about reports and support ───────────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower',
    'guide_application', 'guide_message', 'direct_message', 'community_reply', 'person_post', 'person_trip',
    'person_visit', 'trip_message', 'support_reply', 'staff_alert'
  ));

-- What was reported stays out of the text: it shows on a locked phone.
create or replace function private.tell_staff() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  about text := case when tg_table_name in ('support_tickets', 'support_messages') then 'support' else tg_table_name end;
begin
  insert into public.notifications (user_id, type, title, body, data)
  select p.id, 'staff_alert',
    case about when 'support' then 'رسالة دعم جديدة' when 'community_reports' then 'بلاغ جديد في مجتمع' else 'بلاغ جديد' end,
    case about when 'support' then 'فيه شخص ينتظر رد الفريق' else 'راجعه خلال 24 ساعة' end,
    jsonb_build_object('kind', about, 'path',
      case about when 'support' then '/support' when 'community_reports' then '/community-reports' else '/user-reports' end)
  from public.profiles p
  where p.is_admin and coalesce(p.admin_role, 'owner') in ('owner', 'mod', 'support') and p.id is distinct from auth.uid();
  return null;
exception when others then
  -- An alert must never undo the report that caused it.
  raise warning 'staff alert failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function private.tell_staff() from public, anon, authenticated;
drop trigger if exists trg_tell_staff on public.user_reports;
create trigger trg_tell_staff after insert on public.user_reports for each row execute function private.tell_staff();
drop trigger if exists trg_tell_staff on public.community_reports;
create trigger trg_tell_staff after insert on public.community_reports for each row execute function private.tell_staff();
drop trigger if exists trg_tell_staff on public.support_tickets;
create trigger trg_tell_staff after insert on public.support_tickets for each row execute function private.tell_staff();
drop trigger if exists trg_tell_staff on public.support_messages;
create trigger trg_tell_staff after insert on public.support_messages
  for each row when (not new.from_admin) execute function private.tell_staff();

-- ── 7) Which tickets wait for us ──────────────────────────────────────────
-- Since when the person has been waiting. Empty when the team answered last.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'support_tickets' and column_name = 'waiting_since'
  ) then
    alter table public.support_tickets add column waiting_since timestamptz;
    update public.support_tickets t set waiting_since = case
      when not exists (select 1 from public.support_messages m where m.ticket_id = t.id) then t.created_at
      else (
        select min(m.created_at) from public.support_messages m
        where m.ticket_id = t.id and not m.from_admin and m.created_at > coalesce(
          (select max(a.created_at) from public.support_messages a where a.ticket_id = t.id and a.from_admin), '-infinity')
      )
    end;
    alter table public.support_tickets alter column waiting_since set default now();
  end if;
end $$;

create or replace function public.touch_support_ticket()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.support_tickets set
    updated_at = now(),
    waiting_since = case when new.from_admin then null else coalesce(waiting_since, now()) end
  where id = new.ticket_id;
  return new;
end;
$$;

-- ── 8) «نسخة من بياناتي» and deletion asked for by email ──────────────────
-- One list of what we keep about a person, for them and for the owner.
do $$
declare d text;
begin
  if to_regprocedure('private.account_export(uuid)') is null then
    d := pg_get_functiondef('public.export_my_data()'::regprocedure);
    if position('FUNCTION public.export_my_data()' in d) = 0 or position('me uuid := auth.uid();' in d) = 0 then
      raise exception 'دالة نسخة البيانات مختلفة عن المتوقع، أرسل لي هالرسالة';
    end if;
    d := replace(d, 'FUNCTION public.export_my_data()', 'FUNCTION private.account_export(_id uuid)');
    execute replace(d, 'me uuid := auth.uid();', 'me uuid := _id;');
  end if;
end $$;
revoke all on function private.account_export(uuid) from public, anon, authenticated;

create or replace function public.export_my_data()
returns jsonb
language sql
stable
security definer set search_path = public
as $$ select private.account_export(auth.uid()); $$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

create or replace function public.admin_export_account(_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_owner_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform public.limit_action('export-account', 30, interval '1 day');
  return private.account_export(_id);
end;
$$;
revoke all on function public.admin_export_account(uuid) from public, anon;
grant execute on function public.admin_export_account(uuid) to authenticated;

create or replace function public.admin_find_account(_email text)
returns table (id uuid)
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_owner_admin() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform public.limit_action('find-account', 200, interval '1 day');
  return query select u.id from auth.users u where lower(u.email) = lower(btrim(_email));
end;
$$;
revoke all on function public.admin_find_account(text) from public, anon;
grant execute on function public.admin_find_account(text) to authenticated;

-- ── 9) Event cities spelled like the city itself ──────────────────────────
update public.events e set city = d.name
from public.destinations d
where e.city <> d.name
  and translate(btrim(e.city), 'أإآةى', 'اااهي') = translate(btrim(d.name), 'أإآةى', 'اااهي');

-- ── 10) Where the built-in places really are ──────────────────────────────
-- These rows take the place of the copies inside the app, by the same id. No
-- stars: nobody has rated them. A row that is there already keeps the rest.
insert into public.places (id, destination_id, name, description, type, latitude, longitude, image_url, rating, price_level, category, website)
select v.id, d.id, v.name, v.description, v.type, v.latitude, v.longitude,
  case when v.photo = '' then '' else 'https://abdullahha.github.io/mohmeed/places/' || v.photo end,
  0, v.price_level, '', v.website
from (values
  ('kimpton-kafd', 'riyadh', 'Kimpton KAFD Riyadh by IHG', 'فندق كيمبتون كافد الرياض من آي إتش جي هو فندق فاخر يقع في الرياض، ويقدم تجربة إقامة مميزة للضيوف.', 'hotels', 24.76563, 46.64051, 'kimpton-hotel.jpg', 3, 'https://www.ihg.com'),
  ('boulevard-riyadh', 'riyadh', 'بوليفارد رياض سيتي', 'وجهة ترفيهية متكاملة تضم مطاعم عالمية وفعاليات موسمية وأجواء عائلية على مدار العام.', 'experiences', 24.75028, 46.61333, 'riyadh.jpg', 2, null),
  ('edge-of-the-world', 'riyadh', 'حافة العالم', 'تشكيل صخري مذهل يطل على امتداد الصحراء، وجهة مثالية لمحبي المغامرة والتصوير عند الغروب.', 'nature', 24.946, 45.9912, 'edge-of-the-world.jpg', 1, null),
  ('diriyah-gate', 'riyadh', 'بوابة الدرعية', 'مشروع تراثي وثقافي ضخم يعيد إحياء موطن الدولة السعودية الأولى بأجواء أصيلة ومطاعم راقية.', 'landmarks', 24.7332, 46.575, 'diriyah.jpg', 2, null),
  ('red-sea-resort', 'redsea', 'منتجع البحر الأحمر', 'جزر خاصة ومياه فيروزية ومنتجعات فاخرة تقدم تجربة استجمام استثنائية على ساحل البحر الأحمر.', 'hotels', 25.50417, 36.9575, 'redsea.jpg', 3, null),
  ('hegra-alula', 'alula', 'الحِجر (مدائن صالح)', 'أول موقع سعودي مسجل في قائمة التراث العالمي لليونسكو: مدينة أثرية نبطية منحوتة في الصخر الرملي بقلب العلا.', 'landmarks', 26.77029, 37.94558, 'alula.jpg', 2, null),
  ('elephant-rock-alula', 'alula', 'جبل الفيل', 'تشكيل صخري طبيعي بشكل فيل يرتفع عن الأرض، من أشهر معالم العلا ووجهة مفضلة لمشاهدة الغروب.', 'nature', 26.6892, 37.9816, '', 1, null),
  ('maraya-alula', 'alula', 'مرايا', 'أكبر مبنى مكسو بالمرايا في العالم، يقع في وادي أشار ويستضيف الحفلات والفعاليات الثقافية.', 'landmarks', 26.74301, 37.86637, '', 2, 'https://www.maraya.sa'),
  ('alula-old-town', 'alula', 'البلدة القديمة بالعلا', 'حي تاريخي من الطوب اللبن بأزقة ضيقة ومحلات حرفية ومقاهٍ، شاهد على حياة العلا قبل قرن من الزمان.', 'landmarks', 26.62436, 37.91635, '', 1, null),
  ('habitas-alula', 'alula', 'Habitas AlUla', 'منتجع صديق للبيئة بين الصخور الرملية في وادي عشار، يجمع بين التصميم العصري والطبيعة الصحراوية.', 'hotels', 26.7621, 37.8589, '', 3, 'https://ourhabitas.com/alula'),
  ('banyan-tree-alula', 'alula', 'Banyan Tree AlUla', 'منتجع فاخر محاط بالتشكيلات الصخرية في وادي عشار، يقدم إقامة راقية قريبة من أبرز معالم العلا.', 'hotels', 26.75536, 37.86289, '', 3, 'https://www.banyantree.com/saudi-arabia/al-ula'),
  ('somewhere-cafe-alula', 'alula', 'Somewhere Café', 'مقهى بأجواء دافئة في قلب البلدة القديمة، محطة مريحة للاستراحة بين جولات التجول والتصوير.', 'cafe', 26.62436, 37.91635, '', 2, null),
  ('hot-air-balloon-alula', 'alula', 'رحلة بالمنطاد فوق العلا', 'تحليق بالمنطاد عند الفجر فوق الصحراء والتشكيلات الصخرية، من أشهر الأنشطة السياحية في الوجهة.', 'experiences', 26.66471, 37.90502, '', 3, null)
) as v (id, destination_id, name, description, type, latitude, longitude, photo, price_level, website)
join public.destinations d on d.id = v.destination_id
on conflict (id) do update set latitude = excluded.latitude, longitude = excluded.longitude;

select 'تم' as "النتيجة", count(*) as "أماكن انضبط موقعها" from public.places
where id in ('kimpton-kafd', 'boulevard-riyadh', 'edge-of-the-world', 'diriyah-gate', 'red-sea-resort', 'hegra-alula', 'elephant-rock-alula',
  'maraya-alula', 'alula-old-town', 'habitas-alula', 'banyan-tree-alula', 'somewhere-cafe-alula', 'hot-air-balloon-alula');
