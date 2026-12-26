import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import DesertHero from '../DesertHero';
import PlaceImage from '../PlaceImage';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useContent } from '../../context/ContentContext';
import { countOf, DAYS, PEOPLE } from '../../lib/arabicCount';
import { daysBetween, daysUntilTrip, formatTripDate, formatTripDateRange, toIsoDate, tripPhase } from '../../lib/tripDates';
import { findDestinationByName, NEUTRAL_COVER } from '../../lib/tripDestination';
import type { Trip } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

/** بكرة، بعد يومين، اليوم 2 من 5 */
function when(trip: Trip): string | null {
  const phase = tripPhase(trip);
  const days = daysUntilTrip(trip);
  if (days === null || phase === 'undated') return null;
  if (phase === 'ongoing') return `اليوم ${1 - days} من ${daysBetween(trip.startDate, trip.endDate) + 1}`;
  return days === 1 ? 'بكرة' : `بعد ${countOf(days, DAYS)}`;
}

/** The trip Home is about, over its city's photo, with any other going on now and the one after it underneath. */
export default function HomeTripCard({ trip, alsoOn, next }: { trip: Trip; alsoOn: Trip[]; next: Trip | null }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { allDestinations } = useContent();
  const city = findDestinationByName(allDestinations, trip.destination);
  const people = trip.memberIds.length + (trip.people?.length ?? 0);
  const badge = when(trip);
  const details = [
    tripPhase(trip) === 'undated' ? 'بدون تاريخ للحين' : formatTripDateRange(trip.startDate, trip.endDate),
    people > 1 ? countOf(people, PEOPLE) : null,
  ].filter(Boolean);
  const open = (tripId: string) => navigation.navigate('TripDetail', { tripId }, { pop: true });
  const line = (other: Trip, text: string) => (
    <TouchableOpacity key={other.id} style={styles.line} activeOpacity={0.7} accessibilityRole="button" onPress={() => open(other.id)}>
      <Text style={styles.lineText}>{text}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={[trip.title, badge, ...details].filter(Boolean).join('، ')}
        onPress={() => open(trip.id)}
      >
        {!city && trip.coverImage === NEUTRAL_COVER ? (
          <DesertHero style={StyleSheet.absoluteFill} />
        ) : (
          <PlaceImage source={trip.coverImage} destinationId={city?.id} style={styles.photo} />
        )}
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
        <View style={styles.words}>
          {/* Behind the words only, so the photo keeps its own light. */}
          <LinearGradient colors={['rgba(10,14,30,0)', 'rgba(10,14,30,0.7)']} locations={[0, 0.6]} style={StyleSheet.absoluteFill} />
          <Text style={styles.title}>{trip.title}</Text>
          <Text style={styles.details}>{details.join(' · ')}</Text>
        </View>
      </TouchableOpacity>
      {alsoOn.length > 0 || next ? (
        <View style={styles.lines}>
          {alsoOn.map((other) =>
            line(
              other,
              `وشغّالة معها: ${other.title}، ${other.endDate === toIsoDate(new Date()) ? 'آخر يوم لها اليوم' : `إلى ${formatTripDate(other.endDate)}`}`
            )
          )}
          {next ? line(next, `بعدها: ${next.destination}، ${formatTripDate(next.startDate)}`) : null}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { marginHorizontal: spacing.lg, marginBottom: spacing.md },
  card: { minHeight: 190, justifyContent: 'space-between', borderRadius: radius.card, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  photo: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  // On a photo, so the same in both modes.
  badge: {
    alignSelf: 'flex-end',
    margin: spacing.md,
    backgroundColor: '#fff',
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  badgeText: { color: '#141a2b', fontSize: fontSize.small, fontWeight: '700' },
  words: { marginTop: 'auto', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, paddingTop: spacing.xxl, gap: 2 },
  title: { color: '#fff', fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  details: { color: '#fff', fontSize: fontSize.small, textAlign: 'right' },
  lines: { marginBottom: -spacing.sm },
  line: { minHeight: 44, justifyContent: 'center' },
  lineText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
});
