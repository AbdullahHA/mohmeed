import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View, type ImageStyle, type StyleProp } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { timeZoneOf } from '../data/destinations';
import { eventDates, eventPrice, type EventRow as Event } from '../lib/events';
import { findDestinationByName } from '../lib/tripDestination';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

/** An event's photo, or its city's when it has none. */
export function EventImage({ event, style }: { event: Event; style: StyleProp<ImageStyle> }) {
  const { destinations } = useContent();
  const city = findDestinationByName(destinations, event.city);
  if (!city) return <PlaceImage source={{ uri: event.image_url ?? '' }} placeType="events" style={style} />;
  return <PlaceImage source={event.image_url ? { uri: event.image_url } : city.image} destinationId={city.id} style={style} />;
}

export default function EventRow({ event, showCity = true }: { event: Event; showCity?: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations } = useContent();
  const timeZone = timeZoneOf(findDestinationByName(destinations, event.city));
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.85}
      accessibilityRole="button"
      onPress={() => navigation.navigate('EventDetail', { eventId: event.id })}
    >
      <EventImage event={event} style={styles.photo} />
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={2}>{event.name}</Text>
        <Text style={styles.line} numberOfLines={1}>{eventDates(event.starts_at, event.ends_at, timeZone)}</Text>
        <Text style={styles.line} numberOfLines={1}>
          {[showCity ? event.city : null, event.category, eventPrice(event.price_from)].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  photo: { width: 72, height: 72, borderRadius: radius.md },
  words: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  line: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
});
