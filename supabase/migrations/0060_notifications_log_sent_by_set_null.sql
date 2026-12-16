-- notifications_log.sent_by (0001_init.sql) was `not null references
-- profiles(id)` with no delete action — defaults to RESTRICT. Any admin
-- who has ever sent a broadcast notification from admin-web therefore
-- cannot delete their own account: delete-account's
-- `auth.admin.deleteUser()` would hit this foreign key and fail outright,
-- directly contradicting the Privacy Policy's "تقدر تحذف حسابك وكل
-- بياناتك نهائيًا بنفسك في أي وقت" promise. Every other "who did this
-- administrative action" column in the schema (community_requests.
-- reviewed_by, events.created_by, itinerary_items/budget_items.
-- assignee_id/paid_by/added_by) already uses `on delete set null` for
-- exactly this reason — this just brings sent_by in line with that
-- established pattern instead of leaving the broadcast log itself intact.
alter table public.notifications_log alter column sent_by drop not null;

alter table public.notifications_log drop constraint if exists notifications_log_sent_by_fkey;

alter table public.notifications_log
  add constraint notifications_log_sent_by_fkey
  foreign key (sent_by) references public.profiles (id) on delete set null;
