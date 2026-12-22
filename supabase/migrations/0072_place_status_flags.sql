-- Place status flags (product-roadmap-brainstorm.md item 12, "تنبيهات حالة
-- الأماكن" — open/closing soon/booking ending/closed) so the mobile app can
-- later show live status banners on a place or a destination. One table
-- covers both targets (the brainstorm item explicitly says "مكان/وجهة"):
-- exactly one of place_id/destination_id is set per row, enforced by a
-- check constraint, and a partial unique index per target keeps it to one
-- current flag per place and one per destination (admins update the
-- existing row's status/note rather than piling up stale rows).
--
-- Public read, admin-only write — same shape as destinations/places
-- (0001_init.sql): status banners are shown to every app user, not just
-- the admin who set them. Admin write uses the is_admin() security
-- definer helper (0057), per house convention for new policies.
--
-- Safe to re-run: idempotent.

create table if not exists public.place_status_flags (
  id uuid primary key default gen_random_uuid(),
  place_id text references public.places (id) on delete cascade,
  destination_id text references public.destinations (id) on delete cascade,
  status text not null check (status in ('open', 'closing_soon', 'booking_ending', 'closed')),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint place_status_flags_one_target check (
    (place_id is not null and destination_id is null) or
    (place_id is null and destination_id is not null)
  )
);

alter table public.place_status_flags enable row level security;

drop policy if exists "place status flags are public" on public.place_status_flags;
create policy "place status flags are public" on public.place_status_flags for select using (true);

drop policy if exists "admins manage place status flags" on public.place_status_flags;
create policy "admins manage place status flags" on public.place_status_flags for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create unique index if not exists place_status_flags_place_id_key
  on public.place_status_flags (place_id) where place_id is not null;
create unique index if not exists place_status_flags_destination_id_key
  on public.place_status_flags (destination_id) where destination_id is not null;
