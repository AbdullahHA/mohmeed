import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle: string;
  /** What a tap does, when the title doesn't say it. */
  action?: string;
  onPress: () => void;
  onClose: () => void;
};

/** A card at the top of Home: opens its page, and the X puts it away (see src/lib/homeCards.ts). */
export default function HomeCard({ icon, title, subtitle, action, onPress, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.main}
        activeOpacity={0.85}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[title, subtitle, action].filter(Boolean).join('، ')}
      >
        <View style={styles.iconWrap}>
          <Ionicons name={icon} size={iconSize.md} color={colors.accentDark} />
        </View>
        <View style={styles.textWrap}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          {action ? (
            <View style={styles.action}>
              <Text style={styles.actionText}>{action}</Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.close}
        activeOpacity={0.6}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={`إغلاق ${title}`}
      >
        <Ionicons name="close" size={iconSize.md} color={colors.accentDark} />
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  main: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingRight: spacing.md,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: { flex: 1 },
  title: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.accentDark, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  action: {
    alignSelf: 'flex-end',
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
  },
  actionText: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700' },
  close: { width: 44, minHeight: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});
