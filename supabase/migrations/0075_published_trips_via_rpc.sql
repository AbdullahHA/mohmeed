-- 0023 opened published trips through table-level SELECT policies. Two
-- problems with that:
--   1. The app's own "رحلاتي" query reads every trip row RLS lets it see, so
--      one published trip would show up in every user's personal trip list.
--   2. The policies expose whole rows: share_code (enough to join the trip)
--      and every budget line, while the page only shows percentages.
-- Published trips are now served by functions that return only what the
-- published page displays, and the table-level policies are gone. App
-- versions older than 1.0.1 see an empty "اكتشف رحلات الآخرين" list.
drop policy if exists "published trips are publicly readable" on public.trips;
drop policy if exists "published trip itinerary is publicly readable" on public.itinerary_items;
drop policy if exists "published trip budget is publicly readable" on public.budget_items;

-- 0017 let any signed-in user insert themselves into any trip whose id they
-- know, and published trips make ids public. Joining by code or invite goes
-- through join_trip_by_code (security definer), so it doesn't need this.
drop policy if exists "organizers add members" on public.trip_members;
create policy "organizers add members" on public.trip_members for insert
  to authenticated with check (public.is_trip_organizer(trip_id));

-- _owner_id null = everyone's published trips except the caller's own.
create or replace function public.list_published_trips(_owner_id uuid default null)
returns table (
  id uuid,
  title text,
  destination text,
  cover_image_url text,
  owner_id uuid,
  owner_name text
)
language sql
security definer
set search_path = public
stable
as $$
  select t.id, t.title, t.destination, t.cover_image_url, t.owner_id, p.name
  from public.trips t
  join public.profiles p on p.id = t.owner_id
  where t.is_published
    and case
      when _owner_id is null then t.owner_id is distinct from auth.uid()
      else t.owner_id = _owner_id
    end
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = t.owner_id)
         or (b.blocker_id = t.owner_id and b.blocked_id = auth.uid())
    )
  order by t.created_at desc
  limit 50;
$$;

-- Null when the trip doesn't exist or isn't published.
create or replace function public.get_published_trip(_trip_id uuid)
returns jsonb
language sql
security definer
set search_path = public
stable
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
        'note', i.note, 'slot', i.slot, 'place_id', i.place_id, 'kind', i.kind
      ) order by i.item_date nulls last, i.day, i.time)
      from public.itinerary_items i where i.trip_id = t.id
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
  where t.id = _trip_id and t.is_published;
$$;

grant execute on function public.list_published_trips(uuid) to anon, authenticated;
grant execute on function public.get_published_trip(uuid) to anon, authenticated;
