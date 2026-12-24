-- Someone invited who has no account yet can see the trip before signing up,
-- as before 0090. They see who invited them and how many are going, but not
-- the members' names. Joining still needs an account. Safe to run twice.
create or replace function public.preview_trip_by_code(_code text)
returns table (
  trip_id uuid,
  title text,
  destination text,
  cover_image_url text,
  start_date text,
  end_date text,
  owner_name text,
  member_names text[],
  member_count int,
  itinerary_count int,
  already_member boolean
)
language plpgsql
security definer set search_path = public
as $$
declare
  guest boolean := auth.uid() is null;
  _trip_id uuid;
begin
  if guest then
    -- Only full codes, so short guesses never open anything.
    select t.id into _trip_id from public.trips t
      where length(btrim(_code)) >= 8 and upper(t.share_code) = upper(btrim(_code));
  else
    _trip_id := public.trip_id_for_code(_code);
  end if;
  if _trip_id is null then
    return;
  end if;
  return query
  select
    t.id,
    t.title,
    t.destination,
    t.cover_image_url,
    t.start_date,
    t.end_date,
    o.name,
    case when guest then array[]::text[]
      else coalesce(array_agg(p.name order by tm.joined_at) filter (where p.name is not null), array[]::text[]) end,
    count(tm.profile_id)::int,
    (select count(*) from public.itinerary_items i where i.trip_id = t.id)::int,
    exists (select 1 from public.trip_members m where m.trip_id = t.id and m.profile_id = auth.uid())
  from public.trips t
  join public.profiles o on o.id = t.owner_id
  left join public.trip_members tm on tm.trip_id = t.id
  left join public.profiles p on p.id = tm.profile_id
  where t.id = _trip_id
  group by t.id, o.name;
end;
$$;
revoke all on function public.preview_trip_by_code(text) from public;
grant execute on function public.preview_trip_by_code(text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة",
  case when has_function_privilege('anon', 'public.preview_trip_by_code(text)', 'execute') then 'نعم' else 'لا' end as "الضيف يشوف الدعوة";
