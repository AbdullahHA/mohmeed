import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import { formatIsoDate, tripDateRange } from '../DayPicker';
import PlaceImage from '../PlaceImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useAppState } from '../../context/AppState';
import { useContent } from '../../context/ContentContext';
import { useTheme } from '../../context/ThemeContext';
import { Alert } from '../../lib/alert';
import { cityAskedAbout, planPlaceFinder } from '../../lib/guideSearch';
import { findDestinationByName, NEUTRAL_COVER } from '../../lib/tripDestination';
import type { RootStackParamList } from '../../navigation/types';
import type { ChatMessage, Trip } from '../../types';

const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

type Props = { message: ChatMessage; onClose: () => void };

/** Turns سند's plan into a new trip, or adds it to one of the person's trips. */
export default function PlanToTripSheet({ message, onClose }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, createTrip, addPlanItems } = useAppState();
  const { places, destinations } = useContent();
  const [busy, setBusy] = useState<string | null>(null);
  // Kept between tries: the trip made the first time, and the id of each line,
  // so trying again neither makes a second trip nor repeats a line.
  const made = useRef<Trip | null>(null);
  const ids = useRef<Record<string, string>>({});
  const city = message.planCity ?? cityAskedAbout([message.text], destinations);

  const addPlan = (trip: Trip) => {
    const dates = tripDateRange(trip.startDate, trip.endDate);
    const placeIn = planPlaceFinder(message, destinations, places);
    const lines = (message.planDays ?? []).flatMap(({ activities }, i) => {
      const date = dates[i];
      const itemDate = date ? formatIsoDate(date) : null;
      const dayNumber = date ? null : i + 1;
      return activities.map((title, j) => ({
        id: (ids.current[`${trip.id}:${i}:${j}`] ??= Crypto.randomUUID()),
        title,
        day: date ? WEEKDAY_AR[date.getDay()] : `اليوم ${i + 1}`,
        itemDate,
        dayNumber,
        placeId: placeIn(title)?.id ?? null,
      }));
    });
    const missing = lines.filter(
      (line) => !trip.itinerary.some((i) => i.title === line.title && (i.itemDate ?? null) === line.itemDate && (i.dayNumber ?? null) === line.dayNumber)
    );
    return missing.length === 0 ? Promise.resolve(true) : addPlanItems(trip.id, missing);
  };

  const pick = async (existing: Trip | null) => {
    if (busy) return;
    if (!existing && !city) {
      onClose();
      Alert.alert('أي مدينة؟', 'ما عرفنا مدينة الخطة. سوّ الرحلة أول، وبعدها ارجع وأضف لها الخطة.', [
        { text: 'مو الحين', style: 'cancel' },
        { text: 'سوّ الرحلة', onPress: () => navigation.navigate('CreateTrip') },
      ]);
      return;
    }
    setBusy(existing?.id ?? 'new');
    let trip = existing ?? made.current;
    if (!trip && city) {
      trip = await createTrip({
        title: `رحلة ${city}`,
        destination: city,
        coverImage: findDestinationByName(destinations, city)?.image ?? NEUTRAL_COVER,
        startDate: '—',
        endDate: '—',
        memberIds: [],
        budgetTotal: 0,
        travelerType: null,
        needs: [],
        datesMode: 'exact',
        flexibleMonth: null,
        flexibleDays: null,
      });
      made.current = trip;
    }
    const added = trip ? await addPlan(trip) : false;
    setBusy(null);
    if (!trip) {
      Alert.alert('ما انحفظت الرحلة', 'تأكد من الاتصال وحاول مرة ثانية.');
    } else if (!added) {
      Alert.alert('ما انضافت الخطة', existing ? 'تأكد من الاتصال وحاول مرة ثانية.' : 'الرحلة انحفظت بدون الجدول. اضغط مرة ثانية ونضيفه لها.');
    } else {
      onClose();
      navigation.navigate('TripDetail', { tripId: trip.id }, { pop: true });
    }
  };

  const others = trips.filter((t) => t.id !== made.current?.id);
  return (
    <BottomSheet title="وين نحط الخطة؟" onClose={onClose}>
      <TouchableOpacity style={styles.newTrip} activeOpacity={0.85} disabled={!!busy} accessibilityRole="button" onPress={() => pick(null)}>
        {busy === 'new' ? (
          <ActivityIndicator color={colors.textOnPrimary} />
        ) : (
          <Ionicons name="add" size={iconSize.lg} color={colors.textOnPrimary} />
        )}
        <Text style={styles.newTripText}>سوّها رحلة جديدة</Text>
      </TouchableOpacity>
      {others.length > 0 ? <Text style={styles.label}>أو أضفها لرحلة عندك</Text> : null}
      <View>
        {others.map((trip) => (
          <TouchableOpacity key={trip.id} style={styles.row} activeOpacity={0.7} disabled={!!busy} accessibilityRole="button" onPress={() => pick(trip)}>
            <PlaceImage source={trip.coverImage} style={styles.cover} />
            <View style={styles.text}>
              <Text style={styles.name} numberOfLines={1}>{trip.title}</Text>
              <Text style={styles.city} numberOfLines={1}>{trip.destination}</Text>
            </View>
            {busy === trip.id ? <ActivityIndicator color={colors.primaryInk} /> : <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />}
          </TouchableOpacity>
        ))}
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  newTrip: {
    minHeight: 48,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  newTripText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  label: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  row: { minHeight: 64, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  cover: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  text: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  city: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
