import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton, HeaderSpacer } from '../components/BackButton';
import MenuSheet from '../components/MenuSheet';
import OfflineBar from '../components/OfflineBar';
import PassportView from '../components/profile/PassportView';
import { LightStatusBar, TOP_IMAGE_EDGES } from '../components/useTopImage';
import { fontSize, iconSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useMyTravelStats } from '../hooks/useTravelStats';
import { Alert } from '../lib/alert';
import type { Stamp } from '../lib/travelStats';
import { formatTripDate, toIsoDate } from '../lib/tripDates';
import { visitChoice } from '../lib/visitPrivacy';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function PassportScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { removeManualVisitedPlace, reloadAll } = useAppState();
  const { profile, refreshProfile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const stats = useMyTravelStats();
  const [refreshing, setRefreshing] = useState(false);
  const [opened, setOpened] = useState<Stamp | null>(null);
  const addedOn = opened ? new Date(opened.timestamp) : null;

  const onRefresh = async () => {
    setRefreshing(true);
    reloadAll();
    await refreshProfile();
    setRefreshing(false);
  };

  const askToDelete = ({ name, manualId }: Stamp) => {
    if (!manualId) return;
    Alert.alert('حذف الختم؟', `بيُحذف «${name}» من جوازك.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeManualVisitedPlace(manualId) },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <LightStatusBar />
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <BackButton variant="overlay" onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>جواز رحلاتي</Text>
        {stats.countriesCount > 0 ? (
          <HeaderButton variant="overlay" icon="share-outline" label="شارك بطاقة سفراتي" onPress={() => navigation.navigate('TravelsCard')} />
        ) : (
          <HeaderSpacer />
        )}
      </View>
      <OfflineBar />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={profile ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} /> : undefined}
      >
        <PassportView
          stats={stats}
          level={{ label: stats.level.label, progress: stats.progress, caption: stats.caption }}
          emptyText="جوازك فاضي. اضغط «أضف» وعلّم الدول والمدن اللي زرتها"
          onManualStamp={setOpened}
          action={
            <TouchableOpacity
              style={styles.linkButton}
              hitSlop={8}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="أضف ختم لجوازك"
              onPress={() => requireAccount('visitedPlace', () => navigation.navigate('AddVisitedPlace'))}
            >
              <Ionicons name="add" size={iconSize.sm} color={colors.primaryInk} />
              <Text style={styles.linkButtonText}>أضف</Text>
            </TouchableOpacity>
          }
          note={
            profile?.visitedVisibility ? (
              <TouchableOpacity
                style={styles.whoSees}
                activeOpacity={0.7}
                accessibilityRole="button"
                onPress={() => navigation.navigate('VisitedPrivacy')}
              >
                <Ionicons name={visitChoice(profile.visitedVisibility).icon} size={iconSize.sm} color={colors.textMuted} />
                <Text style={styles.whoSeesText}>يشوفها: {visitChoice(profile.visitedVisibility).label}</Text>
                <Text style={styles.linkButtonText}>تغيير</Text>
              </TouchableOpacity>
            ) : null
          }
        />
      </ScrollView>
      {opened && addedOn ? (
        <MenuSheet
          title={opened.name}
          subtitle={`أضفته لجوازك في ${formatTripDate(toIsoDate(addedOn))} ${addedOn.getFullYear()}`}
          items={[{ icon: 'trash-outline', label: 'حذف الختم', danger: true, onPress: () => askToDelete(opened) }]}
          onClose={() => setOpened(null)}
        />
      ) : null}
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
  headerTitle: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  scrollContent: { paddingBottom: 60 },
  whoSees: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    marginHorizontal: spacing.lg,
    marginTop: -spacing.sm,
    marginBottom: spacing.sm,
  },
  whoSeesText: { flexShrink: 1, color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  linkButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: 2, minHeight: 32 },
  linkButtonText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
