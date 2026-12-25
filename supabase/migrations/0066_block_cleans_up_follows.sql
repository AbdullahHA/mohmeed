-- Blocking a user removes the mutual friendship (already handled client-side)
-- but never removed any existing `follows` row in either direction. The
-- client can only delete the direction where it is the follower (RLS:
-- "users unfollow others" requires auth.uid() = follower_id), so a follow
-- in the *other* direction (the blocked user following the blocker) stayed
-- in place after a block. That row kept a real side channel open: e.g.
-- "users see own trip windows and those they follow" (0011) still let the
-- blocked user read the blocker's trip windows via that stale follow row.
-- Safe to re-run.

create or replace function public.unfollow_both_directions(p_other_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  -- Only usable right after a block between the two parties exists, so this
  -- cannot be used to sever an arbitrary pair's follow relationship.
  if not exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_other_id)
       or (b.blocker_id = p_other_id and b.blocked_id = auth.uid())
  ) then
    raise exception 'no block exists between these users';
  end if;

  delete from public.follows f
  where (f.follower_id = auth.uid() and f.following_id = p_other_id)
     or (f.follower_id = p_other_id and f.following_id = auth.uid());
end;
$$;

revoke all on function public.unfollow_both_directions(uuid) from public;
grant execute on function public.unfollow_both_directions(uuid) to authenticated;
