import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import EventRow from '../components/EventRow';
import SectionHeader from '../components/SectionHeader';
import HomeRow from '../components/home/HomeRow';
import { useTheme } from '../context/ThemeContext';
import useMonthRows from '../hooks/useMonthRows';
import { loadUpcomingEvents, type EventRow as Event } from '../lib/events';
import { formatTripMonth, toIsoDate } from '../lib/tripDates';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

/** This month in one page: its seasons and cities, then what is on until it ends. */
export default function MonthScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [now] = useState(() => new Date());
  const month = formatTripMonth(toIsoDate(now));
  const rows = useMonthRows(now.getMonth() + 1);
  const [events, setEvents] = useState<Event[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
      setEvents((await loadUpcomingEvents()).filter((e) => Date.parse(e.starts_at) < nextMonth));
    } catch {
      setFailed(true);
    }
  }, [now]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>{`وش يناسب ${month}؟`}</Text>
        <HeaderSpacer />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {rows.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader title="مدن ومواسم" />
            {rows.map(({ key, city, title, subtitle, photo }) => (
              <HomeRow
                key={key}
                photo={photo}
                destinationId={city.id}
                title={title}
                subtitle={subtitle}
                onPress={() => navigation.navigate('DestinationDetail', { destinationId: city.id })}
              />
            ))}
          </View>
        ) : null}

        {failed ? (
          <View style={styles.section}>
            <SectionHeader title={`فعاليات ${month}`} />
            <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={load}>
              <Text style={styles.retryText}>ما قدرنا نحمّل الفعاليات. اضغط وحاول مرة ثانية.</Text>
            </TouchableOpacity>
          </View>
        ) : events === null ? (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        ) : events.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader title={`فعاليات ${month}`} actionLabel="كل الفعاليات" onActionPress={() => navigation.navigate('Events')} />
            <View style={styles.events}>
              {events.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
            </View>
          </View>
        ) : rows.length === 0 ? (
          <EmptyState icon="calendar-outline" title={`ما عندنا شي لشهر ${month} للحين`} subtitle="نضيفه هنا أول ما ينزل." />
        ) : null}
      </ScrollView>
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
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxl },
  section: { marginBottom: spacing.lg },
  events: { paddingHorizontal: spacing.lg },
  loading: { marginTop: spacing.lg },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg },
  retryText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right' },
});
