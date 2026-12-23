import { useWindowDimensions } from 'react-native';

/**
 * Width of one tile in a wrapping grid that fills the screen edge to edge.
 * Percentage widths can't account for the gap, so they leave an uneven
 * margin on the left that changes with the phone's width.
 */
export function useColumnWidth(columns: number, gap: number, sidePadding: number): number {
  const { width } = useWindowDimensions();
  return Math.floor((width - sidePadding * 2 - gap * (columns - 1)) / columns);
}
