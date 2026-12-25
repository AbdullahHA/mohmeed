import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { sendTripInvite } from '../trip/TripInviteButtons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { Trip } from '../../types';

/** For someone alone on a trip. Gone once anyone joins. */
export default function HomeInvite({ trip }: { trip: Trip }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.card}>
      <Text style={styles.title}>الرحلة أحلى مع ربعك</Text>
      <TouchableOpacity style={styles.button} activeOpacity={0.85} accessibilityRole="button" onPress={() => void sendTripInvite(trip)}>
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
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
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
