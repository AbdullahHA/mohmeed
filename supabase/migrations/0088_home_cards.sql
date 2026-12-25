-- يلا نسافر: the cards at the top of Home
-- One row per card, so the dashboard decides which ones show, for how long, and
-- when one comes back after someone closes it with the X. Dates are stored as
-- days around the occasion, so a choice made this year also holds next year.
-- Without this table the app uses the same defaults (src/lib/homeCards.ts).
-- Safe to run more than once: it never overwrites a saved choice.

create table if not exists public.home_cards (
  key text primary key check (key in (
    'new-year', 'ramadan', 'eid-fitr', 'eid-adha', 'founding-day', 'national-day',
    'year-wrapped', 'birthday', 'trip-return'
  )),
  enabled boolean not null default true,
  -- Days before the occasion that the card starts showing.
  lead_days integer not null default 0 check (lead_days between 0 and 60),
  -- Days it stays, counting the first day of the occasion.
  lasts_days integer not null default 1 check (lasts_days between 1 and 31),
  -- Days until a closed card comes back. 0: the next time the app opens. Null: not again.
  hide_days integer default 3 check (hide_days between 0 and 60),
  updated_at timestamptz not null default now()
);

insert into public.home_cards (key, lead_days, lasts_days, hide_days) values
  ('new-year', 12, 1, 3),
  ('ramadan', 14, 3, 3),
  ('eid-fitr', 21, 4, 3),
  ('eid-adha', 21, 4, 3),
  ('founding-day', 10, 1, 3),
  ('national-day', 14, 1, 3),
  ('year-wrapped', 12, 14, 3),
  ('birthday', 0, 1, null),
  ('trip-return', 0, 7, null)
on conflict (key) do nothing;

alter table public.home_cards enable row level security;
revoke all on public.home_cards from anon, authenticated;
grant select on public.home_cards to anon, authenticated;
grant update on public.home_cards to authenticated;

drop policy if exists "home cards readable by everyone" on public.home_cards;
create policy "home cards readable by everyone" on public.home_cards for select
  to anon, authenticated using (true);

drop policy if exists "staff change home cards" on public.home_cards;
create policy "staff change home cards" on public.home_cards for update
  to authenticated
  using (public.admin_has_role(array['owner', 'editor']))
  with check (public.admin_has_role(array['owner', 'editor']));

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
