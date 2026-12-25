import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import EventRow from '../components/EventRow';
import RtlScrollRow from '../components/RtlScrollRow';
import { useTheme } from '../context/ThemeContext';
import { Alert } from '../lib/alert';
import { loadUpcomingEvents, type EventRow as Event } from '../lib/events';
import { inName } from '../lib/toName';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

export default function EventsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'Events'>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [events, setEvents] = useState<Event[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [cityFilter, setCityFilter] = useState<string | null>(params?.city ?? null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setEvents(await loadUpcomingEvents());
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    const loaded = await load();
    setRefreshing(false);
    if (!loaded) Alert.alert('ما قدرنا نحدّثها', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const upcoming = useMemo(() => (events ?? []).filter((e) => Date.parse(e.ends_at) >= Date.now()), [events]);
  const cities = useMemo(() => {
    const names = new Set(upcoming.map((e) => e.city));
    // The city it was opened for keeps its chip with nothing on.
    if (params?.city) names.add(params.city);
    return [...names];
  }, [upcoming, params?.city]);
  const shown = cityFilter ? upcoming.filter((e) => e.city === cityFilter) : upcoming;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الفعاليات</Text>
        <HeaderSpacer />
      </View>

      {upcoming.length > 0 && cities.length > 1 ? (
        <RtlScrollRow style={styles.chipsRow} contentContainerStyle={styles.chipsContent}>
          {[null, ...cities].map((city) => {
            const active = cityFilter === city;
            return (
              <TouchableOpacity
                key={city ?? 'all'}
                onPress={() => setCityFilter(city)}
                style={[styles.chip, active && styles.chipActive]}
                activeOpacity={0.85}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{city ?? 'الكل'}</Text>
              </TouchableOpacity>
            );
          })}
        </RtlScrollRow>
      ) : null}

      {events === null ? (
        failed ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّلها"
            subtitle="تأكد من الاتصال وحاول مرة ثانية."
            actionLabel="حاول مرة ثانية"
            onAction={load}
          />
        ) : (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        )
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
        >
          {shown.length === 0 ? (
            <EmptyState
              icon="calendar-outline"
              title={cityFilter ? `ما فيه فعاليات قريبة ${inName(cityFilter)}` : 'ما فيه فعاليات قريبة'}
              subtitle="نضيفها هنا أول ما تنزل."
              actionLabel={upcoming.length > 0 ? 'شف فعاليات المدن الثانية' : undefined}
              onAction={upcoming.length > 0 ? () => setCityFilter(null) : undefined}
            />
          ) : (
            shown.map((event) => <EventRow key={event.id} event={event} showCity={!cityFilter} />)
          )}
        </ScrollView>
      )}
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
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  chipsRow: { flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: colors.border },
  chipsContent: { flexDirection: 'row-reverse', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '700' },
  chipTextActive: { color: colors.primaryInk },
  loading: { marginTop: spacing.xxl },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
});
