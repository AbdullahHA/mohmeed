import { parseImageMessage, parsePollMessage } from './chatMedia';
import { parseLocationShareMessage } from './locationShare';
import { parsePlaceShare } from './placeShare';

/** A message as one line of text. Shared places, locations, photos and polls are stored as codes. */
export function messagePreview(text: string): string {
  const place = parsePlaceShare(text);
  if (place) return place.name ? `مكان: ${place.name}` : 'مشاركة مكان';
  if (parseLocationShareMessage(text)) return 'مشاركة موقع';
  if (parseImageMessage(text)) return 'صورة';
  if (parsePollMessage(text)) return 'تصويت';
  return text;
}
