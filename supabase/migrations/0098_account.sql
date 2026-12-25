-- 1) One spelling for each country, so «أسبانيا» and «إسبانيا» count once. The
-- app folds names the same way (src/data/countryFlags.ts).
create or replace function public.country_key(_name text)
returns text
language sql
immutable
set search_path = public
as $$
  with folded as (
    select btrim(regexp_replace(translate(regexp_replace(lower(coalesce(_name, '')),
      '[' || chr(1611) || '-' || chr(1631) || chr(1648) || chr(1600) || ']', '', 'g'),
      'أإآىة', 'ااايه'), '\s+', ' ', 'g')) as whole
  ), asked as (
    select whole, btrim((regexp_match(whole, '([^،,]*)$'))[1]) as last from folded
  ), names as (
    select n as other, n as name from unnest(string_to_array(regexp_replace(
      'ايسلندا|اثيوبيا|اذربيجان|ارمينيا|اروغواي|اريتريا|اسبانيا|استراليا|استونيا|اسواتيني|افريقيا الوسطي|افغانستان|الارجنتين|
      الاردن|الاكوادور|الامارات العربيه المتحده|البانيا|الباهاما|البحرين|البرازيل|البرتغال|البوسنه والهرسك|التشيك|
      الجبل الاسود|الجزائر|الدنمارك|الراس الاخضر|السعوديه|السلفادور|السنغال|السودان|السويد|الصومال|الصين|العراق|الفاتيكان|
      الفلبين|الكاميرون|الكونغو|الكونغو الديمقراطيه|الكويت|المالديف|المانيا|المغرب|المكسيك|المملكه المتحده|النرويج|النمسا|
      النيجر|الهند|الولايات المتحده الامريكيه|اليابان|اليمن|اليونان|انتيغوا وباربودا|اندورا|اندونيسيا|انغولا|اوزبكستان|
      اوغندا|اوكرانيا|ايران|ايرلندا|ايطاليا|بابوا غينيا الجديده|باراغواي|باربادوس|باكستان|بالاو|بروناي|بلجيكا|بلغاريا|بليز|
      بنغلاديش|بنما|بنين|بوتان|بوتسوانا|بوركينا فاسو|بوروندي|بولندا|بوليفيا|بيرو|بيلاروسيا|تايلاند|تايوان|تركمانستان|تركيا|
      ترينيداد وتوباغو|تشاد|تشيلي|تنزانيا|توغو|توفالو|تونس|تونغا|تيمور الشرقيه|جامايكا|جرينلاند|جزر القمر|جزر سليمان|
      جزر مارشال|جمهوريه الدومينيكان|جنوب افريقيا|جنوب السودان|جورجيا|جيبوتي|دومينيكا|رواندا|روسيا|رومانيا|زامبيا|زيمبابوي|
      ساموا|سان مارينو|سانت فنسنت والغرينادين|سانت كيتس ونيفيس|سانت لوسيا|ساو تومي وبرينسيب|سري لانكا|سلوفاكيا|سلوفينيا|
      سنغافوره|سوريا|سورينام|سويسرا|سيراليون|سيشل|صربيا|طاجيكستان|عمان|غابون|غامبيا|غانا|غرينادا|غواتيمالا|غيانا|غينيا|
      غينيا الاستوائيه|غينيا بيساو|فانواتو|فرنسا|فلسطين|فنزويلا|فنلندا|فيتنام|فيجي|قبرص|قطر|قيرغيزستان|كازاخستان|كرواتيا|
      كمبوديا|كندا|كوبا|كوت ديفوار|كوريا الجنوبيه|كوريا الشماليه|كوستاريكا|كوسوفو|كولومبيا|كيريباتي|كينيا|لاتفيا|لاوس|لبنان|
      لوكسمبورغ|ليبيا|ليبيريا|ليتوانيا|ليختنشتاين|ليسوتو|ماكاو|مالطا|مالي|ماليزيا|مدغشقر|مصر|مقدونيا الشماليه|ملاوي|منغوليا|
      موريتانيا|موريشيوس|موزمبيق|مولدوفا|موناكو|ميانمار|ميكرونيزيا|ناميبيا|ناورو|نيبال|نيجيريا|نيكاراغوا|نيوزيلندا|هايتي|
      هندوراس|هولندا|هونغ كونغ'
    , '\s*\n\s*', '', 'g'), '|')) n
    union all
    select split_part(p, '>', 1), split_part(p, '>', 2) from unnest(string_to_array(regexp_replace(
      'المملكه العربيه السعوديه>السعوديه|الولايات المتحده>الولايات المتحده الامريكيه|امريكا>الولايات المتحده الامريكيه|
      الامارات>الامارات العربيه المتحده|بريطانيا>المملكه المتحده|انجلترا>المملكه المتحده|سلطنه عمان>عمان|
      البوسنه>البوسنه والهرسك|جمهوريه التشيك>التشيك|تشيكيا>التشيك|جزر المالديف>المالديف|السيشل>سيشل|جزر سيشل>سيشل|
      قرغيزستان>قيرغيزستان|قيرغيستان>قيرغيزستان|ساحل العاج>كوت ديفوار|غرينلاند>جرينلاند|الغابون>غابون|
      جمهوريه الكونغو الديمقراطيه>الكونغو الديمقراطيه|جمهوريه الكونغو>الكونغو|جمهوريه افريقيا الوسطي>افريقيا الوسطي|
      جزر البهاما>الباهاما|كاب فيردي>الراس الاخضر|مدينه الفاتيكان>الفاتيكان|موريشيس>موريشيوس|بيلاروس>بيلاروسيا|
      كوريا>كوريا الجنوبيه'
    , '\s*\n\s*', '', 'g'), '|')) p
  )
  select coalesce(
    (select n.name from names n, asked a where n.other = a.last),
    (select n.name from names n, asked a where n.other = a.whole),
    (select n.name from names n, asked a
      where position(' ' || n.other || ' ' in ' ' || a.last || ' ') > 0
      order by length(n.other) desc, n.other limit 1),
    (select nullif(a.last, '') from asked a)
  );
$$;
revoke all on function public.country_key(text) from public, anon, authenticated;

create or replace function public.traveler_points(_user_id uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when public.blocked_with_me(_user_id) then null else (
    100 * (select count(*) from public.trip_members m where m.profile_id = _user_id)
    + 80 * (select count(*) from public.travel_posts p where p.user_id = _user_id)
    + 20 * (select count(*) from public.place_quick_ratings r where r.user_id = _user_id)
    + 150 * (select count(distinct public.country_key(c.country)) from (
        select d.country from public.visited_stamps v
          join public.destinations d on d.id = v.destination_id
          where v.profile_id = _user_id
        union
        select case when m.kind = 'country' then m.name else m.country end
          from public.manual_visited_places m
          where m.profile_id = _user_id
      ) c)
  )::integer end;
$$;
revoke all on function public.traveler_points(uuid) from public, anon;
grant execute on function public.traveler_points(uuid) to authenticated;

-- 2) A block covers ratings too.
alter policy "quick ratings are public to signed-in users" on public.place_quick_ratings
  using (hidden = false and not public.blocked_with_me(user_id));

-- 3) A request is used up once it's accepted, in both directions.
create or replace function public.clear_friend_requests()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.friend_requests
    where (sender_id, recipient_id) in ((new.user_id, new.friend_id), (new.friend_id, new.user_id));
  return null;
end;
$$;
revoke all on function public.clear_friend_requests() from public, anon, authenticated;
drop trigger if exists trg_clear_friend_requests on public.friendships;
create trigger trg_clear_friend_requests
  after insert on public.friendships
  for each row execute function public.clear_friend_requests();
delete from public.friend_requests r using public.friendships f
  where (r.sender_id, r.recipient_id) in ((f.user_id, f.friend_id), (f.friend_id, f.user_id));

-- 4) The team reads reported content only: not saved places, not check-ins. The
-- dashboard's charts use admin_check_in_activity(), which has dates alone.
drop policy if exists "admins read all recommendations" on public.recommended_places;
drop policy if exists "admins read all check-ins" on public.check_ins;

-- 5) When someone agreed to offers, and when they took it back.
create table if not exists public.marketing_consent_log (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  email_opt_in boolean not null,
  sms_opt_in boolean not null,
  ad_audience_opt_in boolean not null,
  policy_version text,
  changed_at timestamptz not null default now()
);
create index if not exists marketing_consent_log_profile_idx on public.marketing_consent_log (profile_id, changed_at);
alter table public.marketing_consent_log enable row level security;
revoke all on public.marketing_consent_log from public, anon, authenticated;
grant select on public.marketing_consent_log to authenticated;
drop policy if exists "users read their own consent history" on public.marketing_consent_log;
create policy "users read their own consent history" on public.marketing_consent_log for select
  to authenticated using (profile_id = auth.uid());

create or replace function public.log_marketing_consent()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' or (new.email_opt_in, new.sms_opt_in, new.ad_audience_opt_in)
      is distinct from (old.email_opt_in, old.sms_opt_in, old.ad_audience_opt_in) then
    insert into public.marketing_consent_log
      (profile_id, email_opt_in, sms_opt_in, ad_audience_opt_in, policy_version)
    values (new.profile_id, new.email_opt_in, new.sms_opt_in, new.ad_audience_opt_in,
      coalesce(new.email_policy_version, new.sms_policy_version, new.ad_audience_policy_version));
  end if;
  return new;
end;
$$;
revoke all on function public.log_marketing_consent() from public, anon, authenticated;
drop trigger if exists trg_log_marketing_consent on public.marketing_consent;
create trigger trg_log_marketing_consent
  before update on public.marketing_consent
  for each row execute function public.log_marketing_consent();
drop trigger if exists trg_log_first_marketing_consent on public.marketing_consent;
create trigger trg_log_first_marketing_consent
  after insert on public.marketing_consent
  for each row execute function public.log_marketing_consent();
insert into public.marketing_consent_log (profile_id, email_opt_in, sms_opt_in, ad_audience_opt_in, policy_version, changed_at)
  select c.profile_id, c.email_opt_in, c.sms_opt_in, c.ad_audience_opt_in,
    coalesce(c.email_policy_version, c.sms_policy_version, c.ad_audience_policy_version), c.updated_at
  from public.marketing_consent c
  where not exists (select 1 from public.marketing_consent_log l where l.profile_id = c.profile_id);

-- 6) «نسخة من بياناتي»: everything kept about the person asking, and nobody else.
-- What others wrote to them is theirs, so it isn't here.
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  result jsonb := '{}'::jsonb;
  part record;
  found_rows jsonb;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '42501'; end if;

  for part in select * from (values
    ('account', $q$select u.email, u.created_at, u.last_sign_in_at from auth.users u where u.id = $1$q$),
    ('profile', $q$select p.name, p.username, p.bio, p.interests, p.gender, p.birth_date, p.nationality, p.marital_status, p.country_of_residence, p.phone, p.title, p.first_name, p.last_name, p.visited_visibility, p.avatar_url, p.cover_url, p.created_at from public.profiles p where p.id = $1$q$),
    ('trips', $q$select t.title, t.destination, t.start_date, t.end_date, m.role, t.budget_total, t.currency, t.traveler_type, t.needs, t.is_published, m.joined_at from public.trip_members m join public.trips t on t.id = m.trip_id where m.profile_id = $1 order by t.start_date$q$),
    ('schedule', $q$select t.title as trip, i.item_date, i.day, i.time, i.title, i.note from public.itinerary_items i join public.trips t on t.id = i.trip_id where i.added_by = $1 or (i.added_by is null and t.owner_id = $1) order by t.start_date, i.day$q$),
    ('expenses', $q$select t.title as trip, b.label, b.category, b.amount, t.currency from public.budget_items b join public.trips t on t.id = b.trip_id where b.paid_by::text = $1::text$q$),
    ('settlements', $q$select t.title as trip, s.amount, t.currency, case when s.from_id = $1 then 'دفعت' else 'استلمت' end as direction, s.created_at from public.trip_settlements s join public.trips t on t.id = s.trip_id where $1 in (s.from_id, s.to_id)$q$),
    ('trip_files', $q$select t.title as trip, d.title, d.kind, d.visibility, d.data, d.starts_at, d.ends_at, d.created_at from public.trip_documents d join public.trips t on t.id = d.trip_id where d.owner_id = $1$q$),
    ('trip_tasks', $q$select t.title as trip, c.group_name, c.title, c.due_date, c.done from public.trip_checklist c join public.trips t on t.id = c.trip_id where c.assignee_id::text = $1::text$q$),
    ('trip_family', $q$select t.title as trip, x.name, x.kind, x.needs, x.created_at from public.trip_people x join public.trips t on t.id = x.trip_id where x.added_by = $1$q$),
    ('date_votes', $q$select t.title as trip, v.date, v.created_at from public.trip_date_votes v join public.trips t on t.id = v.trip_id where v.user_id = $1$q$),
    ('announced_trips', $q$select w.title, w.start_date, w.end_date, w.created_at from public.trip_windows w where w.user_id = $1$q$),
    ('templates', $q$select x.title, x.days, x.created_at from public.trip_templates x where x.author_id = $1$q$),
    ('documents', $q$select d.kind, d.title, d.expiry_date, d.notes, d.created_at from public.personal_documents d where d.profile_id = $1$q$),
    ('loyalty', $q$select l.airline, l.member_number, l.created_at from public.loyalty_memberships l where l.profile_id = $1$q$),
    ('visited', $q$select d.name, d.country, v.visited_at from public.visited_stamps v left join public.destinations d on d.id = v.destination_id where v.profile_id = $1 order by v.visited_at$q$),
    ('visited_by_hand', $q$select m.name, m.country, m.visited_at from public.manual_visited_places m where m.profile_id = $1 order by m.visited_at$q$),
    ('check_ins', $q$select c.venue_name, c.venue_address, c.note, c.is_private, c.photo_url, c.lat, c.lng, c.created_at from public.check_ins c where c.user_id = $1 order by c.created_at$q$),
    ('check_in_comments', $q$select c.text, c.created_at from public.check_in_comments c where c.user_id = $1 order by c.created_at$q$),
    ('posts', $q$select p.caption, d.name as destination, p.image_url, p.created_at from public.travel_posts p left join public.destinations d on d.id = p.destination_id where p.user_id = $1 order by p.created_at$q$),
    ('ratings', $q$select coalesce(p.name, r.place_id::text) as place, r.stars, r.tags, r.note, r.created_at from public.place_quick_ratings r left join public.places p on p.id::text = r.place_id::text where r.user_id = $1 order by r.created_at$q$),
    ('airline_reviews', $q$select a.airline, a.from_city, a.to_city, a.rating, a.note, a.created_at from public.airline_reviews a where a.profile_id = $1$q$),
    ('guide_reviews', $q$select g.full_name as guide, r.rating, r.comment, r.created_at from public.guide_reviews r left join public.tour_guides g on g.id = r.guide_id where r.tourist_user_id = $1$q$),
    ('saved_places', $q$select coalesce(p.name, r.place_id::text) as place from public.recommended_places r left join public.places p on p.id::text = r.place_id::text where r.profile_id = $1$q$),
    ('favorite_cities', $q$select d.name, f.created_at from public.favorite_destinations f left join public.destinations d on d.id = f.destination_id where f.profile_id = $1$q$),
    ('wishlist', $q$select w.name, w.created_at from public.wishlist_items w where w.profile_id = $1$q$),
    ('events', $q$select e.name, e.starts_at, i.created_at from public.event_interests i join public.events e on e.id = i.event_id where i.user_id = $1$q$),
    ('friends', $q$select p.name, p.username, f.created_at from public.friendships f join public.profiles p on p.id = case when f.user_id = $1 then f.friend_id else f.user_id end where $1 in (f.user_id, f.friend_id)$q$),
    ('friend_requests', $q$select p.name, p.username, case when r.sender_id = $1 then 'أرسلته' else 'وصلك' end as direction, r.created_at from public.friend_requests r join public.profiles p on p.id = case when r.sender_id = $1 then r.recipient_id else r.sender_id end where $1 in (r.sender_id, r.recipient_id)$q$),
    ('following', $q$select p.name, p.username, f.created_at from public.follows f join public.profiles p on p.id = f.following_id where f.follower_id = $1$q$),
    ('followers', $q$select p.name, p.username, f.created_at from public.follows f join public.profiles p on p.id = f.follower_id where f.following_id = $1$q$),
    ('person_alerts', $q$select p.name, a.posts, a.trips, a.visits, a.created_at from public.person_alerts a join public.profiles p on p.id = a.person_id where a.subscriber_id = $1$q$),
    ('blocked', $q$select p.name, p.username, b.created_at from public.blocked_users b join public.profiles p on p.id = b.blocked_id where b.blocker_id = $1$q$),
    ('direct_messages', $q$select p.name as sent_to, m.text, m.created_at from public.direct_messages m left join public.profiles p on p.id = m.recipient_id where m.sender_id = $1 order by m.created_at$q$),
    ('trip_messages', $q$select t.title as trip, m.text, m.at as created_at from public.trip_messages m left join public.trips t on t.id = m.trip_id where m.from_id = $1 order by m.at$q$),
    ('polls', $q$select t.title as trip, x.question, x.created_at from public.trip_message_polls x left join public.trips t on t.id = x.trip_id where x.created_by = $1$q$),
    ('communities', $q$select c.name, m.role, m.joined_at from public.community_members m join public.communities c on c.id = m.community_id where m.profile_id = $1$q$),
    ('community_messages', $q$select c.name as community, m.text, m.image_path, m.at as created_at from public.community_messages m left join public.communities c on c.id = m.community_id where m.from_id = $1 order by m.at$q$),
    ('community_requests', $q$select r.name, r.tagline, r.reason, r.status, r.created_at from public.community_requests r where r.requester_id = $1$q$),
    ('sanad_messages', $q$select case when g.from_id = $1::text then 'أنت' else 'سند' end as from_whom, g.text, g.at as created_at from public.guide_messages g where g.profile_id = $1 order by g.at$q$),
    ('guide_application', $q$select g.full_name, g.bio, g.languages, g.specialties, g.price_label, g.status, c.phone, c.license_number, g.submitted_at from public.tour_guides g left join public.tour_guide_contacts c on c.guide_id = g.id where $1 in (g.applicant_id, g.auth_user_id)$q$),
    ('guide_messages', $q$select g.full_name as guide, m.body as text, m.created_at from public.tour_guide_messages m join public.tour_guide_conversations c on c.id = m.conversation_id left join public.tour_guides g on g.id = c.guide_id where m.sender_id = $1 order by m.created_at$q$),
    ('support', $q$select s.subject, s.type, s.status, s.app_version, s.device, s.satisfaction, s.created_at from public.support_tickets s where s.user_id = $1$q$),
    ('support_messages', $q$select s.subject, m.from_admin, m.text, m.created_at from public.support_messages m join public.support_tickets s on s.id = m.ticket_id where s.user_id = $1 order by m.created_at$q$),
    ('feedback', $q$select f.stars, f.rating, f.reasons, f.note, f.submitted_at from public.feedback f where f.profile_id = $1$q$),
    ('reports_sent', $q$select r.reason, r.content_kind, r.status, r.created_at from public.user_reports r where r.reporter_id = $1$q$),
    ('community_reports_sent', $q$select r.reason, r.status, r.created_at from public.community_reports r where r.reporter_id = $1$q$),
    ('suspension', $q$select s.reason, s.created_at from public.suspended_users s where s.profile_id = $1$q$),
    ('consent', $q$select l.email_opt_in, l.sms_opt_in, l.ad_audience_opt_in, l.policy_version, l.changed_at from public.marketing_consent_log l where l.profile_id = $1 order by l.changed_at$q$),
    ('notifications', $q$select n.title, n.body, n.read, n.created_at from public.notifications n where n.user_id = $1 order by n.created_at$q$),
    ('push_devices', $q$select t.created_at from public.push_tokens t where t.profile_id = $1$q$),
    ('usage', $q$select a.name, a.platform, a.created_at from public.analytics_events a where a.profile_id = $1 order by a.created_at$q$)
  ) as parts (key, query)
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from (%s) x', part.query)
      into found_rows using me;
    if found_rows <> '[]'::jsonb then
      result := result || jsonb_build_object(part.key, found_rows);
    end if;
  end loop;
  return result;
end;
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
