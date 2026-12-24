import React, { useEffect, useRef } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';

type Props = ScrollViewProps & {
  /** Where the item to open on sits in the content. It's put in the middle.
   * Null while it's still being measured. Without it the row opens at the right. */
  focus?: { x: number; width: number } | null;
};

// A horizontal ScrollView whose content is laid out row-reverse (the app's RTL
// look under forced-LTR). The scroll offset itself is never RTL-aware, so on
// its own the view rests at the LEFT edge on mount — showing the content's
// LAST items and leaving the true first (rightmost, most prominent) item
// scrolled out of view until the user drags right. Scrolling to the end here
// puts the resting view at the right edge instead, where the first item is.
export default function RtlScrollRow({ focus, onContentSizeChange, onLayout, style, contentContainerStyle, ...props }: Props) {
  const ref = useRef<React.ElementRef<typeof ScrollView>>(null);
  const contentWidth = useRef(0);
  const rowWidth = useRef(0);
  const placed = useRef(false);

  const place = (animated: boolean) => {
    if (focus === undefined) {
      ref.current?.scrollToEnd({ animated: false });
      return;
    }
    if (!focus || !contentWidth.current || !rowWidth.current) return;
    const middle = focus.x + focus.width / 2 - rowWidth.current / 2;
    const x = Math.max(0, Math.min(middle, contentWidth.current - rowWidth.current));
    ref.current?.scrollTo({ x, animated: animated && placed.current });
    placed.current = true;
  };

  useEffect(() => {
    if (focus) place(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.x, focus?.width]);

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      // ScrollView defaults to flexGrow: 1, so when this sits directly in a
      // bounded flex column (no wrapping outer ScrollView) it stretches to
      // fill the remaining screen height instead of hugging its content.
      style={[{ flexGrow: 0, flexShrink: 0 }, style]}
      // Content narrower than the screen would otherwise hug the LEFT edge,
      // leaving a hole on the right where the first item belongs.
      contentContainerStyle={[{ flexGrow: 1 }, contentContainerStyle]}
      onContentSizeChange={(w, h) => {
        contentWidth.current = w;
        place(false);
        onContentSizeChange?.(w, h);
      }}
      onLayout={(e) => {
        rowWidth.current = e.nativeEvent.layout.width;
        if (focus) place(false);
        onLayout?.(e);
      }}
      {...props}
    />
  );
}
