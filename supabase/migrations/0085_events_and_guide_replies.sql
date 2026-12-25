-- يلا نسافر: what سند answered, next to what people asked; a photo and a
-- starting price for each event; and the level next to a traveler's name.
--
-- Safe to run more than once.

-- 1) Events. Both are optional: an empty price means "not known" and the app
-- shows nothing, 0 means free.
alter table public.events add column if not exists image_url text;
alter table public.events add column if not exists price_from numeric(10, 2);
alter table public.events drop constraint if exists events_price_from_check;
alter table public.events add constraint events_price_from_check check (price_from >= 0);

-- 2) سند's replies. Like guide_questions, a row says nothing about who asked.
-- Only the team reads them, and none is shown to anyone else until the team
-- saves it as the question's answer.
create table if not exists public.guide_replies (
  id bigint generated always as identity primary key,
  question_id bigint not null references public.guide_questions(id) on delete cascade,
  reply text not null check (length(reply) between 1 and 6000),
  -- ai: written by the model. app: a list of the app's own places or events.
  source text not null check (source in ('ai', 'app')),
  created_at timestamptz not null default now()
);
create index if not exists guide_replies_question_idx on public.guide_replies (question_id, id desc);

alter table public.guide_replies enable row level security;
revoke all on public.guide_replies from anon, authenticated;
grant select, delete on public.guide_replies to authenticated;

drop policy if exists "content team reads guide replies" on public.guide_replies;
create policy "content team reads guide replies" on public.guide_replies for all
  to authenticated
  using (public.admin_has_role(array['owner', 'editor', 'mod']));

create or replace function public.log_guide_reply(_key text, _reply text, _source text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  _question_id bigint;
begin
  if _key is null or _reply is null or _source is null
    or _source not in ('ai', 'app')
    or length(btrim(_reply)) not between 1 and 6000
    -- Guests never reach the model.
    or (_source = 'ai' and auth.uid() is null)
    -- Emails and phone numbers are never kept.
    or _reply ~ '@'
    or translate(_reply, '٠١٢٣٤٥٦٧٨٩ ()-', '0123456789') ~ '(\+|00)?9665[0-9]{8}|05[0-9]{8}' then
    return;
  end if;

  -- Only a question that was just asked, so this can't be used to write freely.
  select id into _question_id from public.guide_questions
    where key = btrim(_key) and last_asked_at > now() - interval '10 minutes';
  if _question_id is null then return; end if;

  if exists (select 1 from public.guide_replies where question_id = _question_id and reply = btrim(_reply)) then
    return;
  end if;
  insert into public.guide_replies (question_id, reply, source) values (_question_id, btrim(_reply), _source);

  -- The last ten for each question are enough to compare.
  delete from public.guide_replies where question_id = _question_id and id not in (
    select id from public.guide_replies where question_id = _question_id order by id desc limit 10
  );
end;
$$;
revoke all on function public.log_guide_reply(text, text, text) from public;
grant execute on function public.log_guide_reply(text, text, text) to anon, authenticated;

-- A reply can be kept as the question's answer, so answers may be as long.
alter table public.guide_questions drop constraint if exists guide_questions_answer_check;
alter table public.guide_questions add constraint guide_questions_answer_check
  check (length(btrim(answer)) between 1 and 6000);

-- 3) A traveler's points, for the level shown next to their name (سائح،
-- مستكشف، مستكشف ذهبي…). Trips are private, so this returns only the total.
-- SPEC §18: trip 100, country 150, post 80, rating 20.
create or replace function public.traveler_points(_user_id uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when public.blocked_with_me(_user_id) then null else (
    100 * (select count(*) from public.trip_members m where m.profile_id = _user_id)
    + 80 * (select count(*) from public.travel_posts p where p.user_id = _user_id)
    + 20 * (select count(*) from public.place_quick_ratings r where r.user_id = _user_id)
    + 150 * (select count(*) from (
        select d.country from public.visited_stamps v
          join public.destinations d on d.id = v.destination_id
          where v.profile_id = _user_id and d.country <> ''
        union
        select case when m.kind = 'country' then m.name else m.country end
          from public.manual_visited_places m
          where m.profile_id = _user_id
            and coalesce(case when m.kind = 'country' then m.name else m.country end, '') <> ''
      ) countries)
  )::integer end;
$$;
revoke all on function public.traveler_points(uuid) from public, anon;
grant execute on function public.traveler_points(uuid) to authenticated;

notify pgrst, 'reload schema';

select 'تم' as "النتيجة";
