-- Loyalty memberships, favorite destinations and the wishlist were the last
-- three user features stored only in AsyncStorage on-device (no Supabase
-- sync at all) — flagged as an open decision point in docs/daily-audit-log.md
-- (2026-12-16 onward). The user decided today these should sync like every
-- other piece of app data, so they survive device changes / reinstalls.
-- Mirrors the existing profile_id/auth.uid() RLS pattern used by
-- visited_stamps and manual_visited_places (0001_init.sql, 0049) — all
-- three new tables are private to their owner (no public-read policy, since
-- unlike visited_stamps these are never shown on another user's profile —
-- WalletScreen already tells the user "برامج الولاء خاصة بك").

create table if not exists public.favorite_destinations (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  destination_id text not null references public.destinations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, destination_id)
);

alter table public.favorite_destinations enable row level security;

drop policy if exists "users manage their own favorite destinations" on public.favorite_destinations;
create policy "users manage their own favorite destinations" on public.favorite_destinations for all
  to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create table if not exists public.loyalty_memberships (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  airline text not null check (char_length(airline) between 1 and 100),
  member_number text not null check (char_length(member_number) between 1 and 100),
  created_at timestamptz not null default now()
);

alter table public.loyalty_memberships enable row level security;

drop policy if exists "users manage their own loyalty memberships" on public.loyalty_memberships;
create policy "users manage their own loyalty memberships" on public.loyalty_memberships for all
  to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null default now()
);

alter table public.wishlist_items enable row level security;

drop policy if exists "users manage their own wishlist items" on public.wishlist_items;
create policy "users manage their own wishlist items" on public.wishlist_items for all
  to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
