import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Text from './Text';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Tab<K extends string> = { key: K; label: string; count?: number };

type Props<K extends string> = {
  tabs: readonly Tab<K>[];
  value: K;
  onChange: (key: K) => void;
};

/** One bar split into parts, for switching between two to four lists on a page. */
export default function SegmentedTabs<K extends string>({ tabs, value, onChange }: Props<K>) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {tabs.map(({ key, label, count }) => {
        const active = key === value;
        return (
          <TouchableOpacity
            key={key}
            style={[styles.tab, active && styles.tabActive]}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(key)}
          >
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
            {count ? (
              <View style={[styles.count, active && styles.countActive]}>
                <Text style={[styles.countText, active && styles.countTextActive]} maxFontSizeMultiplier={1.3}>{count > 99 ? '99+' : count}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  bar: {
    flexDirection: 'row-reverse',
    gap: spacing.xs,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.button,
    padding: spacing.xs,
  },
  // Longer labels get more room, so four of them fit on the smallest phone.
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 40,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.tag,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  label: { flexShrink: 1, color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  labelActive: { color: colors.primaryInk, fontWeight: '700' },
  count: { minWidth: 20, minHeight: 20, borderRadius: radius.pill, paddingHorizontal: spacing.xs, backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  countActive: { backgroundColor: colors.primary },
  countText: { color: colors.textMuted, fontSize: fontSize.tiny, fontWeight: '700' },
  countTextActive: { color: colors.textOnPrimary },
});
