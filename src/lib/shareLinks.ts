// WhatsApp and most chat apps only make https links tappable, so a
// yallansafer:// link reached people as plain text. These open a small web
// page (admin-web/go) with one button for the app and one for the App
// Store. What's after the # stays on the phone and never reaches the server.
const OPEN_PAGE = 'https://abdullahha.github.io/mohmeed/go/';

export const STORE_URL = 'https://apps.apple.com/sa/app/id6828879673';

export function profileLink(username: string): string {
  return `${OPEN_PAGE}#u=${username}`;
}

export function communityLink(communityId: string): string {
  return `${OPEN_PAGE}#c=${encodeURIComponent(communityId)}`;
}

export function tripInviteLink(code: string): string {
  return `${OPEN_PAGE}#j=${code}`;
}

/** The trip itself in the browser, for someone without the app. */
export function tripWebLink(code: string): string {
  return `${OPEN_PAGE}trip.html#j=${code}`;
}

export function placeLink(placeId: string): string {
  return `${OPEN_PAGE}#p=${encodeURIComponent(placeId)}`;
}

/** What a place looks like in WhatsApp: its name, where it is, and the link. */
export function placeShareText(place: { id: string; name: string }, about: string): string {
  return [place.name, about, `شفه في يلا نسافر: ${placeLink(place.id)}`].filter(Boolean).join('\n');
}
