import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  SafeAreaView,
  StyleSheet,
  TouchableOpacity,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import PlaceImage from '../components/PlaceImage';
import EmptyState from '../components/EmptyState';
import SegmentedTabs from '../components/SegmentedTabs';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { countDays } from '../lib/tripDates';
import { findDestinationByName, NEUTRAL_COVER } from '../lib/tripDestination';
import { APP_TEAM, seasonLabel, teamPlansFor } from '../data/tripTemplates';
import type { TripPackageRow } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Tab = 'all' | 'team' | 'travelers';

const TABS = [
  { key: 'all', label: 'الكل' },
  { key: 'team', label: 'من فريقنا' },
  { key: 'travelers', label: 'من المسافرين' },
] as const;

type Item = {
  key: string;
  from: 'team' | 'travelers';
  title: string;
  subtitle: string;
  by: string;
  season?: string | null;
  mine?: boolean;
  image: ImageSourcePropType;
  open: () => void;
};

/** A list from the server: still loading, didn't arrive, or here. */
type Loaded<T> = 'loading' | 'failed' | T[];

type PublishedRow = { id: string; title: string; destination: string; cover_image_url: string | null; owner_name: string | null };

/** Trips to copy in one place: templates, the team's plans and trips other travellers published. */
export default function ReadyTripsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { tripTemplates } = useAppState();
  const { allDestinations, cityOf, isHiddenCity } = useContent();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [tab, setTab] = useState<Tab>('all');
  const [plans, setPlans] = useState<Loaded<TripPackageRow>>('loading');
  const [published, setPublished] = useState<Loaded<PublishedRow>>('loading');

  const loadPlans = useCallback(async () => {
    setPlans('loading');
    const { data, error } = await supabase
      .from('trip_packages')
      .select('id,title,description,destination_id,image_url,itinerary,category,is_active')
      .eq('is_active', true);
    setPlans(error ? 'failed' : ((data ?? []) as TripPackageRow[]));
  }, []);

  const loadPublished = useCallback(async () => {
    setPublished('loading');
    // Leaves out the person's own trips: copying your own makes no sense.
    const { data, error } = await supabase.rpc('list_published_trips');
    setPublished(error ? 'failed' : ((data ?? []) as PublishedRow[]));
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);
  useEffect(() => {
    loadPublished();
  }, [loadPublished, profile?.id]);

  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join('، ');

  const now = new Date();
  const items: Item[] = [
    ...[...tripTemplates.filter((t) => t.isMine), ...teamPlansFor(now).filter((t) => !isHiddenCity(t.destinationId))].map((t): Item => {
      const city = cityOf(t.destinationId);
      return {
        key: `template-${t.id}`,
        from: t.isMine ? 'travelers' : 'team',
        title: t.title,
        subtitle: join(city?.name, countDays(t.days)),
        season: seasonLabel(t, now),
        by: t.isMine ? 'من إنشائك' : t.authorName,
        mine: t.isMine,
        image: city?.image ?? NEUTRAL_COVER,
        open: () => navigation.navigate('TripTemplateDetail', { templateId: t.id }),
      };
    }),
    ...(Array.isArray(plans) ? plans : []).filter((p) => !isHiddenCity(p.destination_id)).map((p): Item => {
      const city = cityOf(p.destination_id);
      return {
        key: `plan-${p.id}`,
        from: 'team',
        title: p.title,
        subtitle: join(city?.name, p.category),
        by: APP_TEAM,
        image: p.image_url ? { uri: p.image_url } : city?.image ?? NEUTRAL_COVER,
        open: () => navigation.navigate('TripPackageDetail', { packageId: p.id }),
      };
    }),
    ...(Array.isArray(published) ? published : []).map((t): Item => ({
      key: `published-${t.id}`,
      from: 'travelers',
      title: t.title,
      subtitle: t.destination,
      by: `من ${t.owner_name ?? 'مسافر'}`,
      image: t.cover_image_url ? { uri: t.cover_image_url } : findDestinationByName(allDestinations, t.destination)?.image ?? NEUTRAL_COVER,
      open: () => navigation.navigate('PublishedTrip', { tripId: t.id }),
    })),
  ];
  const shown = tab === 'all' ? items : items.filter((i) => i.from === tab);

  // What this tab still waits for, and what didn't reach it.
  const waiting = (tab !== 'travelers' && plans === 'loading') || (tab !== 'team' && published === 'loading');
  const plansFailed = tab !== 'travelers' && plans === 'failed';
  const publishedFailed = tab !== 'team' && published === 'failed';
  const failed = plansFailed || publishedFailed;
  const retry = () => {
    if (plansFailed) loadPlans();
    if (publishedFailed) loadPublished();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>رحلات جاهزة</Text>
        <HeaderButton icon="add" label="قالب جديد" onPress={() => requireAccount('template', () => navigation.navigate('CreateTripTemplate'))} />
      </View>
      <View style={styles.tabs}>
        <SegmentedTabs tabs={TABS} value={tab} onChange={setTab} />
      </View>

      {shown.length === 0 && !waiting ? (
        failed ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّل الرحلات"
            subtitle="تأكد من الاتصال وحاول مرة ثانية."
            actionLabel="إعادة المحاولة"
            onAction={retry}
          />
        ) : (
          <EmptyState
            icon="airplane-outline"
            title={tab === 'travelers' ? 'ما فيه رحلات من المسافرين للحين' : 'ما فيه رحلات جاهزة للحين'}
            subtitle={tab === 'travelers' ? 'أول ما ينشر أحد رحلته، تطلع لك هنا.' : 'أول ما نجهز رحلة، تطلع لك هنا.'}
          />
        )
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} activeOpacity={0.85} accessibilityRole="button" onPress={item.open}>
              <View style={styles.image}>
                <PlaceImage source={item.image} style={styles.photo} />
                <View style={styles.shade} />
                {item.season ? (
                  <View style={styles.season}>
                    <Text style={styles.seasonText}>{item.season}</Text>
                  </View>
                ) : null}
                <View style={styles.text}>
                  <Text style={styles.title}>{item.title}</Text>
                  {item.subtitle ? <Text style={styles.subtitle}>{item.subtitle}</Text> : null}
                  <View style={styles.by}>
                    <Ionicons
                      name={item.mine ? 'person' : item.from === 'team' ? 'shield-checkmark' : 'people'}
                      size={iconSize.xs}
                      color="#fff"
                    />
                    <Text style={styles.byText}>{item.by}</Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          )}
          ListFooterComponent={
            waiting ? (
              <ActivityIndicator color={colors.primaryInk} style={styles.waiting} />
            ) : failed ? (
              <View style={styles.failed}>
                <Ionicons name="cloud-offline-outline" size={iconSize.md} color={colors.textMuted} />
                <Text style={styles.failedText}>
                  {publishedFailed && !plansFailed ? 'رحلات المسافرين ما وصلت' : 'فيه رحلات ما وصلت'}
                </Text>
                <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={retry}>
                  <Text style={styles.retry}>إعادة المحاولة</Text>
                </TouchableOpacity>
              </View>
            ) : undefined
          }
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
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  tabs: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  card: {
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  image: { minHeight: 150, justifyContent: 'flex-end' },
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  season: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  seasonText: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  text: { padding: spacing.md, gap: 2 },
  title: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: 'rgba(255,255,255,0.9)', fontSize: fontSize.small, textAlign: 'right' },
  by: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  byText: { flexShrink: 1, color: 'rgba(255,255,255,0.9)', fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  waiting: { paddingVertical: spacing.lg },
  failed: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  failedText: { flex: 1, color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  retry: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700' },
});
