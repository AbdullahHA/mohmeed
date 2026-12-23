-- يلا نسافر: what people ask سند, so the team knows which city to fill in next
--
-- One row per distinct question, counted. It holds no user id, device or date
-- of each question: the dashboard needs to know what is asked, not who asked.
-- The app sends a question here only from the version whose privacy policy says
-- so (build 86); guide-chat itself does not store anything.
--
-- Safe to run more than once.

create table if not exists public.guide_questions (
  id bigint generated always as identity primary key,
  -- The question without filler words, plus its city, so "افضل مطاعم العلا" and
  -- "مطاعم في العلا" are one row. Built by the app (src/lib/guideSearch.ts).
  key text not null unique check (length(key) between 1 and 260),
  question text not null check (length(question) between 1 and 200),
  -- Text, not a foreign key: most of what is asked for isn't in the app yet.
  destination_id text,
  city text check (length(city) <= 80),
  place_type text check (length(place_type) <= 20),
  asked_count integer not null default 1,
  -- open: سند had nothing of ours to answer with. done: he has now.
  status text not null default 'open' check (status in ('open', 'done', 'ignored')),
  answer text check (length(btrim(answer)) between 1 and 1000),
  first_asked_at timestamptz not null default now(),
  last_asked_at timestamptz not null default now()
);
create index if not exists guide_questions_last_asked_idx on public.guide_questions (last_asked_at);
create index if not exists guide_questions_first_asked_idx on public.guide_questions (first_asked_at);

alter table public.guide_questions enable row level security;
revoke all on public.guide_questions from anon, authenticated;
grant select, update, delete on public.guide_questions to authenticated;

-- Same roles as the places page. Everyone else goes through the function below.
drop policy if exists "content team manages guide questions" on public.guide_questions;
create policy "content team manages guide questions" on public.guide_questions for all
  to authenticated
  using (public.admin_has_role(array['owner', 'editor', 'mod']))
  with check (public.admin_has_role(array['owner', 'editor', 'mod']));

-- Counts a question and returns the answer the team wrote for it, if any.
-- Guests can call it, so it refuses anything that isn't a short question.
create or replace function public.log_guide_question(
  _key text,
  _question text,
  _destination_id text,
  _city text,
  _place_type text,
  _in_app boolean
)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  _answer text;
begin
  if _key is null or _question is null
    or length(btrim(_key)) not between 1 and 260
    or length(btrim(_question)) not between 1 and 200
    or length(_destination_id) > 80 or length(_city) > 80 or length(_place_type) > 20
    -- Emails, links, handles and phone or ID numbers are never kept.
    or _question ~* '@|https?:|www\.'
    or regexp_replace(_question, '[\s().+-]', '', 'g') ~ '[0-9٠-٩۰-۹]{6,}' then
    return null;
  end if;

  update public.guide_questions q set
    asked_count = q.asked_count + 1,
    last_asked_at = now(),
    -- Closes by itself once the city is filled in, and reopens if it was
    -- marked done and سند still has nothing to say.
    status = case
      when q.status = 'ignored' then 'ignored'
      when _in_app or q.answer is not null then 'done'
      else 'open'
    end
  where q.key = btrim(_key)
  returning q.answer into _answer;
  if found then return _answer; end if;

  -- A cap on new rows, so nobody can fill the table by calling this in a loop.
  if (select count(*) from public.guide_questions where first_asked_at > now() - interval '1 day') >= 2000 then
    return null;
  end if;
  -- Questions nobody has asked for six months and nobody answered.
  delete from public.guide_questions where last_asked_at < now() - interval '180 days' and answer is null;

  insert into public.guide_questions (key, question, destination_id, city, place_type, status)
  values (btrim(_key), btrim(_question), _destination_id, _city, _place_type,
          case when _in_app then 'done' else 'open' end)
  on conflict (key) do update set asked_count = guide_questions.asked_count + 1, last_asked_at = now();
  return null;
end;
$$;
revoke all on function public.log_guide_question(text, text, text, text, text, boolean) from public;
grant execute on function public.log_guide_question(text, text, text, text, text, boolean) to anon, authenticated;
