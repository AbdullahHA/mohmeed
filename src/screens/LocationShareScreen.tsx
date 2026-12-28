import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  View,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { duration } from '../lib/arabicCount';
import { comingTime } from '../lib/chatTime';
import { cancelStarting, startSharing, stopSharing, useLiveLocation } from '../lib/liveLocation';
import { LOCATION_SHARE_DURATIONS } from '../lib/locationShare';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'LocationShare'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function LocationShareScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { friends, friendsLoading, friendsFailed, loadFriends } = useAppState();
  const { share, startingWith } = useLiveLocation();
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  const [, tick] = useState(0);
  const friend = friends.find((f) => f.id === route.params.friendId);

  // Leaving before it started means they changed their mind.
  useEffect(() => cancelStarting, []);

  useEffect(() => {
    if (!share) return;
    const timer = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, [share]);

  const handleStart = async (durationMs: number) => {
    if (!friend) return;
    setProblem(null);
    const result = await startSharing(friend, durationMs);
    if (result === 'denied' || result === 'failed') setProblem(result);
  };

  const header = (
    <View style={styles.header}>
      <BackButton onPress={() => navigation.goBack()} />
      <Text style={styles.headerTitle}>مشاركة الموقع</Text>
      <HeaderSpacer />
    </View>
  );

  if (!friend && !share) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        {friendsLoading ? (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        ) : friendsFailed ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما تحمّلوا أصدقاءك"
            subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
            actionLabel="إعادة المحاولة"
            onAction={() => void loadFriends()}
          />
        ) : (
          <EmptyState icon="person-outline" title="ما لقينا هالصديق" subtitle="تقدر تشارك موقعك مع أصدقائك بس" />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {header}

      <View style={styles.body}>
        <Ionicons name="location" size={40} color={colors.primaryInk} />
        <Text style={styles.title}>
          {share ? `تشارك موقعك مع ${share.friendName}` : `شارك موقعك الحين مع ${friend?.name ?? ''}`}
        </Text>
        <Text style={styles.subtitle}>
          تشتغل والتطبيق مفتوح قدامك بس: إذا طلعت منه أو قفلت جوالك ما يوصل موقعك لين ترجع. وتوقف لحالها بعد المدة اللي تختارها، وما نحفظ أي سجل لمواقعك.
        </Text>

        {share ? (
          <View style={styles.activeBar}>
            <Ionicons name="radio-outline" size={iconSize.sm} color={colors.success} />
            <Text style={styles.activeText}>
              باقي {duration(Math.max(1, Math.round((share.until - Date.now()) / 60000)))}، وتنتهي {comingTime(share.until)}
            </Text>
            <TouchableOpacity style={styles.stopButton} activeOpacity={0.85} accessibilityRole="button" onPress={stopSharing}>
              <Text style={styles.stopButtonText}>إيقاف</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.durationsRow}>
            {LOCATION_SHARE_DURATIONS.map((d) => (
              <TouchableOpacity
                key={d.label}
                style={styles.durationButton}
                activeOpacity={0.85}
                disabled={!!startingWith}
                onPress={() => handleStart(d.ms)}
              >
                <Text style={styles.durationButtonText}>{d.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {share && friend && share.friendId !== friend.id ? (
          <Text style={styles.subtitle}>أوقفها أول، وبعدها شاركه مع {friend.name}</Text>
        ) : null}
        {startingWith ? <ActivityIndicator color={colors.primaryInk} /> : null}
        {problem === 'denied' ? <Text style={styles.errorText}>لازم تسمح بالوصول لموقعك عشان تشارك</Text> : null}
        {problem === 'failed' ? <Text style={styles.errorText}>صار خطأ، حاول مرة ثانية</Text> : null}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loading: { marginTop: spacing.xxl },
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
  body: { flex: 1, alignItems: 'center', padding: spacing.xl, paddingTop: spacing.xxl, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginBottom: spacing.lg },
  durationsRow: { flexDirection: 'row-reverse', gap: spacing.md },
  durationButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  durationButtonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  activeBar: {
    width: '100%',
    backgroundColor: colors.successSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
  },
  activeText: { color: colors.successDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  stopButton: { backgroundColor: colors.red, borderRadius: radius.button, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  stopButtonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  errorText: { color: colors.redDark, fontSize: fontSize.body, textAlign: 'center' },
});
