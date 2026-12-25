import { parseLocationShareMessage } from './locationShare';
import { parsePlaceShareMessage } from './placeShare';
import { parseImageMessage, parsePollMessage } from './tripChatMedia';

/** A message as one line of text. Shared places, locations, photos and polls are stored as codes. */
export function messagePreview(text: string): string {
  if (parsePlaceShareMessage(text)) return 'مشاركة مكان';
  if (parseLocationShareMessage(text)) return 'مشاركة موقع';
  if (parseImageMessage(text)) return 'صورة';
  if (parsePollMessage(text)) return 'استطلاع';
  return text;
}
