import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useGuestProfileOffer } from '../../hooks/useGuestProfileOffer';
import { sendAppInvite } from '../../lib/appInvite';

/** Sends friends a ready WhatsApp message with your link. */
export default function InviteRow({ username, from }: { username: string; from: 'profile' | 'friends' }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const offerGuestProfile = useGuestProfileOffer();
  return (
    <TouchableOpacity style={styles.row} activeOpacity={0.85} accessibilityRole="button" onPress={() => void offerGuestProfile(() => void sendAppInvite(username, from))}>
      <Ionicons name="logo-whatsapp" size={iconSize.lg} color={colors.successDark} />
      <View style={styles.text}>
        <Text style={styles.title}>ادعُ ربعك للتطبيق</Text>
        <Text style={styles.subtitle}>رابط بالواتساب، حتى لو ما عندهم حساب</Text>
      </View>
      <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  text: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
