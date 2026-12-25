-- 1) Published trips: strangers get the places and the plan. Flights, hotels, notes, phone numbers and links stay with the group.
create or replace function public.get_published_trip(_trip_id uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'title', t.title,
    'destination', t.destination,
    'cover_image_url', t.cover_image_url,
    'owner_id', t.owner_id,
    'owner_name', p.name,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'day', i.day, 'time', i.time, 'title', i.title,
        'note', null, 'slot', i.slot, 'place_id', i.place_id, 'kind', i.kind
      ) order by i.item_date nulls last, i.day, i.time)
      from public.itinerary_items i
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

-- 2) A photo is private only when the person who uploaded it says so.
create or replace function public.is_others_private_trip_photo(_path text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.trip_documents d
    join storage.objects o on o.bucket_id = 'trip-documents' and o.name = d.file_url and o.owner_id = d.owner_id::text
    where d.file_url = _path and d.visibility = 'private' and d.owner_id <> auth.uid()
  );
$$;

-- 3) Ten date alerts an hour from one person at most.
create or replace function public.notify_trip_dates()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  months constant text[] := array['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  is_day constant text := '^\d{4}-\d{2}-\d{2}$';
  first_day date;
  last_day date;
  days_text text;
begin
  if new.start_date !~ is_day or new.end_date !~ is_day then return null; end if;
  first_day := new.start_date::date;
  last_day := new.end_date::date;
  days_text := extract(day from first_day)::int || ' ' || months[extract(month from first_day)::int];
  if last_day <> first_day then
    days_text := 'من ' || days_text || ' إلى ' || extract(day from last_day)::int || ' ' || months[extract(month from last_day)::int];
  end if;

  -- Changing the dates again and again doesn't alert the group each time.
  if auth.uid() is not null then
    if (
      select count(*) from public.api_call_log l
      where l.profile_id = auth.uid() and l.endpoint = 'trip-dates-alert' and l.created_at > now() - interval '1 hour'
    ) >= 10 then
      return null;
    end if;
    insert into public.api_call_log (profile_id, endpoint) values (auth.uid(), 'trip-dates-alert');
  end if;

  -- Only the latest dates matter.
  delete from public.notifications n
  where n.type = 'trip_added' and not n.read
    and n.data ->> 'tripId' = new.id::text and n.data ->> 'kind' = 'dates';

  insert into public.notifications (user_id, type, title, body, data)
  select
    x.id,
    'trip_added',
    case when old.start_date ~ is_day then 'تغيّر موعد الرحلة' else 'تحدد موعد الرحلة' end,
    '«' || new.title || '» ' || days_text,
    jsonb_build_object('tripId', new.id, 'kind', 'dates', 'at', extract(epoch from clock_timestamp())::bigint)
  from (
    select m.profile_id as id from public.trip_members m where m.trip_id = new.id
    union
    select new.owner_id
  ) x
  where x.id is distinct from auth.uid();
  return null;
exception when others then
  raise warning 'trip dates alert failed: %', sqlerrm;
  return null;
end;
$$;

-- 4) Guests can't fill the replies table.
create or replace function public.log_guide_reply(_key text, _reply text, _source text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  _question_id bigint;
begin
  if _key is null or _reply is null or _source is null
    or _source not in ('ai', 'app')
    or length(btrim(_reply)) not between 1 and 6000
    -- Guests never reach the model.
    or (_source = 'ai' and auth.uid() is null)
    -- Emails and phone numbers are never kept.
    or _reply ~ '@'
    or translate(_reply, '٠١٢٣٤٥٦٧٨٩ ()-', '0123456789') ~ '(\+|00)?9665[0-9]{8}|05[0-9]{8}' then
    return;
  end if;

  -- Only a question that was just asked, so this can't be used to write freely.
  select id into _question_id from public.guide_questions
    where key = btrim(_key) and last_asked_at > now() - interval '10 minutes';
  if _question_id is null then return; end if;

  if exists (select 1 from public.guide_replies where question_id = _question_id and reply = btrim(_reply)) then
    return;
  end if;
  -- A cap on new rows, so nobody can fill the table by calling this in a loop.
  if auth.uid() is null and (
    length(_reply) > 2000
    or (select count(*) from public.guide_replies where created_at > now() - interval '1 day') >= 1000
  ) then
    return;
  end if;
  insert into public.guide_replies (question_id, reply, source) values (_question_id, btrim(_reply), _source);

  -- The last ten for each question are enough to compare.
  delete from public.guide_replies where question_id = _question_id and id not in (
    select id from public.guide_replies where question_id = _question_id order by id desc limit 10
  );
end;
$$;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
