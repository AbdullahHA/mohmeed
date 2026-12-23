-- Rows in public.notifications (friend request, added to a trip, new
-- follower, guide application, guide message) only showed inside the app.
-- This sends each new one to the owner's phone through the
-- push-notification Edge Function. Until that function is deployed the
-- calls fail quietly and in-app notifications keep working as before.
--
-- Safe to run more than once.

create extension if not exists pg_net;

alter table public.notifications add column if not exists pushed_at timestamptz;

create or replace function public.push_notification_row()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://jxsdiumqzbjxrvkmydgu.supabase.co/functions/v1/push-notification',
    body := jsonb_build_object('id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
exception when others then
  -- A push must never undo the friend request or message that caused it.
  return new;
end;
$$;
revoke all on function public.push_notification_row() from public, anon, authenticated;

drop trigger if exists trg_push_notification_row on public.notifications;
create trigger trg_push_notification_row
  after insert on public.notifications
  for each row execute function public.push_notification_row();

-- A phone's push token belongs to whoever is signed in on it now. The
-- app's own upsert could not move a token left behind by another account,
-- so the second user got no pushes and the first user's went to that phone.
create or replace function public.register_push_token(_token text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  if _token is null or _token !~ '^Expo(nent)?PushToken\[.+\]$' or length(_token) > 200 then
    raise exception 'invalid_token';
  end if;
  insert into public.push_tokens (profile_id, expo_push_token)
  values (auth.uid(), _token)
  on conflict (expo_push_token) do update set profile_id = excluded.profile_id;
end;
$$;
revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;
