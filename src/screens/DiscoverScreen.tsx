import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  FlatList,
  TextInput,
  TouchableOpacity,
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PlacesMapView from '../components/PlacesMapView';
import RtlScrollRow from '../components/RtlScrollRow';
import { fontSize, iconSize, radius, spacing, fixedColors, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useColumnWidth } from '../lib/columns';
import { useAppState } from '../context/AppState';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useUserLocation } from '../hooks/useUserLocation';
import { haversineDistanceKm } from '../lib/geo';
import { PLACE_TYPE_LABELS, PLACE_TYPE_ICONS, type Place, type PlaceType } from '../data/places';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { toIsoDate } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage, { isPhotoMissing } from '../components/PlaceImage';

const CITY_STORAGE_KEY = 'yalla-nsafer:discover-city';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ViewMode = 'list' | 'map';

const TYPE_FILTER_ORDER: PlaceType[] = ['food', 'cafe', 'events', 'experiences', 'hotels', 'landmarks', 'nature', 'shopping'];
const TYPE_FILTERS: Array<{ value: PlaceType; icon: keyof typeof Ionicons.glyphMap; color: string }> = TYPE_FILTER_ORDER.map(
  (value) => ({ value, icon: PLACE_TYPE_ICONS[value], color: fixedColors.category[value] })
);

export default function DiscoverScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const placeWidth = useColumnWidth(2, spacing.md, spacing.lg);
  const destinationWidth = useColumnWidth(3, spacing.sm, spacing.lg);
  const { places, destinations, refresh } = useContent();
  const { recommendedPlaceIds, toggleRecommended, currentUser, sendGuideMessage } = useAppState();
  const firstName = currentUser.name.trim().split(/\s+/)[0];
  const { requireAccount } = useRequireAccount();
  const onTabBarScroll = useTabBarScroll();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // The picks put places with a working photo first.
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<string[]>([]);
  const onRefresh = async () => {
    setBrokenPhotoIds([]);
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };
  const [activeType, setActiveType] = useState<PlaceType | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [manualCityId, setManualCityId] = useState<string | null>(null);
  const [cityPickerVisible, setCityPickerVisible] = useState(false);
  const { coords, requestLocation } = useUserLocation();
  const [curatedLists, setCuratedLists] = useState<{ id: string; title: string; icon: string }[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(CITY_STORAGE_KEY).then((saved) => {
      if (saved) setManualCityId(saved);
    });
  }, []);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('curated_lists')
        .select('id,title,icon,method,season_start,season_end')
        .eq('is_published', true)
        .order('sort_order', { ascending: true });
      const today = toIsoDate(new Date());
      const visible = (data ?? []).filter(
        (l) => l.method === 'manual' || ((!l.season_start || l.season_start <= today) && (!l.season_end || l.season_end >= today))
      );
      setCuratedLists(visible.map((l) => ({ id: l.id, title: l.title, icon: l.icon })));
    })();
  }, []);

  // Honest "current city": a manual pick always wins; otherwise the nearest
  // destination to the real device GPS fix — never a guessed default.
  const nearestDestinationId = useMemo(() => {
    if (!coords) return null;
    const withCoords = destinations.filter((d) => d.latitude != null && d.longitude != null);
    if (withCoords.length === 0) return null;
    let best = withCoords[0];
    let bestDist = haversineDistanceKm(coords, { latitude: best.latitude!, longitude: best.longitude! });
    for (const d of withCoords.slice(1)) {
      const dist = haversineDistanceKm(coords, { latitude: d.latitude!, longitude: d.longitude! });
      if (dist < bestDist) {
        best = d;
        bestDist = dist;
      }
    }
    return best.id;
  }, [coords, destinations]);

  const currentCityId = manualCityId ?? nearestDestinationId;
  const currentCity = currentCityId ? destinations.find((d) => d.id === currentCityId) ?? null : null;

  const selectCity = (id: string) => {
    setManualCityId(id);
    setCityPickerVisible(false);
    AsyncStorage.setItem(CITY_STORAGE_KEY, id).catch(() => {});
  };

  const useMyLocation = () => {
    setManualCityId(null);
    AsyncStorage.removeItem(CITY_STORAGE_KEY).catch(() => {});
    setCityPickerVisible(false);
    requestLocation();
  };

  const cityPlaces = useMemo(
    () => (currentCityId ? places.filter((p) => p.destinationId === currentCityId) : places),
    [places, currentCityId]
  );

  const filteredPlaces = useMemo(() => {
    return cityPlaces.filter((place) => {
      const matchesType = !activeType || place.type === activeType;
      const matchesQuery = place.name.toLowerCase().includes(query.trim().toLowerCase());
      return matchesType && matchesQuery;
    });
  }, [query, activeType, cityPlaces]);

  const pickedForYou = useMemo(() => {
    const hasPhoto = (place: Place) => !brokenPhotoIds.includes(place.id) && !isPhotoMissing(place.image);
    const byRating = [...cityPlaces].sort((a, b) => b.rating - a.rating);
    const scored = [...byRating.filter(hasPhoto), ...byRating.filter((place) => !hasPhoto(place))].slice(0, 6);
    return scored.map((place) => ({
      place,
      why: recommendedPlaceIds.includes(place.id) ? 'من مفضلاتك' : 'الأعلى تقييمًا',
    }));
  }, [cityPlaces, recommendedPlaceIds, brokenPhotoIds]);

  const experiences = useMemo(() => cityPlaces.filter((p) => p.type === 'experiences').slice(0, 4), [cityPlaces]);

  const destinationName = (id: string) => destinations.find((d) => d.id === id)?.name;

  const askGuide = () => {
    const question = query.trim();
    if (question) {
      sendGuideMessage(question);
      setQuery('');
    }
    navigation.navigate('GuideChat');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        stickyHeaderIndices={[0]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
      >
        <View style={styles.top}>
          <View style={styles.topRow}>
            <TouchableOpacity activeOpacity={0.8} onPress={() => setCityPickerVisible(true)}>
              {currentCity ? (
                <>
                  <Text style={styles.cityKicker}>أنت في</Text>
                  <View style={styles.cityRow}>
                    <Ionicons name="chevron-down" size={iconSize.xs} color={colors.text} />
                    <Text style={styles.topTitle}>{currentCity.name}</Text>
                  </View>
                </>
              ) : (
                <Text style={styles.topTitle}>اكتشف</Text>
              )}
            </TouchableOpacity>
            <View style={styles.topIcons}>
              <TouchableOpacity
                style={styles.iconBtn}
                activeOpacity={0.8}
                onPress={() => setViewMode((m) => (m === 'list' ? 'map' : 'list'))}
                accessibilityLabel={viewMode === 'list' ? 'عرض الخريطة' : 'عرض القائمة'}
                hitSlop={8}
              >
                <Ionicons name={viewMode === 'list' ? 'map-outline' : 'list-outline'} size={iconSize.md} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('Events')}
                accessibilityLabel="الفعاليات"
                hitSlop={8}
              >
                <Ionicons name="calendar-outline" size={iconSize.md} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.iconBtn}
                activeOpacity={0.8}
                onPress={() => requireAccount('recommend', () => navigation.navigate('SavedPlaces'))}
                accessibilityLabel="الأماكن المحفوظة"
                hitSlop={8}
              >
                <Ionicons name="heart-outline" size={iconSize.md} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={iconSize.sm} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="مطعم، فعالية، مدينة…"
              placeholderTextColor={colors.textFaint}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => {
                if (query.trim()) navigation.navigate('Results', { title: `بحث: ${query.trim()}`, query: query.trim() });
              }}
              returnKeyType="search"
              textAlign="right"
              clearButtonMode="while-editing"
            />
            <TouchableOpacity
              style={styles.askGuide}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={query.trim() ? `اسأل سند: ${query.trim()}` : 'اسأل سند'}
              onPress={askGuide}
            >
              <Ionicons name="sparkles" size={iconSize.sm} color={colors.primaryInk} />
              <Text style={styles.askGuideText}>اسأل سند</Text>
            </TouchableOpacity>
          </View>
        </View>

        {viewMode === 'map' ? (
          <PlacesMapView
            places={filteredPlaces}
            onMarkerPress={(place) => navigation.navigate('PlaceDetail', { placeId: place.id })}
          />
        ) : (
          <>
            <View style={styles.cats}>
              {TYPE_FILTERS.map((item) => {
                const active = activeType === item.value;
                return (
                  <TouchableOpacity
                    key={item.value}
                    style={styles.cat}
                    activeOpacity={0.8}
                    onPress={() =>
                      navigation.navigate('Results', {
                        title: PLACE_TYPE_LABELS[item.value],
                        category: item.value,
                      })
                    }
                  >
                    <View
                      style={[
                        styles.catIcon,
                        { borderColor: active ? item.color : colors.border },
                        active && { backgroundColor: item.color + '1a' },
                      ]}
                    >
                      <Ionicons name={item.icon} size={iconSize.lg} color={item.color} />
                    </View>
                    <Text style={styles.catLabel}>{PLACE_TYPE_LABELS[item.value]}</Text>
                  </TouchableOpacity>
                );
              })}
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
                      <Text style={styles.curatedEmoji}>{l.icon}</Text>
                      <Text style={styles.curatedTitle} numberOfLines={2} maxFontSizeMultiplier={1.5}>{l.title}</Text>
                    </TouchableOpacity>
                  ))}
                </RtlScrollRow>
              </View>
            ) : null}

            {pickedForYou.length > 0 ? (
              <View style={styles.sec}>
                <View style={styles.secTitle}>
                  <Text style={styles.secTitleText}>مختارة لك يا {firstName}</Text>
                </View>
                <View style={styles.pgrid}>
                  {pickedForYou.map(({ place, why }) => {
                    const isRecommended = recommendedPlaceIds.includes(place.id);
                    return (
                      <TouchableOpacity
                        key={place.id}
                        style={[styles.pcard, { width: placeWidth }]}
                        activeOpacity={0.9}
                        onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
                      >
                        <View style={styles.pcardImageWrap}>
                          <PlaceImage
                            source={place.image}
                            placeType={place.type}
                            onFail={() => setBrokenPhotoIds((ids) => (ids.includes(place.id) ? ids : [...ids, place.id]))}
                            style={styles.pcardImage}
                          />
                          <TouchableOpacity
                            style={styles.pcardHeart}
                            hitSlop={8}
                            activeOpacity={0.7}
                            onPress={() => requireAccount('recommend', () => toggleRecommended(place.id))}
                            accessibilityLabel={isRecommended ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                          >
                            <Ionicons
                              name={isRecommended ? 'heart' : 'heart-outline'}
                              size={iconSize.sm}
                              color={isRecommended ? colors.heart : '#fff'}
                            />
                          </TouchableOpacity>
                          <View style={styles.pcardWhy}>
                            <Text style={styles.pcardWhyText}>{why}</Text>
                          </View>
                        </View>
                        <Text style={styles.pcardName} numberOfLines={1}>{place.name}</Text>
                        <View style={styles.pcardMeta}>
                          <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
                          <Text style={styles.pcardMetaText}>{place.rating.toFixed(1)}</Text>
                          <Text style={styles.pcardMetaText}>· {PLACE_TYPE_LABELS[place.type]}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {experiences.length > 0 ? (
              <View style={styles.sec}>
                <View style={styles.secTitle}>
                  <Text style={styles.secTitleText}>تجارب تستاهل</Text>
                </View>
                <View style={styles.rows}>
                  {experiences.map((place) => (
                    <TouchableOpacity
                      key={place.id}
                      style={styles.row}
                      activeOpacity={0.8}
                      onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
                    >
                      <PlaceImage source={place.image} placeType={place.type} style={styles.rowImage} />
                      <View style={styles.rowBody}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{place.name}</Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          {PLACE_TYPE_LABELS[place.type]} · {destinationName(place.destinationId) ?? ''}
                        </Text>
                      </View>
                      <View style={styles.rowRating}>
                        <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
                        <Text style={styles.rowRatingText}>{place.rating.toFixed(1)}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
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

            <View style={styles.sec}>
              <View style={styles.secTitle}>
                <Text style={styles.secTitleText}>كل الأماكن</Text>
              </View>
              {filteredPlaces.length === 0 ? (
                <Text style={styles.emptyText}>
                  {query.trim()
                    ? `ما لقينا «${query.trim()}». جرّب اسم أقصر أو مدينة ثانية.`
                    : currentCity
                      ? `ما فيه أماكن في ${currentCity.name} حاليًا، نضيفها قريب`
                      : 'ما فيه أماكن حاليًا، نضيفها قريب'}
                </Text>
              ) : (
                <FlatList
                  keyboardShouldPersistTaps="handled"
                  data={filteredPlaces}
                  keyExtractor={(item) => item.id}
                  scrollEnabled={false}
                  contentContainerStyle={styles.rows}
                  renderItem={({ item: place }) => (
                    <TouchableOpacity
                      style={styles.row}
                      activeOpacity={0.8}
                      onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
                    >
                      <PlaceImage source={place.image} placeType={place.type} style={styles.rowImage} />
                      <View style={styles.rowBody}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{place.name}</Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          {PLACE_TYPE_LABELS[place.type]} · {destinationName(place.destinationId) ?? ''}
                        </Text>
                      </View>
                      <View style={styles.rowRating}>
                        <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
                        <Text style={styles.rowRatingText}>{place.rating.toFixed(1)}</Text>
                      </View>
                    </TouchableOpacity>
                  )}
                />
              )}
            </View>
          </>
        )}
      </ScrollView>

      <Modal visible={cityPickerVisible} transparent animationType="fade" onRequestClose={() => setCityPickerVisible(false)}>
        <Pressable style={styles.cityBackdrop} onPress={() => setCityPickerVisible(false)}>
          <Pressable style={styles.citySheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.citySheetTitle}>اختر مدينتك</Text>
            <TouchableOpacity style={styles.cityOption} activeOpacity={0.8} onPress={useMyLocation}>
              <Ionicons name="locate-outline" size={iconSize.sm} color={colors.primaryInk} />
              <Text style={styles.cityOptionTextPrimary}>استخدم موقعي الحالي</Text>
            </TouchableOpacity>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.cityList}>
              {destinations.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  style={styles.cityOption}
                  activeOpacity={0.8}
                  onPress={() => selectCity(d.id)}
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
  // The sticky header wrapper takes over `top`'s style, so a `gap` there never
  // reaches these rows on iOS.
  topRow: { marginBottom: spacing.md, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  topTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  topIcons: { flexDirection: 'row-reverse', gap: spacing.sm },
  cityKicker: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  cityRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  cityBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  citySheet: {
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
  catIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '500' },
  sec: { marginTop: spacing.xl, paddingHorizontal: spacing.lg },
  secTitle: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm },
  secTitleText: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  curatedRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  curatedCard: {
    width: 92,
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  curatedEmoji: { fontSize: fontSize.hero },
  curatedTitle: { color: colors.text, fontSize: fontSize.base, fontWeight: '700', textAlign: 'center' },
  pgrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.md },
  pcard: { gap: spacing.xs },
  pcardImageWrap: { width: '100%', height: 130, borderRadius: radius.lg, overflow: 'hidden' },
  pcardImage: { width: '100%', height: '100%' },
  pcardHeart: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pcardWhy: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  pcardWhyText: { color: '#141a2b', fontSize: fontSize.small, fontWeight: '600' },
  pcardName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  pcardMeta: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  pcardMetaText: { color: colors.textMuted, fontSize: fontSize.base },
  rows: { gap: spacing.md },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  rowImage: { width: 64, height: 64, borderRadius: radius.md },
  rowBody: { flex: 1, gap: 3 },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  rowRating: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3 },
  rowRatingText: { color: colors.accentDark, fontSize: fontSize.base, fontWeight: '700' },
  dgrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  dtile: { aspectRatio: 0.75, borderRadius: radius.md, overflow: 'hidden', justifyContent: 'flex-end' },
  dtileImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  dtileOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  dtileName: { color: '#fff', fontSize: fontSize.body, fontWeight: '700', textAlign: 'center', paddingVertical: spacing.sm },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
});
