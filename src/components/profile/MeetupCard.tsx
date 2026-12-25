import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useContent } from '../../context/ContentContext';
import { countOf, FRIENDS } from '../../lib/arabicCount';
import { toName } from '../../lib/toName';
import { formatTripDate } from '../../lib/tripDates';
import type { RootStackParamList } from '../../navigation/types';

/** Friends who will be in the same city on the same days as you. */
export default function MeetupCard() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { meetupMatches } = useAppState();
  const { cityOf } = useContent();
  const first = meetupMatches[0];
  if (!first) return null;
  const city = cityOf(first.destinationId)?.name ?? 'وجهتك';
  const when = first.theirTrip.startDate ? ` ${formatTripDate(first.theirTrip.startDate)}` : '';
  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.9}
      accessibilityRole="button"
      onPress={() => navigation.navigate('UserProfile', { userId: first.user.id })}
    >
      <View style={styles.icon}>
        <Ionicons name="airplane" size={iconSize.sm} color={colors.textOnPrimary} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>رحلة {first.user.name} {toName(city)}{when}</Text>
        <Text style={styles.subtitle}>
          {meetupMatches.length === 1
            ? 'من أصدقائك، وبتكونون هناك بنفس الأيام. نلتقي؟'
            : `${countOf(meetupMatches.length, FRIENDS)} بيكونون هناك بنفس أيامك. نلتقي؟`}
        </Text>
      </View>
      <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  icon: { width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
