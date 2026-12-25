import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';

/** Shown while the lists on screen are the copy saved on the phone. */
export default function OfflineBar({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { showingSavedCopy, reloadAll } = useAppState();
  const { offline, refresh } = useContent();
  if (!showingSavedCopy && !offline) return null;
  return (
    <View style={[styles.bar, style]} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={iconSize.sm} color={colors.textMuted} />
      <Text style={styles.text}>ما فيه نت. هذي آخر نسخة محفوظة</Text>
      <TouchableOpacity
        hitSlop={12}
        activeOpacity={0.7}
        accessibilityRole="button"
        onPress={() => {
          reloadAll();
          refresh();
        }}
      >
        <Text style={styles.retry}>تحديث</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  bar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.gutter,
  },
  text: { flex: 1, color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  retry: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700' },
});
