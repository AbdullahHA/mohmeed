-- Every comparable social-graph action already notifies the other side
-- (friend_request, friend_request_accepted, trip_joined/trip_added —
-- 0026_notifications.sql) except `follows` — a real retention signal
-- ("so-and-so started following you") currently generates nothing,
-- an inconsistency rather than a deliberate product choice (the other
-- three triggers cover every other place two profiles connect). Same
-- shape as notify_friend_request.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('friend_request', 'friend_request_accepted', 'trip_joined', 'trip_added', 'new_follower'));

create or replace function public.notify_new_follower()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  follower_name text;
begin
  select name into follower_name from public.profiles where id = new.follower_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (
    new.following_id,
    'new_follower',
    'متابع جديد',
    coalesce(follower_name, 'مستخدم') || ' بدأ يتابعك',
    jsonb_build_object('followerId', new.follower_id)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_new_follower on public.follows;
create trigger trg_notify_new_follower
  after insert on public.follows
  for each row execute function public.notify_new_follower();
