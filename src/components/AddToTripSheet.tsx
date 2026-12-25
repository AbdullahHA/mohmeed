import React, { useMemo, useState } from 'react';
import { StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import BottomSheet from './BottomSheet';
import DayPicker, { tripDateRange } from './DayPicker';
import PersonAvatar from './PersonAvatar';
import RtlScrollRow from './RtlScrollRow';
import SlotPicker, { SLOT_LABELS } from './SlotPicker';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { toName } from '../lib/toName';
import { formatTripDateRange, itemDayName, planLength, sortTrips, toIsoDate, tripPhase } from '../lib/tripDates';
import { sameCity } from '../lib/tripDestination';
import type { ItinerarySlot, Trip } from '../types';

/** The day chosen for it: a date, or a day's number in a trip without dates. */
export type ChosenDay = { itemDate: string | null; dayNumber: number | null };

type Props = {
  visible: boolean;
  placeName: string;
  /** The place's city: a trip to it comes first. */
  cityName?: string;
  isRestaurant: boolean;
  trips: Trip[];
  onClose: () => void;
  onAdd: (trip: Trip, day: ChosenDay, slot: ItinerarySlot | null, notifyGroup: boolean) => void;
  onNewTrip: () => void;
};

export default function AddToTripSheet({ visible, ...rest }: Props) {
  // Rendered fresh every time, so it always opens on its own suggestion.
  return visible ? <Sheet {...rest} /> : null;
}

const suggestedDay = (trip: Trip | undefined): ChosenDay => ({
  itemDate: trip && tripPhase(trip) === 'ongoing' ? toIsoDate(new Date()) : null,
  dayNumber: null,
});

function Sheet({ placeName, cityName, isRestaurant, trips, onClose, onAdd, onNewTrip }: Omit<Props, 'visible'>) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();

  // Only trips it can still be added to, the ones to this city first.
  const choices = useMemo(() => {
    const open = sortTrips(
      trips.filter((t) => tripPhase(t) !== 'ended' && t.members?.find((m) => m.id === profile?.id)?.role !== 'viewer')
    );
    const here = (t: Trip) => !!cityName && sameCity(t.destination, cityName);
    return [...open.filter(here), ...open.filter((t) => !here(t))];
  }, [trips, cityName, profile?.id]);

  const [tripId, setTripId] = useState(choices[0]?.id ?? null);
  const [day, setDay] = useState<ChosenDay>(() => suggestedDay(choices[0]));
  const [slot, setSlot] = useState<ItinerarySlot | null>(null);
  const [notifyGroup, setNotifyGroup] = useState(true);
  const [adding, setAdding] = useState(false);

  const trip = choices.find((t) => t.id === tripId);
  const dates = trip ? tripDateRange(trip.startDate, trip.endDate) : [];
  const numberedDays = trip && dates.length === 0 ? planLength(trip.itinerary) : 0;
  const others = (trip?.members ?? []).filter((m) => m.id !== profile?.id);
  const chosen = [day.itemDate || day.dayNumber ? itemDayName(day.itemDate, day.dayNumber) : null, slot && SLOT_LABELS[slot]]
    .filter(Boolean)
    .join(' · ');

  return (
    <BottomSheet title={`أضف «${placeName}» لرحلتك`} subtitle="عشان يطلع في جدولك ويذكّرك فيه" onClose={onClose}>
      <Text style={styles.label}>{choices.length > 0 ? 'أي رحلة؟' : 'ما عندك رحلة جاية تنضاف لها'}</Text>
      <View style={styles.trips}>
        {choices.map((choice) => {
          const active = choice.id === tripId;
          return (
            <TouchableOpacity
              key={choice.id}
              style={[styles.trip, active && styles.tripActive]}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => {
                setTripId(choice.id);
                setDay(suggestedDay(choice));
                setSlot(null);
              }}
            >
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={iconSize.md}
                color={active ? colors.primaryInk : colors.textFaint}
              />
              <View style={styles.flex}>
                <Text style={styles.tripTitle}>{choice.title}</Text>
                <Text style={styles.tripMeta}>
                  {[choice.destination, tripPhase(choice) === 'undated' ? null : formatTripDateRange(choice.startDate, choice.endDate)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity style={styles.newTrip} activeOpacity={0.8} accessibilityRole="button" onPress={onNewTrip}>
          <Ionicons name="add-circle-outline" size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.newTripText}>رحلة جديدة</Text>
        </TouchableOpacity>
      </View>

      {trip ? (
        <>
          <Text style={styles.label}>أي يوم؟</Text>
          {dates.length > 0 ? (
            <DayPicker days={dates} selected={day.itemDate} noneLabel="بدون يوم" onSelect={(itemDate) => setDay({ itemDate, dayNumber: null })} />
          ) : numberedDays > 0 ? (
            <RtlScrollRow contentContainerStyle={styles.days}>
              {[null, ...Array.from({ length: numberedDays }, (_, i) => i + 1)].map((dayNumber) => {
                const active = day.dayNumber === dayNumber;
                return (
                  <TouchableOpacity
                    key={dayNumber ?? 0}
                    style={[styles.day, active && styles.tripActive]}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => setDay({ itemDate: null, dayNumber })}
                  >
                    <Text style={[styles.dayText, active && styles.dayTextActive]}>{dayNumber ? itemDayName(null, dayNumber) : 'بدون يوم'}</Text>
                  </TouchableOpacity>
                );
              })}
            </RtlScrollRow>
          ) : (
            <Text style={styles.hint}>هذي الرحلة ما تحددت تواريخها، فبينضاف بدون يوم</Text>
          )}

          <Text style={styles.label}>أي وقت؟</Text>
          <View style={styles.slots}>
            <SlotPicker value={slot} onChange={setSlot} variant={isRestaurant ? 'meal' : 'time'} />
          </View>

          {others.length > 0 ? (
            <View style={styles.notify}>
              <Text style={styles.notifyTitle}>خبّر الشلة</Text>
              <View style={styles.faces}>
                {others.slice(0, 5).map((m) => (
                  <PersonAvatar key={m.id} avatarUrl={m.avatarUrl} name={m.name} size={22} />
                ))}
              </View>
              <Switch value={notifyGroup} onValueChange={setNotifyGroup} accessibilityLabel="خبّر الشلة" />
            </View>
          ) : null}
        </>
      ) : null}

      <TouchableOpacity
        style={[styles.submit, (!trip || adding) && styles.disabled]}
        activeOpacity={0.85}
        accessibilityRole="button"
        disabled={!trip || adding}
        onPress={() => {
          if (!trip) return;
          setAdding(true);
          onAdd(trip, day, slot, notifyGroup && others.length > 0);
        }}
      >
        <Text style={styles.submitText}>{adding ? 'نضيفه...' : chosen ? `أضف ${toName(chosen)}` : 'أضف للرحلة'}</Text>
      </TouchableOpacity>
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  label: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  trips: { gap: spacing.sm },
  trip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  tripActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  tripTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  tripMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  newTrip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  newTripText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  days: { flexDirection: 'row-reverse', gap: spacing.sm },
  day: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dayText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  dayTextActive: { color: colors.primaryInk, fontWeight: '700' },
  slots: { flexDirection: 'row-reverse' },
  notify: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  notifyTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  faces: { flex: 1, flexDirection: 'row-reverse', gap: spacing.xs },
  submit: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  submitText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
