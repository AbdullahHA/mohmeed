import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { maxWidth } from '../theme/colors';

/** From this width a grid fits two more tiles at about the size they have on a phone. */
const WIDE = 600;

/**
 * Width of one tile in a wrapping grid that fills the page edge to edge.
 * Percentage widths can't account for the gap, so they leave an uneven
 * margin on the left that changes with the phone's width.
 */
export function useColumnWidth(columns: number, gap: number, sidePadding: number): number {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const page = Math.min(width, maxWidth.page) - left - right;
  const count = columns > 1 && page >= WIDE ? columns + 2 : columns;
  return Math.floor((page - sidePadding * 2 - gap * (count - 1)) / count);
}

/** Keeps a bottom sheet off a camera or clock that is on the side of the screen. Goes on what holds the sheet. */
export function useSheetSides() {
  const { left, right } = useSafeAreaInsets();
  return { paddingLeft: left, paddingRight: right };
}
