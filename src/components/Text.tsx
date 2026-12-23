import React from 'react';
import { PixelRatio, Text as RNText, StyleSheet, type TextProps, type TextStyle } from 'react-native';
import { fonts } from '../theme/typography';

// Drop-in replacement for RN's <Text>: every screen already imports `Text`
// from 'react-native' and sets `fontWeight` inline, but the app's custom
// font (IBM Plex Sans Arabic) is loaded as 4 separate per-weight font
// files — fontWeight alone does nothing for a custom font, especially on
// Android (see yalla-handoff/theme/native/tokens.ts's own note on this).
// This picks the matching font file from the style's fontWeight so every
// existing screen gets the real typeface without rewriting each one to
// use <AppText>.
function familyFor(weight: TextStyle['fontWeight'] | undefined): string {
  switch (String(weight)) {
    case '500':
      return fonts.medium;
    case '600':
      return fonts.semibold;
    case '700':
    case '800':
    case '900':
    case 'bold':
      return fonts.bold;
    default:
      return fonts.regular;
  }
}

// With the phone's text size turned well up, one line no longer holds what it
// did, so a one-line limit gets a second line. Text that sets its own maximum
// size (the tab bar) has no room to grow and keeps its limit.
const LARGE_TEXT_SCALE = 1.3;

export default function Text({ style, numberOfLines, ...rest }: TextProps) {
  const lines =
    numberOfLines === 1 && rest.maxFontSizeMultiplier == null && PixelRatio.getFontScale() >= LARGE_TEXT_SCALE
      ? 2
      : numberOfLines;
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  return (
    <RNText
      allowFontScaling
      maxFontSizeMultiplier={2}
      numberOfLines={lines}
      {...rest}
      style={[{ fontFamily: familyFor(flat.fontWeight) }, style]}
    />
  );
}
