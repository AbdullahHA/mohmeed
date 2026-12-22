-- Personal document expiry tracker (passport/visa/insurance/etc.) — a
-- brand-new, private per-user feature. Checked first: `trip_documents`
-- (0021) is trip-scoped booking documents (flights/stays/tickets, with
-- starts_at/ends_at being travel dates, not expiry), and
-- PassportScreen/UserPassportScreen are a stamps/gamification feature
-- (countries visited), not real identity-document storage. Nothing
-- existing overlaps with this.
--
-- Mirrors the exact profile_id/auth.uid() RLS pattern from migration 0068
-- (favorite_destinations/loyalty_memberships/wishlist_items): a single
-- "for all using/with check" policy, no public-read policy at all. This is
-- more sensitive than any of those three (passport/visa/insurance expiry
-- dates are real identity-document data), so the same "never shown to
-- another user, not even a friend" reasoning applies even more strongly
-- here — there is no screen anywhere that shows another user's documents.

create table if not exists public.personal_documents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('passport', 'national_id', 'visa', 'insurance', 'other')),
  title text not null check (char_length(title) between 1 and 100),
  expiry_date date not null,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now()
);

alter table public.personal_documents enable row level security;

drop policy if exists "users manage their own personal documents" on public.personal_documents;
create policy "users manage their own personal documents" on public.personal_documents for all
  to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
