import { placeLink } from './shareLinks';

// Between friends a shared place is a code that holds its id. Trips and
// communities get readable lines with the place's link instead, because older
// versions of the app show the code there as it is. The app turns both into a card.
const SHARE_PREFIX = '__PLACE_SHARE__:';
const LINK_LINE = 'شفه في يلا نسافر: ';

export function encodePlaceShareMessage(placeId: string): string {
  return SHARE_PREFIX + placeId;
}

/** What a place looks like in WhatsApp and in group chats: its name, where it is, and the link. */
export function placeShareText(place: { id: string; name: string }, about: string): string {
  return [place.name, about, LINK_LINE + placeLink(place.id)].filter(Boolean).join('\n');
}

/** Only for a message that is nothing but a shared place. */
export function parsePlaceShare(text: string): { placeId: string; name: string | null } | null {
  if (text.startsWith(SHARE_PREFIX)) {
    const placeId = text.slice(SHARE_PREFIX.length);
    return placeId ? { placeId, name: null } : null;
  }
  const lines = text.split('\n');
  const last = lines[lines.length - 1];
  const start = LINK_LINE + placeLink('');
  if (lines.length < 2 || lines.length > 3 || !last.startsWith(start)) return null;
  try {
    const placeId = decodeURIComponent(last.slice(start.length));
    return placeId ? { placeId, name: lines[0] } : null;
  } catch {
    return null;
  }
}
