import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, cardShadow, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import PersonAvatar from '../components/PersonAvatar';
import FilterChip from '../components/FilterChip';
import RtlScrollRow from '../components/RtlScrollRow';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { loadMyGuideApplication, type GuideStatus } from '../lib/tourGuides';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Manually-typed row (not a generated Supabase type) matching
// supabase/migrations/0074_tour_guides.sql exactly. Mobile only ever
// queries status='approved' (RLS enforces this regardless), so that
// column isn't part of the shape fetched here.
export type TourGuideRow = {
  id: string;
  full_name: string;
  bio: string;
  destination_id: string;
  languages: string[];
  specialties: string[];
  price_label: string;
  photo_url: string | null;
  rating_avg: number;
  rating_count: number;
};

const ALL = '__all__';

export default function TourGuidesScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations } = useContent();
  const { session } = useAuth();
  const { requireAccount } = useRequireAccount();
  const userId = session?.user.id;
  const [myStatus, setMyStatus] = useState<GuideStatus | null>(null);
  const [guides, setGuides] = useState<TourGuideRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [destinationFilter, setDestinationFilter] = useState(ALL);
  const [languageFilter, setLanguageFilter] = useState(ALL);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(false);
      setGuides(null);
      const { data, error } = await supabase
        .from('tour_guides')
        .select('id,full_name,bio,destination_id,languages,specialties,price_label,photo_url,rating_avg,rating_count')
        .eq('status', 'approved')
        .order('rating_avg', { ascending: false });
      if (cancelled) return;
      if (error) {
        setLoadError(true);
        return;
      }
      setGuides((data ?? []) as TourGuideRow[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [retryTick]);

  // Refreshed on focus so the row below is right after applying.
  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setMyStatus(null);
        return;
      }
      loadMyGuideApplication(userId)
        .then((application) => setMyStatus(application?.status ?? null))
        .catch(() => {});
    }, [userId])
  );

  const destinationName = (id: string) => destinations.find((d) => d.id === id)?.name ?? id;

  const destinationOptions = useMemo(() => {
    const ids = Array.from(new Set((guides ?? []).map((g) => g.destination_id)));
    return ids.map((id) => ({ id, name: destinationName(id) })).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [guides, destinations]);

  const languageOptions = useMemo(() => {
    const langs = new Set<string>();
    (guides ?? []).forEach((g) => g.languages.forEach((l) => langs.add(l)));
    return Array.from(langs).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [guides]);

  const filteredGuides = useMemo(() => {
    return (guides ?? []).filter((g) => {
      if (destinationFilter !== ALL && g.destination_id !== destinationFilter) return false;
      if (languageFilter !== ALL && !g.languages.includes(languageFilter)) return false;
      return true;
    });
  }, [guides, destinationFilter, languageFilter]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>المرشدون السياحيون</Text>
        {userId ? (
          <TouchableOpacity
            onPress={() => navigation.navigate('TourGuideInbox')}
            activeOpacity={0.8}
            hitSlop={12}
            accessibilityLabel="محادثات المرشدين"
          >
            <Ionicons name="chatbubbles-outline" size={20} color={colors.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 20 }} />
        )}
      </View>

      <TouchableOpacity
        style={styles.applyRow}
        activeOpacity={0.85}
        onPress={() => requireAccount('guideApply', () => navigation.navigate('TourGuideApply'))}
      >
        <Ionicons name="ribbon-outline" size={20} color={colors.primary} />
        <View style={styles.applyTextWrap}>
          <Text style={styles.applyTitle}>
            {myStatus === 'approved'
              ? 'أنت مرشد سياحي معتمد'
              : myStatus === 'pending'
                ? 'طلبك كمرشد قيد المراجعة'
                : 'أنت مرشد سياحي؟ سجّل معنا'}
          </Text>
          <Text style={styles.applySubtitle}>
            {myStatus === 'approved' ? 'ملفك ورسائل المسافرين' : 'بحسابك الحالي، والمسافرين يراسلونك من التطبيق'}
          </Text>
        </View>
        <Ionicons name="chevron-back" size={18} color={colors.textMuted} />
      </TouchableOpacity>

      {loadError ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>تعذّر تحميل المرشدين. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.retryBtn} activeOpacity={0.8} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : guides === null ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : guides.length === 0 ? (
        <EmptyState
          icon="person-outline"
          title="ما فيه مرشدون سياحيون حاليًا"
          subtitle="أول ما ينضم مرشدين معتمدين بيظهرون هنا."
        />
      ) : (
        <>
          <RtlScrollRow contentContainerStyle={styles.chipsRow}>
            <FilterChip label="الكل" active={destinationFilter === ALL} onPress={() => setDestinationFilter(ALL)} />
            {destinationOptions.map((d) => (
              <FilterChip
                key={d.id}
                label={d.name}
                active={destinationFilter === d.id}
                onPress={() => setDestinationFilter(d.id)}
              />
            ))}
          </RtlScrollRow>
          {languageOptions.length > 0 ? (
            <RtlScrollRow contentContainerStyle={styles.chipsRow}>
              <FilterChip label="كل اللغات" active={languageFilter === ALL} onPress={() => setLanguageFilter(ALL)} />
              {languageOptions.map((lang) => (
                <FilterChip
                  key={lang}
                  label={lang}
                  active={languageFilter === lang}
                  onPress={() => setLanguageFilter(lang)}
                />
              ))}
            </RtlScrollRow>
          ) : null}

          {filteredGuides.length === 0 ? (
            <View style={styles.centerState}>
              <Text style={styles.emptyText}>ما فيه مرشدون مطابقين لهذا الفلتر</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
              {filteredGuides.map((guide) => (
                <TouchableOpacity
                  key={guide.id}
                  style={styles.card}
                  activeOpacity={0.88}
                  onPress={() => navigation.navigate('TourGuideProfile', { guideId: guide.id })}
                >
                  <View style={styles.cardTop}>
                    <View style={styles.avatarWrap}>
                      <PersonAvatar avatarUrl={guide.photo_url} size={52} />
                      <View style={styles.verifiedBadge}>
                        <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                      </View>
                    </View>
                    <View style={styles.cardInfo}>
                      <Text style={styles.cardName} numberOfLines={1}>{guide.full_name}</Text>
                      <View style={styles.destRow}>
                        <Ionicons name="location-outline" size={12} color={colors.textMuted} />
                        <Text style={styles.destText} numberOfLines={1}>{destinationName(guide.destination_id)}</Text>
                      </View>
                      {guide.languages.length > 0 ? (
                        <Text style={styles.languagesText} numberOfLines={1}>{guide.languages.join(' · ')}</Text>
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.cardBottom}>
                    <View style={styles.ratingGroup}>
                      <Ionicons name="star" size={14} color={colors.accent} />
                      <Text style={styles.ratingText}>
                        {guide.rating_count > 0 ? guide.rating_avg.toFixed(1) : 'جديد'}
                      </Text>
                      {guide.rating_count > 0 ? (
                        <Text style={styles.ratingCount}>({guide.rating_count})</Text>
                      ) : null}
                    </View>
                    {guide.price_label ? (
                      <Text style={styles.priceText} numberOfLines={1}>{guide.price_label}</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </>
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', flex: 1, textAlign: 'center' },
  applyRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  applyTextWrap: { flex: 1 },
  applyTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  applySubtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xxs },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  emptyText: { color: colors.textMuted, textAlign: 'center' },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  chipsRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
    ...cardShadow,
  },
  cardTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  avatarWrap: { position: 'relative' },
  verifiedBadge: {
    position: 'absolute',
    bottom: -2,
    left: -2,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  cardInfo: { flex: 1, gap: 2 },
  cardName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  destRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  destText: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  languagesText: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right' },
  cardBottom: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ratingGroup: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  ratingText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  ratingCount: { color: colors.textFaint, fontSize: fontSize.small },
  priceText: { color: colors.primary, fontSize: fontSize.body, fontWeight: '600' },
});
