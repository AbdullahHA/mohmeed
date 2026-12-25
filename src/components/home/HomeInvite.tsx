import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { sendTripInvite } from '../trip/TripInviteButtons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { Trip } from '../../types';

/** For someone alone on a trip, until anyone joins, the invite is sent, or it's closed. */
export default function HomeInvite({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const send = async () => {
    await sendTripInvite(trip);
    onClose();
  };

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.title}>الرحلة أحلى مع ربعك</Text>
        <TouchableOpacity
          style={styles.close}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel="إغلاق الدعوة"
          onPress={onClose}
        >
          <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      <TouchableOpacity style={styles.button} activeOpacity={0.85} accessibilityRole="button" onPress={send}>
        <Ionicons name="logo-whatsapp" size={iconSize.md} color={colors.textOnSoft} />
        <Text style={styles.label}>أرسل الدعوة بالواتساب</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.md,
    paddingTop: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  // Its mark lines up with the other cards'.
  close: { width: 44, height: 44, marginLeft: -spacing.md, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  label: { flexShrink: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
});
