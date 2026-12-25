import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import RtlScrollRow from './RtlScrollRow';
import SectionHeader from './SectionHeader';
import TourGuideCard from './TourGuideCard';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { eventDates, eventPrice, loadUpcomingEvents, type EventRow } from '../lib/events';
import { loadApprovedGuides, type TourGuideRow } from '../lib/tourGuides';
import { PLACE_TYPE_LABELS } from '../data/places';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

/** The app's own places, events and guides for the city a community is about. */
export default function CommunityCity({ destinationId }: { destinationId: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations, places } = useContent();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [guides, setGuides] = useState<TourGuideRow[]>([]);

  const city = destinations.find((d) => d.id === destinationId);
  const cityName = city?.name;
  const topPlaces = useMemo(
    () => places.filter((p) => p.destinationId === destinationId).sort((a, b) => b.rating - a.rating).slice(0, 10),
    [places, destinationId]
  );

  useEffect(() => {
    if (!cityName) return;
    let cancelled = false;
    loadUpcomingEvents()
      .then((all) => !cancelled && setEvents(all.filter((e) => e.city.trim() === cityName.trim()).slice(0, 5)))
      .catch(() => {});
    loadApprovedGuides(destinationId)
      .then((all) => !cancelled && setGuides(all.slice(0, 8)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cityName, destinationId]);

  if (!city) return null;

  return (
    <View style={styles.wrap}>
      {topPlaces.length > 0 ? (
        <View>
          <SectionHeader
            title={`أماكن في ${city.name}`}
            actionLabel="عرض الكل"
            onActionPress={() => navigation.navigate('DestinationDetail', { destinationId })}
          />
          <RtlScrollRow contentContainerStyle={styles.row}>
            {topPlaces.map((place) => (
              <TouchableOpacity
                key={place.id}
                style={styles.place}
                activeOpacity={0.88}
                onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
              >
                <PlaceImage source={place.image} placeType={place.type} style={styles.placeImage} />
                <Text style={styles.name} numberOfLines={1}>{place.name}</Text>
                <View style={styles.meta}>
                  {place.rating > 0 ? <Ionicons name="star" size={iconSize.xs} color={colors.accent} /> : null}
                  <Text style={styles.metaText} numberOfLines={1}>
                    {place.rating > 0 ? `${place.rating.toFixed(1)} · ` : ''}{PLACE_TYPE_LABELS[place.type]}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </RtlScrollRow>
        </View>
      ) : null}

      {events.length > 0 ? (
        <View>
          <SectionHeader title="الفعاليات القادمة" actionLabel="عرض الكل" onActionPress={() => navigation.navigate('Events')} />
          <View style={styles.list}>
            {events.map((e) => (
              <TouchableOpacity
                key={e.id}
                style={styles.event}
                activeOpacity={0.85}
                onPress={() => navigation.navigate('EventDetail', { eventId: e.id })}
              >
                <PlaceImage source={{ uri: e.image_url ?? '' }} placeType="events" style={styles.eventImage} />
                <View style={styles.eventBody}>
                  <Text style={styles.name} numberOfLines={1}>{e.name}</Text>
                  <Text style={styles.metaText} numberOfLines={1}>
                    {[eventDates(e.starts_at, e.ends_at), eventPrice(e.price_from)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      {guides.length > 0 ? (
        <View>
          <SectionHeader
            title="مرشدين سياحيين"
            actionLabel="عرض الكل"
            onActionPress={() => navigation.navigate('TourGuides', { destinationId })}
          />
          <RtlScrollRow contentContainerStyle={styles.row}>
            {guides.map((g) => (
              <TourGuideCard key={g.id} guide={g} width={260} onPress={() => navigation.navigate('TourGuideProfile', { guideId: g.id })} />
            ))}
          </RtlScrollRow>
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.cityLink}
        activeOpacity={0.8}
        onPress={() => navigation.navigate('DestinationDetail', { destinationId })}
      >
        <Text style={styles.cityLinkText}>افتح صفحة {city.name}</Text>
        <Ionicons name="chevron-back" size={iconSize.sm} color={colors.primaryInk} />
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { gap: spacing.xl, paddingVertical: spacing.lg },
    row: { flexDirection: 'row-reverse', gap: spacing.md, paddingHorizontal: spacing.lg },
    place: { width: 140, gap: spacing.xs },
    placeImage: { width: 140, height: 100, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
    name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
    meta: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
    metaText: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
    list: { gap: spacing.sm, paddingHorizontal: spacing.lg },
    event: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.card,
      padding: spacing.md,
    },
    eventImage: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
    eventBody: { flex: 1, gap: spacing.xs },
    cityLink: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 },
    cityLinkText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  });
