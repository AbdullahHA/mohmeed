-- Notification delivery tracking + sound category (product-roadmap-
-- brainstorm.md item 3, "تتبع هل توصل فعليًا + نغمات مخصصة حسب نوع التنبيه").
-- Checked how push actually works first: src/lib/pushNotifications.ts only
-- registers/stores the Expo token in push_tokens; the only server-side
-- sender is supabase/functions/smart-api (admin-web's Notifications.tsx
-- broadcast tool, and Support.tsx's ticket-reply push) — see that function
-- for the matching edge-function change.
--
-- IMPORTANT: a separate agent already shipped the *client* side tonight
-- (src/lib/notificationDelivery.ts, src/lib/notificationSounds.ts,
-- src/lib/pushNotifications.ts's new listeners) against its own guessed
-- schema, written exactly so only that one lib file would need to change
-- if the real migration differed. This migration matches that guessed
-- shape instead of inventing a different one, since the client code is
-- already written and tested against it:
--   - notification_deliveries is flat (title/body/category/data denormalized
--     per row) rather than a join table into notifications_log — a
--     per-recipient "my notifications" feed never needs that join, and the
--     client already reads it flat.
--   - category is free text, not constrained to a fixed list here — the
--     client's SOUND_CATEGORY_KEYS ('default'|'trip'|'social'|'chat'|
--     'admin', see notificationSounds.ts) is where that vocabulary is
--     normalized; an unrecognized value there safely falls back to
--     'default' rather than erroring, so the two deliberately aren't
--     locked together by a DB check constraint.
--   - no insert policy for `authenticated`: rows are only ever written by
--     smart-api using the service role (bypasses RLS). The client only
--     needs to select its own rows and flip delivered_at/opened_at on them
--     (ackNotificationDelivered/ackNotificationOpened call .update()
--     directly, not an RPC) — a plain "own row" update policy covers that;
--     it can't leak to other users since select is equally own-row-only.
create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text,
  category text,
  data jsonb,
  sent_at timestamptz not null default now(),
  delivered_at timestamptz,
  opened_at timestamptz
);

alter table public.notification_deliveries enable row level security;

create index if not exists notification_deliveries_profile_id_idx
  on public.notification_deliveries (profile_id, sent_at desc);

drop policy if exists "users read their own notification deliveries" on public.notification_deliveries;
create policy "users read their own notification deliveries" on public.notification_deliveries for select
  to authenticated using (profile_id = auth.uid());

drop policy if exists "users ack their own notification deliveries" on public.notification_deliveries;
create policy "users ack their own notification deliveries" on public.notification_deliveries for update
  to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

drop policy if exists "admins read all notification deliveries" on public.notification_deliveries;
create policy "admins read all notification deliveries" on public.notification_deliveries for select
  to authenticated using (public.is_admin());

-- sound_category on notifications_log: lets admin-web tag a *broadcast*
-- with what kind of alert it is (separate from the per-recipient
-- notification_deliveries.category above, which the edge function sets on
-- every send, broadcast or not). Same vocabulary as
-- src/lib/notificationSounds.ts's SOUND_CATEGORY_KEYS, constrained here
-- (unlike the per-row column above) because this one is admin-set through
-- a dropdown-shaped UI, not client-normalized — 'admin' is the sensible
-- default since every existing notifications_log row is a team
-- announcement/broadcast. Added with a default + a separate check
-- constraint (not inlined in the add column) so existing inserts that
-- don't set it (e.g. Notifications.tsx today) keep working unchanged.
alter table public.notifications_log
  add column if not exists sound_category text not null default 'admin';

alter table public.notifications_log
  drop constraint if exists notifications_log_sound_category_check;
alter table public.notifications_log
  add constraint notifications_log_sound_category_check
  check (sound_category in ('default', 'trip', 'social', 'chat', 'admin'));
