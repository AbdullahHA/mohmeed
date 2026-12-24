import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { TRIP_CURRENCIES, type Currency } from '../../data/currencies';
import { Alert } from '../../lib/alert';
import { formatAmount } from '../../lib/tripExpenses';
import type { Trip } from '../../types';

/** Picks the one currency all of a trip's amounts are in. */
export default function TripCurrencySheet({ trip, visible, onClose }: { trip: Trip; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { updateTripCurrency } = useAppState();
  const [saving, setSaving] = useState(false);

  const save = async (currency: Currency) => {
    setSaving(true);
    const { error } = await updateTripCurrency(trip.id, currency.code);
    setSaving(false);
    if (error) Alert.alert('ما انحفظت العملة', 'تأكد من الاتصال وحاول مرة ثانية.');
    else onClose();
  };

  const choose = (currency: Currency) => {
    if (saving) return;
    if (currency.code === trip.currency) {
      onClose();
      return;
    }
    const spent = trip.budgetItems.reduce((sum, item) => sum + item.amount, 0);
    const written = spent || trip.budgetTotal;
    if (!written) {
      save(currency);
      return;
    }
    Alert.alert(
      `عملة الرحلة ${currency.name}؟`,
      `الأرقام المكتوبة تبقى مثل ما هي بدون تحويل، يعني ${formatAmount(written)} تصير ${formatAmount(written)} ${currency.symbol} عند الكل.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'غيّر العملة', onPress: () => save(currency) },
      ],
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]} accessibilityViewIsModal>
          <Text style={styles.title}>عملة الرحلة</Text>
          <Text style={styles.subtitle}>كل المصاريف بهذي العملة، والكل يشوف نفس المبلغ</Text>
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {TRIP_CURRENCIES.map((currency, index) => {
              const active = currency.code === trip.currency;
              return (
                <TouchableOpacity
                  key={currency.code}
                  style={[styles.row, index > 0 && styles.rowBorder]}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active, disabled: saving }}
                  disabled={saving}
                  onPress={() => choose(currency)}
                >
                  <Text style={styles.flag}>{currency.flag}</Text>
                  <Text style={[styles.name, active && styles.nameActive]}>{currency.name}</Text>
                  <Text style={styles.symbol}>{currency.symbol}</Text>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={iconSize.lg}
                    color={active ? colors.primaryInk : colors.textFaint}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    maxHeight: '80%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: 2, marginBottom: spacing.sm },
  list: { flexGrow: 0, flexShrink: 1 },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingVertical: spacing.sm },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  flag: { fontSize: fontSize.heading },
  name: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
  nameActive: { color: colors.primaryInk, fontWeight: '700' },
  symbol: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700' },
});
