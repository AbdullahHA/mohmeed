import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { itemTimeLabel } from '../lib/itineraryTime';
import type { ItinerarySlot } from '../types';
import type { RootStackParamList } from '../navigation/types';

export type PlanItem = {
  key: string;
  title: string;
  note?: string | null;
  time: string;
  slot: ItinerarySlot | null;
  dayNumber?: number | null;
  placeId?: string | null;
};

/** A ready plan before it's copied: each of its days with what's on it. A stop
 * the app has a page for opens it. */
export default function PlanDays({ items }: { items: PlanItem[] }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { places } = useContent();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const days = [...new Set(items.map((item) => item.dayNumber ?? null))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  return (
    <View style={styles.days}>
      {days.map((day) => (
        <View key={day ?? 'none'} style={styles.card}>
          {day ? <Text style={styles.day}>اليوم {day}</Text> : days.length > 1 ? <Text style={styles.day}>بدون يوم محدد</Text> : null}
          {items
            .filter((item) => (item.dayNumber ?? null) === day)
            .map((item) => {
              const { placeId } = item;
              const stop = (
                <>
                  <Text style={styles.when} maxFontSizeMultiplier={1.4}>{itemTimeLabel(item) ?? '—'}</Text>
                  <View style={styles.words}>
                    <Text style={styles.title}>{item.title}</Text>
                    {item.note ? <Text style={styles.note}>{item.note}</Text> : null}
                  </View>
                </>
              );
              return placeId && places.some((p) => p.id === placeId) ? (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.item, styles.link]}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('PlaceDetail', { placeId })}
                >
                  {stop}
                  <Ionicons name="chevron-back" size={iconSize.sm} color={colors.primaryInk} />
                </TouchableOpacity>
              ) : (
                <View key={item.key} style={styles.item}>{stop}</View>
              );
            })}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  days: { gap: spacing.md },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  day: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  item: { flexDirection: 'row-reverse', gap: spacing.md, paddingVertical: spacing.xs },
  link: { minHeight: 44, alignItems: 'center' },
  when: { minWidth: 58, color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  words: { flex: 1 },
  title: { color: colors.text, fontSize: fontSize.subtitle, textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
