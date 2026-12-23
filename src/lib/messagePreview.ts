import { parseLocationShareMessage } from './locationShare';
import { parsePlaceShareMessage } from './placeShare';

/** A message as one line of text. Shared places and locations are stored as codes. */
export function messagePreview(text: string): string {
  if (parsePlaceShareMessage(text)) return 'مشاركة مكان';
  if (parseLocationShareMessage(text)) return 'مشاركة موقع';
  return text;
}
