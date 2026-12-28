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
import BackButton, { HeaderButton, HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import TourGuideCard from '../components/TourGuideCard';
import FilterChip from '../components/FilterChip';
import RtlScrollRow from '../components/RtlScrollRow';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { hasApprovedGuides, loadApprovedGuides, loadMyGuideApplication, type GuideStatus, type TourGuideRow } from '../lib/tourGuides';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const ALL = '__all__';

export default function TourGuidesScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'TourGuides'>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { cityOf } = useContent();
  const { session } = useAuth();
  const { requireAccount, signUp } = useRequireAccount();
  const userId = session?.user.id;
  const [myStatus, setMyStatus] = useState<GuideStatus | null>(null);
  const [guides, setGuides] = useState<TourGuideRow[] | null>(null);
  const [guestHasGuides, setGuestHasGuides] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [destinationFilter, setDestinationFilter] = useState(route.params?.destinationId ?? ALL);
  const [languageFilter, setLanguageFilter] = useState(ALL);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(false);
      setGuides(null);
      try {
        const [rows, any] = await Promise.all([loadApprovedGuides(), userId ? null : hasApprovedGuides()]);
        if (cancelled) return;
        setGuestHasGuides(any);
        setGuides(rows);
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [retryTick, userId]);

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

  const destinationName = (id: string) => cityOf(id)?.name ?? id;

  const destinationOptions = useMemo(() => {
    const ids = Array.from(new Set((guides ?? []).map((g) => g.destination_id)));
    return ids.map((id) => ({ id, name: destinationName(id) })).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [guides, cityOf]);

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
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>المرشدين السياحيين</Text>
        {userId ? (
          <HeaderButton icon="chatbubbles-outline" label="محادثات المرشدين" onPress={() => navigation.navigate('TourGuideInbox')} />
        ) : (
          <HeaderSpacer />
        )}
      </View>

      <TouchableOpacity
        style={styles.applyRow}
        activeOpacity={0.85}
        onPress={() => requireAccount('guideApply', () => navigation.navigate('TourGuideApply'))}
      >
        <Ionicons name="ribbon-outline" size={iconSize.md} color={colors.primaryInk} />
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
        <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
      </TouchableOpacity>

      {loadError ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>ما قدرنا نحمّلها. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.retryBtn} activeOpacity={0.8} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : guides === null ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : guides.length === 0 && !userId && guestHasGuides !== false ? (
        // The list comes back empty to a guest either way.
        <EmptyState
          icon="person-outline"
          title="القائمة للمسجّلين بس"
          subtitle={guestHasGuides ? 'سجّل وتشوف المرشدين وتراسلهم.' : 'ويمكن ما فيه مرشدين للحين.'}
          actionLabel="سجّل الآن"
          onAction={() => void signUp()}
        />
      ) : guides.length === 0 ? (
        <EmptyState
          icon="person-outline"
          title="ما فيه مرشدين للحين"
          subtitle="أول ما ينضم مرشدين معتمدين يطلعون هنا."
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
              <Text style={styles.emptyText}>ما لقينا مرشدين بهالاختيار</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
              {filteredGuides.map((guide) => (
                <TourGuideCard
                  key={guide.id}
                  guide={guide}
                  destinationName={destinationName(guide.destination_id)}
                  onPress={() => navigation.navigate('TourGuideProfile', { guideId: guide.id })}
                />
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
    paddingVertical: spacing.sm,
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
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  chipsRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
});
