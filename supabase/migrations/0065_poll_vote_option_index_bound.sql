-- trip_message_polls.options already bounds array_length between 2 and 6
-- (0042_trip_chat_media.sql), and the client (CreatePollSheet.tsx,
-- MAX_OPTIONS = 6) never lets a poll have more than 6 options — but
-- trip_poll_votes.option_index itself had no matching bound, so a vote
-- row with an index that doesn't correspond to any real option (negative,
-- or past the last option) was possible. It wouldn't crash the UI — it
-- would just silently inflate totalVoters/percentages in PollMessageCard
-- without ever showing in any option's bar. Matches the max option count,
-- not a per-poll dynamic length (that needs a trigger, not worth it here).
-- Safe to re-run: idempotent.
alter table public.trip_poll_votes drop constraint if exists trip_poll_votes_option_index_check;
alter table public.trip_poll_votes add constraint trip_poll_votes_option_index_check
  check (option_index >= 0 and option_index < 6);
