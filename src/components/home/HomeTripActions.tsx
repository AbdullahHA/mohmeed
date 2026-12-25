import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import LogExpenseSheet from '../LogExpenseSheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useRegion } from '../../context/RegionContext';
import { Alert } from '../../lib/alert';
import { tripCurrency } from '../../lib/tripExpenses';
import { findDestinationByName } from '../../lib/tripDestination';
import type { Trip } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

/** The two things done most: an expense and a photo on the trip, the papers and the budget before it. */
export default function HomeTripActions({ trip, during }: { trip: Trip; during: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addBudgetItem } = useAppState();
  const { profile } = useAuth();
  const { currency } = useRegion();
  const { allDestinations } = useContent();
  const [expenseOpen, setExpenseOpen] = useState(false);

  const button = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, main = false) => (
    <TouchableOpacity style={[styles.button, main && styles.main]} activeOpacity={0.85} accessibilityRole="button" onPress={onPress}>
      <Ionicons name={icon} size={iconSize.md} color={main ? colors.textOnPrimary : colors.textOnSoft} />
      <Text style={[styles.label, main && { color: colors.textOnPrimary }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.row}>
      {during ? (
        <>
          {button('add', 'مصروف', () => setExpenseOpen(true), true)}
          {button('camera-outline', 'صورة', () =>
            navigation.navigate('AddTravelPost', { destinationId: findDestinationByName(allDestinations, trip.destination)?.id })
          )}
        </>
      ) : (
        <>
          {button('document-text-outline', 'مستنداتي', () => navigation.navigate('Documents', { tripId: trip.id }))}
          {button('wallet-outline', 'الميزانية', () => navigation.navigate('TripDetail', { tripId: trip.id, tab: 'budget' }, { pop: true }))}
        </>
      )}
      <LogExpenseSheet
        visible={expenseOpen}
        currency={tripCurrency(trip, currency)}
        onClose={() => setExpenseOpen(false)}
        onSubmit={async (category, label, amount) => {
          setExpenseOpen(false);
          const saved = await addBudgetItem(trip.id, { category, label, amount, paidBy: profile?.id ?? null, splitBetween: trip.memberIds });
          if (!saved) Alert.alert('ما انحفظ المصروف', 'حاول مرة ثانية.');
        }}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.md },
  button: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  main: { backgroundColor: colors.primary },
  label: { flexShrink: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
});
