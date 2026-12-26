import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import FormFooter from '../components/FormFooter';
import SegmentedTabs from '../components/SegmentedTabs';
import { useAppState } from '../context/AppState';
import { useTheme } from '../context/ThemeContext';
import { COUNTRY_OPTIONS, flagForRegion } from '../data/countryFlags';
import { useMyTravelStats } from '../hooks/useTravelStats';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { matchesSearch } from '../lib/search';
import { COUNTRIES, countOf } from '../lib/arabicCount';
import { searchCities, type CitySuggestion } from '../lib/googlePlaces';
import { alreadyVisited } from '../lib/travelStats';
import type { RootStackParamList } from '../navigation/types';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';

type Mode = 'country' | 'city';
type Search = 'idle' | 'loading' | 'failed' | CitySuggestion[];

/** «وين سافرت؟»: tick every country in one go, and add one city with them or alone. */
export default function AddVisitedPlaceScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addVisitedPlaces, manualVisitedPlaces } = useAppState();
  const stats = useMyTravelStats();

  const [mode, setMode] = useState<Mode>('country');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState<Search>('idle');
  const [attempt, setAttempt] = useState(0);
  const [city, setCity] = useState<CitySuggestion | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const text = query.trim();
    if (mode !== 'city' || city || !text) {
      setSearch('idle');
      return;
    }
    let cancelled = false;
    setSearch('loading');
    const timer = setTimeout(() => {
      searchCities(text).then(
        (results) => !cancelled && setSearch(results),
        () => !cancelled && setSearch('failed')
      );
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, mode, city, attempt]);

  const countries = useMemo(() => COUNTRY_OPTIONS.filter((c) => matchesSearch(query, c.name)), [query]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setQuery('');
    setError(null);
  };

  const toggle = (name: string) =>
    setPicked((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));

  const have = !!city && alreadyVisited(stats, manualVisitedPlaces, 'city', city.name, city.region);

  const cityToAdd = city && !have ? city : null;
  const adding = [picked.length > 0 ? countOf(picked.length, COUNTRIES) : null, cityToAdd ? (picked.length > 0 ? 'مدينة' : 'المدينة') : null]
    .filter(Boolean)
    .join(' و');
  const markSaved = useUnsavedChanges(!!adding, 'اللي اخترته ما انحفظ، ولو طلعت بيروح.');

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    const ok = await addVisitedPlaces(
      picked,
      cityToAdd && { name: cityToAdd.region ? `${cityToAdd.name}، ${cityToAdd.region}` : cityToAdd.name, country: cityToAdd.region || null }
    );
    setSaving(false);
    if (ok) {
      markSaved();
      navigation.goBack();
    } else setError('ما انحفظت. تأكد من الاتصال وحاول مرة ثانية.');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.headerTitle}>وين سافرت؟</Text>
          <HeaderSpacer />
        </View>

        <View style={styles.top}>
          <SegmentedTabs
            tabs={[
              { key: 'country', label: 'دول' },
              { key: 'city', label: 'مدينة' },
            ]}
            value={mode}
            onChange={switchMode}
          />
          <View style={styles.searchBox}>
            <Ionicons name="search" size={iconSize.sm} color={colors.textFaint} />
            <TextInput
              style={styles.searchInput}
              placeholder={mode === 'country' ? 'ابحث عن دولة...' : 'مثال: باريس'}
              placeholderTextColor={colors.textFaint}
              value={mode === 'city' && city ? city.name : query}
              onChangeText={(text) => {
                if (mode === 'city') setCity(null);
                setQuery(text);
              }}
              textAlign="right"
              clearButtonMode="while-editing"
              accessibilityLabel={mode === 'country' ? 'ابحث عن دولة' : 'ابحث عن مدينة'}
            />
          </View>
        </View>

        {mode === 'country' ? (
          <FlatList
            style={styles.flex}
            contentContainerStyle={styles.list}
            data={countries}
            extraData={picked}
            keyExtractor={(item) => item.name}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.note}>ما فيه دولة بهذا الاسم</Text>}
            renderItem={({ item }) => {
              const added = stats.countries.has(item.name);
              const on = added || picked.includes(item.name);
              return (
                <TouchableOpacity
                  style={styles.row}
                  activeOpacity={0.7}
                  disabled={added}
                  onPress={() => toggle(item.name)}
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.name}
                  accessibilityState={{ checked: on, disabled: added }}
                >
                  <Text style={styles.flag}>{item.flag}</Text>
                  <Text style={styles.name}>{item.name}</Text>
                  {added ? <Text style={styles.region}>في جوازك</Text> : null}
                  <Ionicons
                    name={on ? 'checkmark-circle' : 'ellipse-outline'}
                    size={iconSize.lg}
                    color={added ? colors.successDark : on ? colors.primaryInk : colors.textFaint}
                  />
                </TouchableOpacity>
              );
            }}
          />
        ) : city ? (
          <View style={[styles.flex, styles.list]}>
            <View style={styles.chosen}>
              <Text style={styles.flag}>{flagForRegion(city.region) ?? '📍'}</Text>
              <Text style={styles.chosenText}>{city.region ? `${city.name}، ${city.region}` : city.name}</Text>
            </View>
          </View>
        ) : search === 'loading' ? (
          <View style={styles.flex}>
            <ActivityIndicator color={colors.primaryInk} style={styles.spinner} />
          </View>
        ) : search === 'failed' ? (
          <View style={styles.flex}>
            <Text style={styles.note}>ما قدرنا نبحث. تأكد من الاتصال.</Text>
            <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)}>
              <Text style={styles.retryText}>حاول مرة ثانية</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            style={styles.flex}
            contentContainerStyle={styles.list}
            data={search === 'idle' ? [] : search}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.note}>{search === 'idle' ? 'اكتب اسم المدينة اللي زرتها' : 'ما لقينا مدينة بهذا الاسم'}</Text>
            }
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.row} activeOpacity={0.7} accessibilityRole="button" onPress={() => setCity(item)}>
                <Text style={styles.flag}>{flagForRegion(item.region) ?? '📍'}</Text>
                <View style={styles.flex}>
                  <Text style={styles.cityName}>{item.name}</Text>
                  {item.region ? <Text style={styles.region}>{item.region}</Text> : null}
                </View>
              </TouchableOpacity>
            )}
          />
        )}

        <FormFooter
          label={`أضف ${adding || (mode === 'city' ? 'المدينة' : 'الدول')}`}
          loading={saving}
          disabled={!adding}
          error={error}
          hint={mode === 'city' && have ? 'هذي المدينة موجودة في جوازك' : null}
          onPress={save}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
    top: { padding: spacing.lg, paddingBottom: spacing.sm, gap: spacing.md },
    searchBox: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 48,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.button,
      paddingHorizontal: spacing.lg,
    },
    searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', paddingVertical: spacing.sm },
    list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
    row: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 52,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    flag: { fontSize: fontSize.title },
    name: { flex: 1, color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '600', textAlign: 'right' },
    cityName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '600', textAlign: 'right' },
    region: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
    note: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.xl },
    retry: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg },
    retryText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
    spinner: { marginTop: spacing.xl },
    chosen: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.primarySoft,
      borderRadius: radius.md,
      padding: spacing.lg,
    },
    chosenText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  });
