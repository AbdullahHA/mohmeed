import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useContent } from '../../context/ContentContext';
import { itemTimeLabel, nextOfDay } from '../../lib/itineraryTime';
import { openLink } from '../../lib/openLink';
import { toIsoDate } from '../../lib/tripDates';
import { getMapsUrl } from '../../utils/place';
import type { ItineraryItem, Trip } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

/** During a trip: what comes next today, and the one after it. */
export default function HomeToday({ trip }: { trip: Trip }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { allPlaces } = useContent();
  // Home draws again every hour, which moves it on.
  const now = new Date();
  const today = toIsoDate(now);
  const items = trip.itinerary.filter((i) => i.itemDate === today);
  const item = nextOfDay(items, now);
  if (!item) return null;
  const then = nextOfDay(items.filter((i) => i.id !== item.id), now);
  const place = item.placeId ? allPlaces.find((p) => p.id === item.placeId) : undefined;
  const withTime = (i: ItineraryItem) => [i.title, itemTimeLabel(i)].filter(Boolean).join('، ');

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.main}
        activeOpacity={0.85}
        accessibilityRole="button"
        onPress={() => navigation.navigate('TripDetail', { tripId: trip.id, tab: 'schedule' }, { pop: true })}
      >
        <View style={styles.icon}>
          <Ionicons name="time-outline" size={iconSize.md} color={colors.primaryInk} />
        </View>
        <View style={styles.words}>
          <Text style={styles.title}>الجاي: {withTime(item)}</Text>
          {then ? <Text style={styles.subtitle}>بعده {withTime(then)}</Text> : null}
        </View>
      </TouchableOpacity>
      {place ? (
        <TouchableOpacity
          style={styles.directions}
          activeOpacity={0.7}
          accessibilityRole="button"
          onPress={() => openLink(getMapsUrl(place.coordinate))}
        >
          <Text style={styles.directionsText}>الاتجاهات</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  main: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 64, padding: spacing.md },
  icon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  directions: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  directionsText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
