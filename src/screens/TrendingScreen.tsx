import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Pressable } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useUserLocation } from '../hooks/useUserLocation';
import { useSheetSides } from '../lib/columns';
import { inName } from '../lib/toName';
import { nearestCity } from '../lib/geo';
import { currentTripCity } from '../lib/tripDestination';
import { useAppState } from '../context/AppState';
import { Alert } from '../lib/alert';
import { searchNearbyPlaces, cacheGooglePlace, type GooglePlaceResult } from '../lib/googlePlaces';
import { PLACE_TYPE_LABELS } from '../data/places';
import RtlScrollRow from '../components/RtlScrollRow';
import EmptyState from '../components/EmptyState';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type CategoryFilter = 'all' | 'restaurant' | 'cafe' | 'tourist_attraction';

const CATEGORY_TABS: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'restaurant', label: 'مطاعم' },
  { value: 'cafe', label: 'كافيهات' },
  { value: 'tourist_attraction', label: 'تجارب' },
];

export default function TrendingScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const { destinations } = useContent();
  const { requireAccount } = useRequireAccount();
  const { trips } = useAppState();
  const { coords, locating, requestLocation } = useUserLocation();
  const [manualCityId, setManualCityId] = useState<string | null>(null);
  const [useNearest, setUseNearest] = useState(false);
  const [cityPickerVisible, setCityPickerVisible] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [results, setResults] = useState<GooglePlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const citiesWithCoords = useMemo(
    () => destinations.filter((d) => d.latitude != null && d.longitude != null),
    [destinations]
  );

  const tripCity = useMemo(() => currentTripCity(trips, citiesWithCoords), [trips, citiesWithCoords]);
  const nearest = useMemo(() => (coords ? nearestCity(coords, citiesWithCoords) : null), [coords, citiesWithCoords]);
  const currentCityId =
    manualCityId ?? (useNearest ? nearest?.id : undefined) ?? tripCity?.id ?? nearest?.id ?? citiesWithCoords[0]?.id ?? null;
  const currentCity = currentCityId ? destinations.find((d) => d.id === currentCityId) ?? null : null;

  useEffect(() => {
    if (!currentCity || currentCity.latitude == null || currentCity.longitude == null) {
      setResults([]);
      return;
    }
    const center = { latitude: currentCity.latitude, longitude: currentCity.longitude };
    const types: Exclude<CategoryFilter, 'all'>[] =
      category === 'all' ? ['restaurant', 'cafe', 'tourist_attraction'] : [category];
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const load = async () => {
      const lists = await Promise.all(types.map((t) => searchNearbyPlaces(t, center)));
      if (cancelled) return;
      const merged = new Map<string, GooglePlaceResult>();
      for (const list of lists) {
        for (const r of list) if (!merged.has(r.id)) merged.set(r.id, r);
      }
      const sorted = Array.from(merged.values())
        .filter((r) => (r.ratingCount ?? 0) > 0)
        .sort((a, b) => (b.ratingCount ?? 0) - (a.ratingCount ?? 0))
        .slice(0, 20);
      setResults(sorted);
    };
    load()
      .catch(() => {
        if (cancelled) return;
        setResults([]);
        setFailed(true);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [currentCity?.id, category, attempt]);

  const handleOpen = (result: GooglePlaceResult) => {
    if (!currentCity) return;
    requireAccount('trip', async () => {
      setOpeningId(result.id);
      const placeId = await cacheGooglePlace(result, currentCity.id);
      setOpeningId(null);
      if (placeId) navigation.navigate('PlaceDetail', { placeId });
      else Alert.alert('ما قدرنا نفتح المكان', 'تأكد من الاتصال وحاول مرة ثانية.');
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <View style={styles.headerTitleRow}>
          <Text style={styles.headerTitle}>الأكثر طلبًا</Text>
          <Ionicons name="flame" size={iconSize.sm} color={colors.red} />
        </View>
        <HeaderSpacer />
      </View>

      <Text style={styles.subtitle}>مرتبة بعدد تقييمات Google</Text>

      <TouchableOpacity style={styles.cityRow} activeOpacity={0.8} onPress={() => setCityPickerVisible(true)}>
        <Ionicons name="chevron-down" size={iconSize.xs} color={colors.textFaint} />
        <Text style={styles.cityText}>{currentCity ? currentCity.name : 'اختر مدينة'}</Text>
        <Ionicons name="location-outline" size={iconSize.xs} color={colors.primaryInk} />
      </TouchableOpacity>

      <RtlScrollRow contentContainerStyle={styles.chipsRow}>
        {CATEGORY_TABS.map((tab) => (
          <TouchableOpacity
            key={tab.value}
            style={[styles.chip, category === tab.value && styles.chipActive]}
            activeOpacity={0.8}
            onPress={() => setCategory(tab.value)}
          >
            <Text style={[styles.chipText, category === tab.value && styles.chipTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </RtlScrollRow>

      {loading ? (
        <ActivityIndicator color={colors.primaryInk} style={{ marginTop: spacing.xl }} />
      ) : failed ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّلها"
          subtitle="تأكد من الاتصال وحاول مرة ثانية."
          actionLabel="حاول مرة ثانية"
          onAction={() => setAttempt((n) => n + 1)}
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon="flame-outline"
          title={`ما لقينا أماكن ${currentCity ? inName(currentCity.name) : 'هنا'}`}
          subtitle="جرّب مدينة أو نوع ثاني."
          actionLabel="غيّر المدينة"
          onAction={() => setCityPickerVisible(true)}
        />
      ) : (
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {results.map((r, index) => (
            <TouchableOpacity
              key={r.id}
              style={styles.row}
              activeOpacity={0.8}
              disabled={openingId === r.id}
              onPress={() => handleOpen(r)}
            >
              <View style={[styles.rankBadge, index < 3 && styles.rankBadgeTop]}>
                {openingId === r.id ? (
                  <ActivityIndicator size="small" color={index < 3 ? '#fff' : colors.textMuted} />
                ) : (
                  <Text style={[styles.rankText, index < 3 && styles.rankTextTop]}>#{index + 1}</Text>
                )}
              </View>
              <View style={styles.rowInfo}>
                <Text style={styles.rowName} numberOfLines={1}>{r.name}</Text>
                <View style={styles.rowMetaRow}>
                  <Text style={styles.rowMeta}>{currentCity?.name}</Text>
                  <Text style={styles.rowDot}>·</Text>
                  <Text style={styles.rowMeta}>{PLACE_TYPE_LABELS[r.type]}</Text>
                </View>
              </View>
              {r.rating != null ? (
                <View style={styles.ratingBadge}>
                  <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
                  <Text style={styles.ratingText}>{r.rating.toFixed(1)}</Text>
                  <Text style={styles.ratingCountText}>({(r.ratingCount ?? 0).toLocaleString('en-US')}) من Google</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          ))}
      </ScrollView>
      )}

      <Modal visible={cityPickerVisible} transparent animationType="fade" onRequestClose={() => setCityPickerVisible(false)}>
        <Pressable style={[styles.cityBackdrop, sides]} onPress={() => setCityPickerVisible(false)}>
          <View style={styles.citySheet}>
            <TouchableOpacity
              style={styles.cityOption}
              activeOpacity={0.8}
              accessibilityRole="button"
              disabled={locating}
              onPress={async () => {
                if (await requestLocation()) {
                  setManualCityId(null);
                  setUseNearest(true);
                }
                setCityPickerVisible(false);
              }}
            >
              <Text style={styles.cityOptionText}>موقعي الحالي</Text>
              {locating ? (
                <ActivityIndicator size="small" color={colors.primaryInk} />
              ) : (
                <Ionicons name="navigate-outline" size={iconSize.sm} color={colors.primaryInk} />
              )}
            </TouchableOpacity>
            <ScrollView style={{ maxHeight: 320 }}>
              {citiesWithCoords.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  style={styles.cityOption}
                  activeOpacity={0.8}
                  onPress={() => {
                    setManualCityId(d.id);
                    setCityPickerVisible(false);
                  }}
                >
                  <Text style={styles.cityOptionText}>{d.name}</Text>
                  <Ionicons
                    name={currentCityId === d.id ? 'radio-button-on' : 'radio-button-off'}
                    size={iconSize.sm}
                    color={currentCityId === d.id ? colors.primaryInk : colors.textFaint}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6 },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'center', paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  cityRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.md,
  },
  cityText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  chipsRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.md },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rankBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeTop: { backgroundColor: colors.red },
  rankText: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '700' },
  rankTextTop: { color: '#fff' },
  rowInfo: { flex: 1 },
  rowName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowMetaRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, marginTop: 2 },
  rowMeta: { color: colors.textMuted, fontSize: fontSize.small },
  rowDot: { color: colors.textFaint, fontSize: fontSize.small },
  ratingBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3 },
  ratingText: { color: colors.text, fontSize: fontSize.base, fontWeight: '700' },
  ratingCountText: { color: colors.textFaint, fontSize: fontSize.small },
  cityBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  citySheet: {
    width: '100%',
    maxWidth: maxWidth.sheet,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    maxHeight: '70%',
  },
  cityOption: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cityOptionText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '600' },
});
