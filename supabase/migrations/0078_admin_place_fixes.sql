-- Two dashboard actions on places that did not work:
--
-- 1. Saving a status ("مغلق" and so on) always failed: the unique indexes
--    from 0072 are partial, and an upsert cannot target a partial index.
--    Plain unique indexes still allow any number of nulls.
-- 2. Merging duplicate places ran as separate requests under the admin's
--    own permissions, which cover neither other users' trip items nor their
--    recommendations. Those rows were skipped and then lost when the
--    duplicate was deleted. merge_places does all of it in one transaction.
--
-- Safe to run more than once.

drop index if exists public.place_status_flags_place_id_key;
create unique index place_status_flags_place_id_key on public.place_status_flags (place_id);
drop index if exists public.place_status_flags_destination_id_key;
create unique index place_status_flags_destination_id_key on public.place_status_flags (destination_id);

create or replace function public.merge_places(_keeper_id text, _duplicate_id text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  -- Same roles as the places page.
  if not public.admin_has_role(array['owner', 'editor', 'mod']) then
    raise exception 'forbidden';
  end if;
  if _keeper_id = _duplicate_id
    or (select count(*) from public.places where id in (_keeper_id, _duplicate_id)) <> 2 then
    raise exception 'invalid_places';
  end if;

  update public.events set place_id = _keeper_id where place_id = _duplicate_id;
  update public.itinerary_items set place_id = _keeper_id where place_id = _duplicate_id;

  -- Where a user or list already has the kept place, that row stays and the
  -- duplicate's is removed with it below.
  insert into public.recommended_places (profile_id, place_id)
    select profile_id, _keeper_id from public.recommended_places where place_id = _duplicate_id
    on conflict do nothing;
  update public.place_quick_ratings r set place_id = _keeper_id
    where r.place_id = _duplicate_id and not exists (
      select 1 from public.place_quick_ratings k where k.place_id = _keeper_id and k.user_id = r.user_id
    );
  update public.curated_list_items i set place_id = _keeper_id
    where i.place_id = _duplicate_id and not exists (
      select 1 from public.curated_list_items k where k.place_id = _keeper_id and k.list_id = i.list_id
    );
  update public.place_status_flags set place_id = _keeper_id
    where place_id = _duplicate_id and not exists (
      select 1 from public.place_status_flags k where k.place_id = _keeper_id
    );

  delete from public.places where id = _duplicate_id;
end;
$$;
revoke all on function public.merge_places(text, text) from public, anon;
grant execute on function public.merge_places(text, text) to authenticated;
