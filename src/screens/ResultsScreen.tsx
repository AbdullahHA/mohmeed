import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderButton, HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useFriendRatings } from '../hooks/useFriendRatings';
import { useUserLocation } from '../hooks/useUserLocation';
import { distanceFromCity, formatDistance, haversineDistanceKm } from '../lib/geo';
import { PLACE_TYPE_LABELS, type Place } from '../data/places';
import { useContent } from '../context/ContentContext';
import CityRow from '../components/CityRow';
import EventRow from '../components/EventRow';
import NothingFound from '../components/NothingFound';
import PlaceRow from '../components/PlaceRow';
import { useFullWidth } from '../components/PageColumn';
import PlacesMapView from '../components/PlacesMapView';
import type { RootStackParamList } from '../navigation/types';
import { countOf, PLACES, RESULTS } from '../lib/arabicCount';
import { loadUpcomingEvents, type EventRow as Event } from '../lib/events';
import { countFound, logMissedSearch, missingCity, searchContent } from '../lib/search';
import { inName } from '../lib/toName';

type Route = RouteProp<RootStackParamList, 'Results'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type SortMode = 'default' | 'nearest';
type ViewMode = 'list' | 'map';

export default function ResultsScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { title, category, destinationId } = route.params;
  const query = route.params.query?.trim() ?? '';
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { places, destinations, refresh } = useContent();
  const { locating, coords, requestLocation } = useUserLocation();
  const friends = useFriendRatings();

  const [sort, setSort] = useState<SortMode>('default');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [refreshing, setRefreshing] = useState(false);

  // Only a search looks in the events. Null until they arrive.
  const [events, setEvents] = useState<Event[] | null>(null);
  const [eventsFailed, setEventsFailed] = useState(false);
  const loadEvents = useCallback(async () => {
    if (!query) return;
    try {
      setEvents(await loadUpcomingEvents());
    } catch {
      setEventsFailed(true);
    }
  }, [query]);
  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refresh(), loadEvents()]);
    setRefreshing(false);
  };

  const all = useMemo(() => {
    const listed = places.filter((p) => (!category || p.type === category) && (!destinationId || p.destinationId === destinationId));
    return query ? searchContent(query, destinations, listed, events ?? []) : { cities: [], events: [], places: listed, otherEvents: [] };
  }, [places, destinations, category, destinationId, query, events]);
  const { places: found } = all;
  const others = countFound(all) - found.length;

  const byDistance = sort === 'nearest' ? coords : null;
  const results = useMemo(
    () =>
      byDistance
        ? [...found].sort((a, b) => haversineDistanceKm(byDistance, a.coordinate) - haversineDistanceKm(byDistance, b.coordinate))
        : found,
    [found, byDistance]
  );
  const isEmpty = countFound(all) === 0;
  const missing = isEmpty && query ? missingCity(query, destinations, places) : null;
  const waiting = isEmpty && !!query && !events && !eventsFailed;
  const mapOpen = viewMode === 'map' && results.length > 0;
  useFullWidth(mapOpen);

  useEffect(() => {
    if (query && isEmpty && events) logMissedSearch(query);
  }, [query, isEmpty, events]);

  const city = destinations.find((d) => d.id === destinationId);
  const whereIs = (place: Place) => {
    const placeCity = city ?? destinations.find((d) => d.id === place.destinationId);
    const distance = coords ? `${formatDistance(haversineDistanceKm(coords, place.coordinate))} منك` : null;
    if (city) return distance ?? distanceFromCity(place.coordinate, city);
    return [placeCity?.name, distance].filter(Boolean).join(' · ');
  };

  const handleNearestToggle = async () => {
    if (sort === 'nearest') setSort('default');
    else if (coords || (await requestLocation())) setSort('nearest');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
          {isEmpty ? null : (
            <Text style={styles.headerCount}>
              {others > 0 ? countOf(results.length + others, RESULTS) : countOf(results.length, PLACES)}
            </Text>
          )}
        </View>
        {results.length > 0 ? (
          <HeaderButton
            icon={viewMode === 'list' ? 'map-outline' : 'list-outline'}
            label={viewMode === 'list' ? 'عرض الخريطة' : 'عرض القائمة'}
            onPress={() => setViewMode((m) => (m === 'list' ? 'map' : 'list'))}
          />
        ) : (
          <HeaderSpacer />
        )}
      </View>

      {results.length > 1 ? (
        <View style={styles.filterBar}>
          <TouchableOpacity
            style={[styles.filterChip, byDistance && styles.filterChipActive]}
            activeOpacity={0.8}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ selected: !!byDistance }}
            disabled={locating}
            onPress={handleNearestToggle}
          >
            {locating ? (
              <ActivityIndicator size="small" color={colors.primaryInk} />
            ) : (
              <Ionicons name="navigate-outline" size={iconSize.xs} color={byDistance ? colors.primaryInk : colors.text} />
            )}
            <Text style={[styles.filterChipText, byDistance && styles.filterChipTextActive]}>الأقرب</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {waiting ? (
        <ActivityIndicator color={colors.primaryInk} style={styles.waiting} />
      ) : isEmpty ? (
        <NothingFound
          title={
            missing
              ? `${missing} مو عندنا للحين`
              : query
                ? `ما لقينا «${query}»`
                : `ما فيه ${category ? PLACE_TYPE_LABELS[category] : 'أماكن'} ${city ? `${inName(city.name)} ` : ''}للحين`
          }
          subtitle={missing ? 'اسأل سند عنها، أو اقترح علينا مكان فيها.' : query ? 'جرّب اسم أقصر، أو اسأل سند، أو اقترحه علينا.' : 'اسأل سند، أو اقترح علينا مكان تعرفه.'}
          question={query || `وش أفضل ${category ? PLACE_TYPE_LABELS[category] : 'أماكن'}${city ? ` ${inName(city.name)}` : ''}؟`}
          suggest={missing ? { city: missing } : { name: query || undefined, city: city?.name }}
        />
      ) : mapOpen ? (
        <PlacesMapView
          places={results}
          onMarkerPress={(place) => navigation.navigate('PlaceDetail', { placeId: place.id })}
        />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
          ListHeaderComponent={
            <>
              {all.cities.map((c) => <CityRow key={c.id} city={c} />)}
              {all.events.map((e) => <EventRow key={e.id} event={e} />)}
            </>
          }
          ListFooterComponent={
            category && destinationId ? (
              <TouchableOpacity
                style={styles.otherCities}
                activeOpacity={0.7}
                accessibilityRole="button"
                onPress={() => navigation.setParams({ destinationId: undefined, title: PLACE_TYPE_LABELS[category] })}
              >
                <Text style={styles.otherCitiesText}>شف {PLACE_TYPE_LABELS[category]} المدن الثانية</Text>
              </TouchableOpacity>
            ) : (
              <>{all.otherEvents.map((e) => <EventRow key={e.id} event={e} />)}</>
            )
          }
          renderItem={({ item }) => <PlaceRow place={item} where={whereIs(item)} friends={friends[item.id]} />}
        />
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  headerTextWrap: { flex: 1, alignItems: 'flex-end' },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  headerCount: { color: colors.textMuted, fontSize: fontSize.base, marginTop: 2 },
  filterBar: {
    flexDirection: 'row-reverse',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  filterChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  filterChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  filterChipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '700' },
  filterChipTextActive: { color: colors.primaryInk },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  waiting: { marginTop: spacing.xxl },
  otherCities: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  otherCitiesText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
