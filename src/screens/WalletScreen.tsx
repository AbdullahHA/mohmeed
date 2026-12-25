import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import BackButton, { HeaderButton } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { darkColors, fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { Alert } from '../lib/alert';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import EmptyState from '../components/EmptyState';
import { formatAmount, openBalances, tripCurrency } from '../lib/tripExpenses';
import type { Currency } from '../data/currencies';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function WalletScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, loyaltyMemberships, removeLoyaltyMembership } = useAppState();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const { requireAccount } = useRequireAccount();
  const [copiedMembershipId, setCopiedMembershipId] = useState<string | null>(null);

  const handleCopyMembership = async (id: string, number: string) => {
    await Clipboard.setStringAsync(number);
    setCopiedMembershipId(id);
    setTimeout(() => setCopiedMembershipId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleRemoveMembership = (id: string, airline: string) => {
    Alert.alert('حذف العضوية؟', `بتُحذف عضوية "${airline}" من محفظتك.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeLoyaltyMembership(id) },
    ]);
  };

  // The same balances the trip's budget page shows, added up per trip.
  const tripBalances = useMemo(() => {
    if (!profile) return [];
    return trips
      .map((trip) => ({ trip, currency: tripCurrency(trip, phoneCurrency), net: openBalances(trip, profile.id).reduce((sum, b) => sum + b.net, 0) }))
      .filter((b) => Math.abs(b.net) >= 0.05);
  }, [trips, profile?.id, phoneCurrency]);

  // One total for each currency: riyals and liras don't add up.
  const totals = useMemo(() => {
    const byCode = new Map<string, { currency: Currency; net: number }>();
    for (const { currency, net } of tripBalances) {
      byCode.set(currency.code, { currency, net: (byCode.get(currency.code)?.net ?? 0) + net });
    }
    return [...byCode.values()].filter((total) => Math.abs(total.net) >= 0.05);
  }, [tripBalances]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>محفظتي</Text>
        <HeaderButton icon="add" label="إضافة برنامج ولاء" onPress={() => requireAccount('loyalty', () => navigation.navigate('AddLoyaltyMembership'))} />
      </View>
      <OfflineBar />

      <ScrollView contentContainerStyle={styles.list}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>تسوية مصاريف الرحلات</Text>
        </View>

        <View style={styles.balanceCard}>
          {totals.length === 0 ? (
            <>
              <Text style={styles.balanceLabel}>كل شي متوازن</Text>
              <Text style={styles.balanceValue}>0 {phoneCurrency.symbol}</Text>
            </>
          ) : (
            totals.map(({ currency, net }, index) => (
              <View key={currency.code} style={[styles.total, index > 0 && styles.totalBorder]}>
                <Text style={styles.balanceLabel}>{net > 0 ? 'لك عند الشلة' : 'عليك للشلة'}</Text>
                <Text style={[styles.balanceValue, net < 0 && styles.balanceValueNegative]}>
                  {formatAmount(Math.abs(net))} {currency.symbol}
                </Text>
              </View>
            ))
          )}
        </View>

        {tripBalances.length > 0 ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
            {tripBalances.map(({ trip, currency, net }) => (
              <TouchableOpacity
                key={trip.id}
                style={styles.row}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('TripDetail', { tripId: trip.id }, { pop: true })}
              >
                <View style={styles.textWrap}>
                  <Text style={styles.airline}>{trip.title}</Text>
                  <Text style={styles.number}>{trip.destination}</Text>
                </View>
                <Text style={[styles.tripNet, net < 0 && styles.tripNetNegative]}>
                  {net > 0 ? 'لك' : 'عليك'} {formatAmount(Math.abs(net))} {currency.symbol}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyNote}>ما عليك ولا لك أي مبلغ من مصاريف الرحلات حاليًا</Text>
        )}

        <View style={[styles.sectionHeaderRow, { marginTop: spacing.xl }]}>
          <Text style={styles.sectionTitle}>برامج الولاء</Text>
        </View>
        <Text style={styles.privacyNote}>برامج الولاء خاصة بك، محد يشوفها غيرك</Text>

        {loyaltyMemberships.length === 0 ? (
          <EmptyState
            icon="card-outline"
            title="ما ضفت أي برنامج ولاء بعد"
            subtitle="أضف أرقام عضويتك بالخطوط عشان تكون جاهزة وقت الحجز"
            actionLabel="أضف برنامج"
            onAction={() => requireAccount('loyalty', () => navigation.navigate('AddLoyaltyMembership'))}
          />
        ) : (
          loyaltyMemberships.map((membership) => (
            <View key={membership.id} style={styles.row}>
              <Ionicons name="star-outline" size={iconSize.sm} color={colors.accent} />
              <View style={styles.textWrap}>
                <Text style={styles.airline}>{membership.airline}</Text>
                <Text style={styles.number}>
                  {copiedMembershipId === membership.id ? 'تم نسخ الرقم' : membership.memberNumber}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.rowAction}
                onPress={() => handleCopyMembership(membership.id, membership.memberNumber)}
                activeOpacity={0.7}
                accessibilityLabel="نسخ رقم العضوية"
              >
                <Ionicons
                  name={copiedMembershipId === membership.id ? 'checkmark' : 'copy-outline'}
                  size={iconSize.sm}
                  color={colors.textFaint}
                />
              </TouchableOpacity>
              <TouchableOpacity style={styles.rowAction} onPress={() => handleRemoveMembership(membership.id, membership.airline)} activeOpacity={0.7} accessibilityLabel="حذف العضوية">
                <Ionicons name="close-circle-outline" size={iconSize.md} color={colors.textFaint} />
              </TouchableOpacity>
            </View>
          ))
        )}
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
  privacyNote: {
    color: colors.textFaint,
    fontSize: fontSize.small,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
  sectionHeaderRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  balanceCard: {
    backgroundColor: colors.primaryDark,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  total: { alignSelf: 'stretch', alignItems: 'center', gap: spacing.xs },
  totalBorder: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.18)', paddingTop: spacing.sm, marginTop: spacing.xs },
  balanceLabel: { color: 'rgba(255,255,255,0.8)', fontSize: fontSize.base, fontWeight: '600' },
  // The card is navy in both modes, so its numbers use the dark-mode shades.
  balanceValue: { color: darkColors.successDark, fontSize: fontSize.heading, fontWeight: '700' },
  balanceValueNegative: { color: darkColors.redDark },
  tripNet: { color: colors.successDark, fontSize: fontSize.body, fontWeight: '700' },
  tripNetNegative: { color: colors.redDark },
  emptyNote: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'center', marginTop: spacing.sm },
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
  // Copy and delete sit side by side, so each gets its own full-size area.
  rowAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginVertical: -spacing.sm, marginLeft: -spacing.sm },
  textWrap: { flex: 1 },
  airline: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  number: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 1 },
});
