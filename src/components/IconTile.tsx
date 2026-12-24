import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Text from './Text';
import { useTheme } from '../context/ThemeContext';
import { iconSize, radius } from '../theme/colors';
import { emojiIcon, glyphBox, GLYPHS, mixColors, type GlyphName } from '../theme/glyphs';

export function Glyph({ name, size = iconSize.md, color }: { name: GlyphName; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox={glyphBox(name)}>
      <Path d={GLYPHS[name]} fill={color} />
    </Svg>
  );
}

type Props = {
  /** #rrggbb. Left out with `emoji`, the icon's own color is used. */
  color?: string;
  size?: number;
  /** Solid color with a white icon. */
  active?: boolean;
  style?: StyleProp<ViewStyle>;
} & ({ glyph: GlyphName; emoji?: undefined } | { emoji: string; glyph?: undefined });

/** A filled icon on a pale tile of its own color: place types, curated lists, communities. */
export default function IconTile({ glyph, emoji, color, size = 62, active, style }: Props) {
  const { colors, scheme } = useTheme();
  const known = emoji !== undefined ? emojiIcon(emoji) : null;
  const valid = color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
  const base = valid ?? known?.color ?? colors.primary;
  const name = glyph ?? known?.glyph;
  const iconPx = Math.round(size * 0.55);
  // The category colors are too dark to see on the dark background.
  const ink = active ? '#ffffff' : scheme === 'dark' ? mixColors(base, '#ffffff', 0.6) : base;
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: size >= 48 ? radius.card : radius.md,
          backgroundColor: active ? base : mixColors(base, colors.surface, scheme === 'dark' ? 0.28 : 0.15),
        },
        style,
      ]}
    >
      {name ? <Glyph name={name} size={iconPx} color={ink} /> : <Text style={{ fontSize: iconPx * 0.8 }}>{emoji}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({ tile: { alignItems: 'center', justifyContent: 'center' } });
