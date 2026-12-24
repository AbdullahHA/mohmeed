import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useIsTeam } from '../lib/teamBadge';

/** «الفريق», for people the owner confirmed. Nobody can put it on themselves. */
export default function TeamBadge({ userId }: { userId: string | null | undefined }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!useIsTeam(userId)) return null;
  return (
    <View style={styles.badge} accessible accessibilityLabel="من فريق يلا نسافر">
      <Ionicons name="shield-checkmark" size={iconSize.xs} color={colors.primaryInk} />
      <Text style={styles.text} maxFontSizeMultiplier={1.5}>الفريق</Text>
    </View>
  );
}

type PersonNameProps = {
  userId: string | null | undefined;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  children: React.ReactNode;
};

/** A person's name wherever it shows, with the team's badge when they have it. */
export function PersonName({ userId, style, numberOfLines, children }: PersonNameProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const name = <Text style={style} numberOfLines={numberOfLines}>{children}</Text>;
  if (!useIsTeam(userId)) return name;
  return (
    <View style={styles.row}>
      <View style={styles.name}>{name}</View>
      <TeamBadge userId={userId} />
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  name: { flexShrink: 1 },
  badge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  text: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700' },
});
