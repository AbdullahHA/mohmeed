import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFullWidth } from '../components/PageColumn';
import PlacesMapView from '../components/PlacesMapView';
import RtlScrollRow from '../components/RtlScrollRow';
import { fontSize, iconSize, maxWidth, radius, spacing, fixedColors, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useColumnWidth, useSheetSides } from '../lib/columns';
import { useAppState } from '../context/AppState';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useUserLocation } from '../hooks/useUserLocation';
import { Alert, type AlertButton } from '../lib/alert';
import { distanceFromCity, nearestCity } from '../lib/geo';
import { inName } from '../lib/toName';
import { loadUpcomingEvents, type EventRow } from '../lib/events';
import { countFound, logMissedSearch, missingCity, searchContent } from '../lib/search';
import { currentTripCity } from '../lib/tripDestination';
import { PLACE_TYPE_LABELS, type PlaceType } from '../data/places';
import type { Destination } from '../data/destinations';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { toIsoDate } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';
import CityGuides from '../components/CityGuides';
import CityRow from '../components/CityRow';
import EventLine from '../components/EventRow';
import EmptyCity, { SuggestPlaceCard, useSuggestPlace } from '../components/EmptyCity';
import IconTile from '../components/IconTile';
import NothingFound from '../components/NothingFound';
import PlaceImage from '../components/PlaceImage';
import PlaceList from '../components/PlaceList';

const CITY_LIMIT = 6;
const SEARCH_LIMIT = 40;
const CITY_STORAGE_KEY = 'yalla-nsafer:discover-city';
/** Stored instead of a city: whichever is nearest. */
const NEAREST = 'nearest';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ViewMode = 'list' | 'map';
/** A picked city, and the trip's city it was picked over. */
type CityPick = { id: string; over: string };

const TYPE_ORDER: PlaceType[] = ['food', 'cafe', 'events', 'experiences', 'hotels', 'landmarks', 'nature', 'shopping'];

export default function DiscoverScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const destinationWidth = useColumnWidth(3, spacing.sm, spacing.lg);
  const guideWidth = useColumnWidth(1, 0, spacing.lg);
  const { places, destinations, refresh } = useContent();
  const { trips, sendGuideMessage } = useAppState();
  const { requireAccount } = useRequireAccount();
  const suggestPlace = useSuggestPlace();
  const onTabBarScroll = useTabBarScroll();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [pick, setPick] = useState<CityPick | null>(null);
  const [cityPickerVisible, setCityPickerVisible] = useState(false);
  const { coords, locating, requestLocation } = useUserLocation();
  const [curatedLists, setCuratedLists] = useState<{ id: string; title: string; icon: string }[]>([]);
  // Null until they arrive, so a tile never says «قريبًا» by mistake.
  const [events, setEvents] = useState<EventRow[] | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(CITY_STORAGE_KEY).then((saved) => {
      if (!saved) return;
      const [id, over = ''] = saved.split('|');
      setPick({ id, over });
    });
  }, []);

  const loadLists = useCallback(async () => {
    const [lists, upcoming] = await Promise.all([
      supabase
        .from('curated_lists')
        .select('id,title,icon,method,season_start,season_end')
        .eq('is_published', true)
        .order('sort_order', { ascending: true }),
      loadUpcomingEvents().catch(() => null),
    ]);
    if (upcoming) setEvents(upcoming);
    if (!lists.data) return;
    const today = toIsoDate(new Date());
    const visible = lists.data.filter(
      (l) => l.method === 'manual' || ((!l.season_start || l.season_start <= today) && (!l.season_end || l.season_end >= today))
    );
    setCuratedLists(visible.map((l) => ({ id: l.id, title: l.title, icon: l.icon })));
  }, []);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refresh(), loadLists()]);
    setRefreshing(false);
  };

  const tripCity = useMemo(() => currentTripCity(trips, destinations), [trips, destinations]);
  const currentCity = useMemo((): Destination | null => {
    const nearest = coords ? nearestCity(coords, destinations) : null;
    // A pick lasts until another trip comes up.
    if (pick && (!tripCity || pick.over === tripCity.id)) {
      const picked = pick.id === NEAREST ? nearest : destinations.find((d) => d.id === pick.id);
      if (picked) return picked;
    }
    return tripCity ?? nearest;
  }, [pick, tripCity, coords, destinations]);
  const currentCityId = currentCity?.id;

  const pickCity = (id: string) => {
    const next = { id, over: tripCity?.id ?? '' };
    setPick(next);
    setCityPickerVisible(false);
    AsyncStorage.setItem(CITY_STORAGE_KEY, `${next.id}|${next.over}`).catch(() => {});
  };

  const useMyLocation = async () => {
    if (await requestLocation()) pickCity(NEAREST);
    else setCityPickerVisible(false);
  };

  const cityPlaces = useMemo(
    () => (currentCityId ? places.filter((p) => p.destinationId === currentCityId) : places),
    [places, currentCityId]
  );
  const placesTitle = currentCity ? `أماكن في ${currentCity.name}` : 'أماكن';

  const question = query.trim();
  const mapOpen = viewMode === 'map' && !question && cityPlaces.length > 0;
  useFullWidth(mapOpen);
  const found = useMemo(() => searchContent(question, destinations, places, events ?? []), [question, destinations, places, events]);
  const nothingFound = !!question && countFound(found) === 0;
  const missing = nothingFound ? missingCity(question, destinations, places) : null;
  const finishSearch = () => {
    // Without the events it isn't known yet.
    if (nothingFound && events) logMissedSearch(question);
  };

  const cityName = (id: string) => destinations.find((d) => d.id === id)?.name;
  const hasAny = (type: PlaceType) =>
    type === 'events' ? events?.length !== 0 || cityPlaces.some((p) => p.type === type) : cityPlaces.some((p) => p.type === type);

  const openType = (type: PlaceType) => {
    const label = PLACE_TYPE_LABELS[type];
    if (!hasAny(type)) {
      const what = currentCity ? `${label} ${inName(currentCity.name)}` : label;
      const elsewhere = places.some((p) => p.type === type);
      const buttons: AlertButton[] = [
        {
          text: 'اسأل سند',
          onPress: () => {
            sendGuideMessage(`وش أفضل ${what}؟`);
            navigation.navigate('GuideChat');
          },
        },
        { text: 'اقترح مكان', onPress: () => suggestPlace({ city: currentCity?.name }) },
      ];
      if (elsewhere) {
        buttons.push({
          text: `شف ${label} المدن الثانية`,
          onPress: () => navigation.navigate('Results', { title: label, category: type }),
        });
      }
      Alert.alert(`${what} قريبًا`, 'نجمعها الحين. ولين تجهز، سند يقدر يساعدك.', [...buttons, { text: 'إغلاق', style: 'cancel' }]);
      return;
    }
    if (type === 'events') navigation.navigate('Events', { city: currentCity?.name });
    else navigation.navigate('Results', { title: [label, currentCity?.name].filter(Boolean).join(' '), category: type, destinationId: currentCityId });
  };

  const askGuide = () => {
    finishSearch();
    if (question) {
      sendGuideMessage(question);
      setQuery('');
    }
    navigation.navigate('GuideChat');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          <View style={styles.topRow}>
            <Text style={styles.topTitle} maxFontSizeMultiplier={1.3}>اكتشف</Text>
            <View style={styles.topActions}>
              <TouchableOpacity
                style={styles.cityChip}
                activeOpacity={0.8}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={currentCity ? `المدينة: ${currentCity.name}. اضغط لتغييرها` : 'اختر مدينتك'}
                onPress={() => setCityPickerVisible(true)}
              >
                <Ionicons name="location" size={iconSize.xs} color={colors.textOnSoft} />
                <Text style={styles.cityChipText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {currentCity?.name ?? 'مدينتك'}
                </Text>
                <Ionicons name="chevron-down" size={iconSize.xs} color={colors.textOnSoft} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                activeOpacity={0.8}
                onPress={() => requireAccount('recommend', () => navigation.navigate('SavedPlaces'))}
                accessibilityRole="button"
                accessibilityLabel="محفوظاتي"
                hitSlop={4}
              >
                <Ionicons name="heart-outline" size={iconSize.md} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={iconSize.sm} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="اسم مكان أو مدينة"
              placeholderTextColor={colors.textFaint}
              value={query}
              onChangeText={setQuery}
              onBlur={finishSearch}
              onSubmitEditing={() => {
                if (question) navigation.navigate('Results', { title: `بحث: ${question}`, query: question });
              }}
              returnKeyType="search"
              textAlign="right"
              clearButtonMode="while-editing"
            />
            <TouchableOpacity
              style={styles.askGuide}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={question ? `اسأل سند: ${question}` : 'اسأل سند'}
              onPress={askGuide}
            >
              <Ionicons name="sparkles" size={iconSize.sm} color={colors.primaryInk} />
              <Text style={styles.askGuideText}>اسأل سند</Text>
            </TouchableOpacity>
          </View>
        </View>

        {mapOpen ? (
          <View style={styles.flex}>
            <View style={[styles.secTitle, styles.mapTitle]}>
              <Text style={styles.secTitleText}>{placesTitle}</Text>
              <ViewModeLink icon="list-outline" label="القائمة" onPress={() => setViewMode('list')} />
            </View>
            <PlacesMapView places={cityPlaces} onMarkerPress={(place) => navigation.navigate('PlaceDetail', { placeId: place.id })} />
          </View>
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
            onScroll={onTabBarScroll}
            scrollEventThrottle={16}
          >
            {nothingFound ? (
              <NothingFound
                title={missing ? `${missing} مو عندنا للحين` : `ما لقينا «${question}»`}
                subtitle={missing ? 'اسأل سند عنها، أو اقترح علينا مكان فيها.' : 'جرّب اسم أقصر، أو اسأل سند، أو اقترحه علينا.'}
                question={question}
                suggest={missing ? { city: missing } : { name: question }}
                onLeave={finishSearch}
              />
            ) : question ? (
              <View style={styles.found}>
                {found.cities.map((city) => <CityRow key={city.id} city={city} />)}
                {found.events.map((event) => <EventLine key={event.id} event={event} />)}
                <PlaceList places={found.places} keepOrder limit={SEARCH_LIMIT} whereOf={(place) => cityName(place.destinationId)} />
                {found.otherEvents.slice(0, SEARCH_LIMIT).map((event) => <EventLine key={event.id} event={event} />)}
              </View>
            ) : (
              <>
                <Text style={[styles.secTitleText, styles.catsTitle]}>وش تدوّر؟</Text>
                <View style={styles.cats}>
                  {TYPE_ORDER.map((type) => {
                    const soon = !hasAny(type);
                    return (
                      <Pressable
                        key={type}
                        style={styles.cat}
                        accessibilityRole="button"
                        accessibilityLabel={soon ? `${PLACE_TYPE_LABELS[type]}، قريبًا` : PLACE_TYPE_LABELS[type]}
                        onPress={() => openType(type)}
                      >
                        {({ pressed }) => (
                          <>
                            <View>
                              <IconTile glyph={type} color={fixedColors.category[type]} active={pressed} style={soon && styles.soonTile} />
                              {soon ? (
                                <View style={styles.soon}>
                                  <Text style={styles.soonText} maxFontSizeMultiplier={1.2}>قريبًا</Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={styles.catLabel}>{PLACE_TYPE_LABELS[type]}</Text>
                          </>
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.sec}>
                  {cityPlaces.length > 0 ? (
                    <>
                      <View style={styles.secTitle}>
                        <Text style={styles.secTitleText}>{placesTitle}</Text>
                        <ViewModeLink icon="map-outline" label="على الخريطة" onPress={() => setViewMode('map')} />
                      </View>
                      <PlaceList
                        places={cityPlaces}
                        limit={CITY_LIMIT}
                        whereOf={(place) => (currentCity ? distanceFromCity(place.coordinate, currentCity) : cityName(place.destinationId))}
                      />
                      {cityPlaces.length > CITY_LIMIT ? (
                        <TouchableOpacity
                          style={styles.more}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          onPress={() => navigation.navigate('Results', { title: placesTitle, destinationId: currentCityId })}
                        >
                          <Text style={styles.link}>كل الأماكن ({cityPlaces.length})</Text>
                        </TouchableOpacity>
                      ) : null}
                      <View style={styles.suggest}>
                        <SuggestPlaceCard city={currentCity?.name} />
                      </View>
                    </>
                  ) : currentCity ? (
                    <>
                      <TouchableOpacity
                        style={styles.cityPhoto}
                        activeOpacity={0.88}
                        accessibilityRole="button"
                        accessibilityLabel={`افتح صفحة ${currentCity.name}`}
                        onPress={() => navigation.navigate('DestinationDetail', { destinationId: currentCity.id })}
                      >
                        <PlaceImage source={currentCity.image} destinationId={currentCity.id} style={styles.dtileImage} />
                        <View style={styles.dtileOverlay} />
                        <Text style={styles.cityPhotoName}>{currentCity.name}</Text>
                      </TouchableOpacity>
                      <EmptyCity city={currentCity} events={events ?? []}>
                        <CityGuides city={currentCity} singleWidth={guideWidth} />
                      </EmptyCity>
                    </>
                  ) : null}
                </View>

                {curatedLists.length > 0 ? (
                  <View style={styles.sec}>
                    <View style={styles.secTitle}>
                      <Text style={styles.secTitleText}>المختارات</Text>
                    </View>
                    <RtlScrollRow contentContainerStyle={styles.curatedRow}>
                      {curatedLists.map((l) => (
                        <TouchableOpacity
                          key={l.id}
                          style={styles.curatedCard}
                          activeOpacity={0.85}
                          onPress={() => navigation.navigate('CuratedList', { listId: l.id, title: l.title })}
                        >
                          <IconTile emoji={l.icon} />
                          <Text style={styles.curatedTitle} numberOfLines={2} maxFontSizeMultiplier={1.5}>{l.title}</Text>
                        </TouchableOpacity>
                      ))}
                    </RtlScrollRow>
                  </View>
                ) : null}

                <View style={styles.sec}>
                  <View style={styles.secTitle}>
                    <Text style={styles.secTitleText}>الوجهات</Text>
                  </View>
                  <View style={styles.dgrid}>
                    {destinations.map((destination) => (
                      <TouchableOpacity
                        key={destination.id}
                        style={[styles.dtile, { width: destinationWidth }]}
                        activeOpacity={0.85}
                        onPress={() => navigation.navigate('DestinationDetail', { destinationId: destination.id })}
                      >
                        <PlaceImage source={destination.image} destinationId={destination.id} style={styles.dtileImage} />
                        <View style={styles.dtileOverlay} />
                        <Text style={styles.dtileName}>{destination.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </>
            )}
          </ScrollView>
        )}

      <Modal visible={cityPickerVisible} transparent animationType="fade" onRequestClose={() => setCityPickerVisible(false)}>
        <Pressable style={[styles.cityBackdrop, sides]} onPress={() => setCityPickerVisible(false)}>
          <Pressable style={styles.citySheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.citySheetTitle}>اختر مدينتك</Text>
            <TouchableOpacity style={styles.cityOption} activeOpacity={0.8} accessibilityRole="button" disabled={locating} onPress={useMyLocation}>
              {locating ? (
                <ActivityIndicator size="small" color={colors.primaryInk} />
              ) : (
                <Ionicons name="locate-outline" size={iconSize.sm} color={colors.primaryInk} />
              )}
              <Text style={styles.cityOptionTextPrimary}>استخدم موقعي الحالي</Text>
            </TouchableOpacity>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.cityList}>
              {destinations.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  style={styles.cityOption}
                  activeOpacity={0.8}
                  onPress={() => pickCity(d.id)}
                >
                  <Ionicons
                    name={currentCityId === d.id ? 'radio-button-on' : 'radio-button-off'}
                    size={iconSize.sm}
                    color={currentCityId === d.id ? colors.primaryInk : colors.textFaint}
                  />
                  <Text style={styles.cityOptionText}>{d.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ViewModeLink({ icon, label, onPress }: { icon: 'map-outline' | 'list-outline'; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.viewMode} hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={onPress}>
      <Ionicons name={icon} size={iconSize.sm} color={colors.primaryInk} />
      <Text style={styles.link}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { paddingBottom: 140 },
  top: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  topRow: { marginBottom: spacing.md, gap: spacing.md, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  topTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  topActions: { flexShrink: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  cityChip: {
    flexShrink: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  cityChipText: { flexShrink: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '600' },
  link: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  viewMode: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  mapTitle: { paddingHorizontal: spacing.lg },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  suggest: { marginTop: spacing.md },
  cityPhoto: { height: 150, borderRadius: radius.card, overflow: 'hidden', justifyContent: 'flex-end', marginBottom: spacing.lg },
  cityPhotoName: { color: '#fff', fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right', padding: spacing.lg },
  cityBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  citySheet: {
    width: '100%',
    maxWidth: maxWidth.sheet,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: spacing.xl,
    maxHeight: '70%',
  },
  citySheetTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginBottom: spacing.md },
  cityList: { marginTop: spacing.xs },
  cityOption: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cityOptionText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '600' },
  cityOptionTextPrimary: { color: colors.primaryInk, fontSize: fontSize.bodyLg, fontWeight: '700' },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    height: 48,
    paddingRight: spacing.lg,
  },
  askGuide: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'stretch',
    paddingHorizontal: spacing.md,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  askGuideText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
  searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: fontSize.bodyLg },
  cats: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    // Four in a row on the smallest phone too: a gap between columns pushed the fourth down.
    rowGap: spacing.sm,
    justifyContent: 'flex-start',
  },
  cat: { width: '25%', alignItems: 'center', gap: spacing.xs },
  catLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '500' },
  soonTile: { opacity: 0.5 },
  soon: {
    position: 'absolute',
    bottom: -spacing.xs,
    alignSelf: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radius.tag,
    borderWidth: 1,
    borderColor: colors.background,
    backgroundColor: colors.accentSoft,
  },
  soonText: { color: colors.accentDark, fontSize: fontSize.tiny, fontWeight: '700' },
  catsTitle: { textAlign: 'right', paddingHorizontal: spacing.lg },
  sec: { marginTop: spacing.xl, paddingHorizontal: spacing.lg },
  found: { paddingHorizontal: spacing.lg },
  secTitle: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  secTitleText: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  curatedRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  curatedCard: { width: 88, alignItems: 'center', gap: spacing.xs },
  curatedTitle: { color: colors.text, fontSize: fontSize.base, fontWeight: '700', textAlign: 'center' },
  dgrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  dtile: { aspectRatio: 0.75, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'flex-end' },
  dtileImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  dtileOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  dtileName: { color: '#fff', fontSize: fontSize.body, fontWeight: '700', textAlign: 'center', paddingVertical: spacing.sm },
});
