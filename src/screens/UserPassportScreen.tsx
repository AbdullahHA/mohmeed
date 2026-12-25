import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import PassportView from '../components/profile/PassportView';
import { LightStatusBar, TOP_IMAGE_EDGES } from '../components/useTopImage';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { buildTravelStats } from '../lib/travelStats';
import { canSeeVisits } from '../lib/visitPrivacy';
import type { ManualVisitedPlace, VisitedStamp } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Visited = { stamps: VisitedStamp[]; manual: ManualVisitedPlace[] };

export default function UserPassportScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'UserPassport'>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { loadUserVisitedPlaces } = useAppState();
  const { cityOf } = useContent();
  const [visited, setVisited] = useState<Visited | 'loading' | 'hidden' | 'failed'>('loading');
  const requestRef = useRef(0);

  const load = useCallback(() => {
    const request = ++requestRef.current;
    setVisited('loading');
    Promise.all([loadUserVisitedPlaces(params.userId), canSeeVisits(params.userId)])
      .then(([places, shown]) => (shown ? places : ('hidden' as const)))
      .catch(() => 'failed' as const)
      .then((result) => {
        if (request === requestRef.current) setVisited(result);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.userId]);

  useEffect(() => {
    load();
    return () => {
      requestRef.current++;
    };
  }, [load]);

  const stats = useMemo(
    () => (typeof visited === 'string' ? null : buildTravelStats(visited.stamps, visited.manual, cityOf)),
    [visited, cityOf]
  );

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <LightStatusBar />
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <BackButton variant="overlay" onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>جواز {params.name}</Text>
        <HeaderSpacer />
      </View>

      {stats ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <PassportView stats={stats} emptyText="ما فيه أختام للحين" />
        </ScrollView>
      ) : (
        <View style={styles.centerState}>
          {visited === 'hidden' ? (
            <EmptyState
              icon="lock-closed-outline"
              title="المدن هنا خاصة"
              subtitle="كل شخص يختار مين يشوف المدن اللي زارها. وأنت تقدر تختار لمدنك من الإعدادات."
            />
          ) : visited === 'failed' ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="ما قدرنا نحمّل الجواز"
              subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
              actionLabel="إعادة المحاولة"
              onAction={load}
            />
          ) : (
            <ActivityIndicator color={colors.primaryInk} />
          )}
        </View>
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
    backgroundColor: colors.primaryDark,
  },
  headerTitle: { flexShrink: 1, color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: 60 },
});
