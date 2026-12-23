import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

/** The sides to pass to a SafeAreaView whose image runs under the status bar. */
export const TOP_IMAGE_EDGES = ['left', 'right', 'bottom'] as const;

/** A light clock, for a screen whose fixed header is always dark. */
export function LightStatusBar() {
  return useIsFocused() ? <StatusBar style="light" /> : null;
}

type ScrollHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;

/**
 * Lets the picture at the top of a screen run up behind the clock and battery
 * instead of leaving an empty strip there. Once the picture has scrolled away, a
 * bar in the page color takes its place so the text doesn't run into the clock.
 *
 * `tone` is what the picture is: a photo gets a light clock over a soft shade,
 * the drawn desert gets a dark clock.
 */
export function useTopImage(imageHeight: number, tone: 'photo' | 'desert' = 'photo', onScrollToo?: ScrollHandler) {
  const { colors, scheme } = useTheme();
  const { top } = useSafeAreaInsets();
  const focused = useIsFocused();
  const [passed, setPassed] = useState(false);
  const passedRef = useRef(false);

  const onScroll = useCallback<ScrollHandler>(
    (event) => {
      onScrollToo?.(event);
      const next = event.nativeEvent.contentOffset.y >= imageHeight - spacing.xl;
      if (next === passedRef.current) return;
      passedRef.current = next;
      setPassed(next);
    },
    [imageHeight, onScrollToo],
  );

  const overImage = tone === 'photo' ? 'light' : 'dark';
  const overPage = scheme === 'dark' ? 'light' : 'dark';

  const statusBar = (
    <>
      {focused ? <StatusBar style={passed ? overPage : overImage} /> : null}
      {passed ? (
        <View pointerEvents="none" style={[styles.bar, { height: top, backgroundColor: colors.background }]} />
      ) : tone === 'photo' && top > 0 ? (
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(10,14,30,0.5)', 'rgba(10,14,30,0)']}
          style={[styles.bar, { height: top + spacing.xl }]}
        />
      ) : null}
    </>
  );

  return {
    /** Goes on the picture. */
    imageStyle: { height: imageHeight + top },
    /** Goes on the buttons placed over the picture. */
    buttonsStyle: { top: top + spacing.sm },
    /** Goes on the ScrollView. */
    scrollProps: { onScroll, scrollEventThrottle: 16 },
    /** Goes right after the ScrollView. */
    statusBar,
  };
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0 },
});
