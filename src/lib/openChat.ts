// The chat on screen, so a banner isn't shown for a message the person is
// already reading: a friend's id, a community's, or a trip's.
let openId: string | null = null;

export function setOpenChat(id: string | null) {
  openId = id;
}

export function isChatOpenWith(id: unknown): boolean {
  return typeof id === 'string' && id === openId;
}
