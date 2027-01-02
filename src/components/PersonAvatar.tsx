import React, { useMemo, useState } from 'react';
import { View, Image, StyleSheet, type StyleProp, type ViewStyle, type ImageStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  avatarUrl?: string | null;
  /** Without a photo, their first letter tells people apart in a list. */
  name?: string;
  size?: number;
  style?: StyleProp<ViewStyle | ImageStyle>;
};

// A single, calm fallback for every personal avatar in the app: a real
// photo when there is one, otherwise their first letter or a plain person glyph
// in the brand tint — no emoji faces, so avatars read the same everywhere instead of
// competing for attention.
export default function PersonAvatar({ avatarUrl, name, size = 44, style }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // A photo that was deleted or didn't load leaves the letter, not an empty circle.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const dimension = { width: size, height: size, borderRadius: size / 2 };

  if (avatarUrl && avatarUrl !== failedUrl) {
    return <Image source={{ uri: avatarUrl }} onError={() => setFailedUrl(avatarUrl)} style={[dimension, style] as StyleProp<ImageStyle>} />;
  }
  return (
    <View style={[styles.fallback, dimension, style]}>
      {name?.trim() ? (
        <Text style={{ color: colors.primaryInk, fontSize: size * 0.42, fontWeight: '700' }} maxFontSizeMultiplier={1}>
          {Array.from(name.trim())[0]}
        </Text>
      ) : (
        <Ionicons name="person" size={size * 0.52} color={colors.primaryInk} />
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  fallback: {
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
