-- يلا نسافر: the "تواصل معنا" page
-- The official phone number and accounts, one row each, filled in from the
-- dashboard so changing one doesn't need an app update. The app shows only the
-- ones that exist. Guests see them too: someone who can't sign in needs them.

create table if not exists public.contact_channels (
  key text primary key check (key in (
    'whatsapp', 'phone', 'email', 'hours',
    'instagram', 'x', 'tiktok', 'snapchat', 'youtube', 'linkedin', 'facebook'
  )),
  value text not null,
  updated_at timestamptz not null default now(),
  -- The app turns these into links, so only the shapes it expects.
  constraint contact_channels_value_shape check (
    case
      when key in ('whatsapp', 'phone') then value ~ '^\+?[0-9]{5,15}$'
      when key = 'email' then value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(value) <= 120
      when key = 'hours' then length(btrim(value)) between 1 and 80
      when key = 'linkedin' then value ~ '^(company|in|school)/[A-Za-z0-9._%-]{1,100}$'
      else value ~ '^[A-Za-z0-9._-]{1,100}$'
    end
  )
);

alter table public.contact_channels enable row level security;
grant select on public.contact_channels to anon, authenticated;
grant insert, update, delete on public.contact_channels to authenticated;

drop policy if exists "contact channels readable by everyone" on public.contact_channels;
create policy "contact channels readable by everyone" on public.contact_channels for select
  to anon, authenticated using (true);

drop policy if exists "owner manages contact channels" on public.contact_channels;
create policy "owner manages contact channels" on public.contact_channels for all
  to authenticated
  using (public.admin_has_role(array['owner']))
  with check (public.admin_has_role(array['owner']));
