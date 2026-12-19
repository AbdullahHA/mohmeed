-- Real gap found during the 2026-12-19 audit: the friendships INSERT policy
-- (0001_init.sql) only checked that the caller is one of the two parties
-- (`auth.uid() = user_id or auth.uid() = friend_id`) — it never required an
-- actual pending friend_requests row. Since auth.uid() always equals the
-- caller's own id, any authenticated user could insert a friendships row
-- naming themselves and ANY other user, instantly becoming their "friend"
-- with zero consent from that person — bypassing the whole request/accept
-- flow that friend_requests (0008) enforces, including its block check.
--
-- This isn't just a UX shortcut: friendships gates real access elsewhere —
-- direct_messages (0007), and crucially check_ins visibility including
-- *private* check-ins (0010, 0030). A forged friendship let anyone read a
-- stranger's private check-in history (real-world location trail) without
-- any request ever being sent or accepted, as long as that stranger hadn't
-- already blocked them.
--
-- The app only ever inserts a friendships row from one place
-- (AppState.acceptFriendRequest), always as the recipient completing a
-- pending request: {user_id: requesterId, friend_id: <acceptor, the caller>}.
-- Lock the policy down to exactly that shape.

drop policy if exists "users add friendships they're part of" on public.friendships;

create policy "accepting a pending friend request creates the friendship"
  on public.friendships for insert
  to authenticated
  with check (
    auth.uid() = friend_id
    and exists (
      select 1 from public.friend_requests fr
      where fr.sender_id = user_id
        and fr.recipient_id = friend_id
    )
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = user_id and b.blocked_id = friend_id)
         or (b.blocker_id = friend_id and b.blocked_id = user_id)
    )
  );
