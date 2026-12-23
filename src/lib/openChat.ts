// The friend whose chat is on screen, so a banner isn't shown for a message
// the person is already reading.
let openFriendId: string | null = null;

export function setOpenChat(friendId: string | null) {
  openFriendId = friendId;
}

export function isChatOpenWith(friendId: unknown): boolean {
  return typeof friendId === 'string' && friendId === openFriendId;
}
