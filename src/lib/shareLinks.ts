// WhatsApp and most chat apps only make https links tappable, so a
// yallansafer:// link reached people as plain text. These open a small web
// page (admin-web/public/go) with one button for the app and one for the App
// Store. What's after the # stays on the phone and never reaches the server.
const OPEN_PAGE = 'https://abdullahha.github.io/mohmeed/go/';

export function profileLink(username: string): string {
  return `${OPEN_PAGE}#u=${username}`;
}

export function communityLink(communityId: string): string {
  return `${OPEN_PAGE}#c=${encodeURIComponent(communityId)}`;
}

export function tripInviteLink(code: string): string {
  return `${OPEN_PAGE}#j=${code}`;
}
