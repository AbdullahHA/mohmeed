import React, { useEffect, useMemo, useState } from 'react';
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
import { PLACE_TYPE_LABELS, type Place, type PlaceType } from '../data/places';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { toIsoDate } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';
import IconTile from '../components/IconTile';
import PlaceImage, { isPhotoMissing } from '../components/PlaceImage';

const CITY_LIMIT = 6;
const CITY_STORAGE_KEY = 'yalla-nsafer:discover-city';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ViewMode = 'list' | 'map';

// The city's own sights come first, then what to do and where to stay.
const CITY_TYPES: PlaceType[] = ['landmarks', 'nature', 'experiences', 'shopping', 'events', 'food', 'cafe', 'hotels'];
const TYPE_ORDER: PlaceType[] = ['food', 'cafe', 'events', 'experiences', 'hotels', 'landmarks', 'nature', 'shopping'];

export default function DiscoverScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const placeWidth = useColumnWidth(2, spacing.md, spacing.lg);
  const destinationWidth = useColumnWidth(3, spacing.sm, spacing.lg);
  const { places, destinations, refresh } = useContent();
  const { recommendedPlaceIds, toggleRecommended, sendGuideMessage } = useAppState();
  const { requireAccount } = useRequireAccount();
  const onTabBarScroll = useTabBarScroll();
  const [query, setQuery] = useState('');
  const [pickedType, setPickedType] = useState<PlaceType | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Places with a working photo come first.
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<string[]>([]);
  const onRefresh = async () => {
    setBrokenPhotoIds([]);
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };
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

  const cityTypes = useMemo(() => CITY_TYPES.filter((type) => cityPlaces.some((p) => p.type === type)), [cityPlaces]);
  const shownType = pickedType && cityTypes.includes(pickedType) ? pickedType : (cityTypes[0] ?? null);
  const shownPlaces = useMemo(() => {
    const hasPhoto = (place: Place) => !brokenPhotoIds.includes(place.id) && !isPhotoMissing(place.image);
    const byRating = cityPlaces.filter((p) => p.type === shownType).sort((a, b) => b.rating - a.rating);
    return [...byRating.filter(hasPhoto), ...byRating.filter((place) => !hasPhoto(place))];
  }, [cityPlaces, shownType, brokenPhotoIds]);
  const isElsewhere = !!currentCityId && places.some((p) => p.type === (shownType ?? 'landmarks') && p.destinationId !== currentCityId);

  const search = query.trim().toLowerCase();
  const foundCities = search
    ? destinations.filter((d) => d.name.toLowerCase().includes(search) || d.country.toLowerCase().includes(search))
    : [];
  const foundPlaces = search ? places.filter((p) => p.name.toLowerCase().includes(search)) : [];

  const destinationName = (id: string) => destinations.find((d) => d.id === id)?.name;

  const inCity = (type: PlaceType) => [PLACE_TYPE_LABELS[type], currentCity?.name].filter(Boolean).join(' ');

  /** This city's places of a kind, or every city's when it has none. */
  const openType = (type: PlaceType) => {
    const here = currentCityId && cityTypes.includes(type) ? currentCityId : undefined;
    navigation.navigate('Results', { title: here ? inCity(type) : PLACE_TYPE_LABELS[type], category: type, destinationId: here });
  };

  const renderPlaceCard = (place: Place) => {
    const isRecommended = recommendedPlaceIds.includes(place.id);
    const where = currentCityId ? undefined : destinationName(place.destinationId);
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
            <Ionicons name={isRecommended ? 'heart' : 'heart-outline'} size={iconSize.sm} color={isRecommended ? colors.heart : '#fff'} />
          </TouchableOpacity>
        </View>
        <Text style={styles.pcardName} numberOfLines={2}>{place.name}</Text>
        {place.rating > 0 || where ? (
          <View style={styles.pcardMeta}>
            {place.rating > 0 ? <Ionicons name="star" size={iconSize.xs} color={colors.accent} /> : null}
            <Text style={styles.pcardMetaText}>
              {[place.rating > 0 ? place.rating.toFixed(1) : '', where].filter(Boolean).join('، ')}
            </Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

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
            <View style={styles.titleWrap}>
              <Text style={styles.topTitle} maxFontSizeMultiplier={1.3}>اكتشف</Text>
              <TouchableOpacity
                style={[styles.chip, styles.chipOn, styles.cityChip]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={currentCity ? `المدينة: ${currentCity.name}. اضغط لتغييرها` : 'اختر مدينتك'}
                onPress={() => setCityPickerVisible(true)}
              >
                <Ionicons name="location" size={iconSize.xs} color={colors.textOnSoft} />
                <Text style={[styles.chipText, styles.chipTextOn, styles.cityChipText]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {currentCity?.name ?? 'مدينتك'}
                </Text>
                <Ionicons name="chevron-down" size={iconSize.xs} color={colors.textOnSoft} />
              </TouchableOpacity>
            </View>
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
              placeholder="اسم مكان أو مدينة"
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

        {search ? (
          <View style={[styles.sec, styles.firstSec]}>
            {foundCities.length + foundPlaces.length === 0 ? (
              <Text style={styles.emptyText}>ما لقينا «{query.trim()}». جرّب اسم أقصر، أو اسأل سند.</Text>
            ) : (
              <View style={styles.rows}>
                {foundCities.map((d) => (
                  <TouchableOpacity
                    key={d.id}
                    style={styles.row}
                    activeOpacity={0.8}
                    onPress={() => navigation.navigate('DestinationDetail', { destinationId: d.id })}
                  >
                    <PlaceImage source={d.image} destinationId={d.id} style={styles.rowImage} />
                    <View style={styles.rowBody}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{d.name}</Text>
                      <Text style={styles.rowSubtitle} numberOfLines={1}>{d.country ? `مدينة، ${d.country}` : 'مدينة'}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
                {foundPlaces.slice(0, 40).map((place) => (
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
                        {[PLACE_TYPE_LABELS[place.type], destinationName(place.destinationId)].filter(Boolean).join('، ')}
                      </Text>
                    </View>
                    {place.rating > 0 ? (
                      <View style={styles.rowRating}>
                        <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
                        <Text style={styles.rowRatingText}>{place.rating.toFixed(1)}</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        ) : viewMode === 'map' ? (
          <PlacesMapView
            places={cityPlaces}
            onMarkerPress={(place) => navigation.navigate('PlaceDetail', { placeId: place.id })}
          />
        ) : (
          <>
            <View style={[styles.sec, styles.firstSec]}>
              {cityTypes.length > 0 ? (
                <RtlScrollRow style={styles.chips} contentContainerStyle={styles.chipsRow}>
                  {cityTypes.map((type) => (
                    <TouchableOpacity
                      key={type}
                      style={[styles.chip, type === shownType && styles.chipOn]}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityState={{ selected: type === shownType }}
                      onPress={() => setPickedType(type)}
                    >
                      <Text style={[styles.chipText, type === shownType && styles.chipTextOn]}>{PLACE_TYPE_LABELS[type]}</Text>
                    </TouchableOpacity>
                  ))}
                </RtlScrollRow>
              ) : null}
              {shownType ? (
                <>
                  <View style={styles.secTitle}>
                    <Text style={styles.secTitleText}>{inCity(shownType)}</Text>
                    {shownPlaces.length > CITY_LIMIT ? (
                      <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={() => openType(shownType)}>
                        <Text style={styles.link}>الكل ({shownPlaces.length})</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <View style={styles.pgrid}>{shownPlaces.slice(0, CITY_LIMIT).map(renderPlaceCard)}</View>
                </>
              ) : (
                <Text style={styles.emptyText}>
                  {currentCity ? `ما فيه أماكن في ${currentCity.name} حاليًا، نضيفها قريب` : 'ما فيه أماكن حاليًا، نضيفها قريب'}
                </Text>
              )}
              {isElsewhere ? (
                <TouchableOpacity
                  style={styles.elsewhere}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.navigate('Results', {
                      title: PLACE_TYPE_LABELS[shownType ?? 'landmarks'],
                      category: shownType ?? 'landmarks',
                    })
                  }
                >
                  <Text style={styles.link}>شف {PLACE_TYPE_LABELS[shownType ?? 'landmarks']} المدن الثانية</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={[styles.sec, styles.secTitle, styles.catsTitle]}>
              <Text style={styles.secTitleText}>وش تدوّر؟</Text>
            </View>
            <View style={styles.cats}>
              {TYPE_ORDER.map((type) => (
                <Pressable
                  key={type}
                  style={styles.cat}
                  accessibilityRole="button"
                  onPress={() => openType(type)}
                >
                  {({ pressed }) => (
                    <>
                      <IconTile glyph={type} color={fixedColors.category[type]} active={pressed} />
                      <Text style={styles.catLabel}>{PLACE_TYPE_LABELS[type]}</Text>
                    </>
                  )}
                </Pressable>
              ))}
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
  topRow: { marginBottom: spacing.md, gap: spacing.sm, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  topTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  topIcons: { flexDirection: 'row-reverse', gap: spacing.sm },
  titleWrap: { flex: 1, minWidth: 0, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  chips: { marginBottom: spacing.md, marginHorizontal: -spacing.lg },
  chipsRow: { flexDirection: 'row-reverse', gap: spacing.sm, paddingHorizontal: spacing.lg },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  chipTextOn: { color: colors.textOnSoft },
  cityChip: { flexShrink: 1, minHeight: 36, paddingHorizontal: spacing.sm },
  cityChipText: { flexShrink: 1 },
  link: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  elsewhere: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  catsTitle: { marginBottom: 0 },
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
  catLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '500' },
  sec: { marginTop: spacing.xl, paddingHorizontal: spacing.lg },
  firstSec: { marginTop: spacing.xs },
  secTitle: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm },
  secTitleText: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  curatedRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  curatedCard: { width: 88, alignItems: 'center', gap: spacing.xs },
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
