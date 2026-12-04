-- user_reports, community_reports and community_requests all have a free
-- `reason text not null` column with no length limit at all (unlike
-- check_in_comments.text, which already has `check (char_length(text)
-- between 1 and 300)`) — any authenticated user can submit an arbitrarily
-- large report/request body repeatedly, an unvalidated-input/storage-abuse
-- gap (OWASP Mobile: unvalidated input). ReportSheet.tsx's free-text note
-- (combined with the picked reason into the string actually sent) also had
-- no client-side maxLength, matched separately in the app code.
alter table public.user_reports
  add constraint user_reports_reason_length check (char_length(reason) between 1 and 500);

alter table public.community_reports
  add constraint community_reports_reason_length check (char_length(reason) between 1 and 500);

alter table public.community_requests
  add constraint community_requests_reason_length check (char_length(reason) between 1 and 500);
