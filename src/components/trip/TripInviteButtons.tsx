import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { logEvent } from '../../lib/analytics';
import { tripInviteLink } from '../../lib/shareLinks';
import { formatTripDateRange, tripPhase } from '../../lib/tripDates';
import type { Trip } from '../../types';

function inviteMessage(trip: Trip): string {
  const dates = tripPhase(trip) === 'undated' ? '' : `\n${formatTripDateRange(trip.startDate, trip.endDate)}`;
  return `تعال معنا في «${trip.title}»${dates}\n\nافتح الرابط وانضم:\n${tripInviteLink(trip.shareCode)}\n\nأو اكتب الرمز في التطبيق: ${trip.shareCode}`;
}

/** Opens WhatsApp with the invite written. */
export async function sendTripInvite(trip: Trip) {
  logEvent('trip_shared', { tripId: trip.id, to: 'whatsapp' });
  const message = inviteMessage(trip);
  try {
    await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(message)}`);
  } catch {
    // No WhatsApp on this phone: any other app will do.
    await Share.share({ message }).catch(() => {});
  }
}

/** The two ways to call people to a trip: WhatsApp, or copying the link. */
export default function TripInviteButtons({ trip }: { trip: Trip }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copyLink = async () => {
    logEvent('trip_shared', { tripId: trip.id, to: 'copy' });
    await Clipboard.setStringAsync(tripInviteLink(trip.shareCode));
    setCopied(true);
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity style={[styles.button, styles.whatsapp]} activeOpacity={0.85} accessibilityRole="button" onPress={() => void sendTripInvite(trip)}>
        <Ionicons name="logo-whatsapp" size={iconSize.md} color="#fff" />
        <Text style={[styles.label, styles.whatsappLabel]}>أرسل الدعوة لقروب الواتساب</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.button, styles.copy]} activeOpacity={0.85} accessibilityRole="button" onPress={copyLink}>
        <Ionicons name={copied ? 'checkmark' : 'link-outline'} size={iconSize.md} color={copied ? colors.successDark : colors.text} />
        <Text style={[styles.label, copied && { color: colors.successDark }]}>{copied ? 'تم نسخ الرابط' : 'انسخ رابط الدعوة'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { gap: spacing.sm },
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
  },
  // One green in both modes: white text can't be read on the dark mode green.
  whatsapp: { backgroundColor: '#13744a' },
  whatsappLabel: { color: '#fff' },
  copy: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
});
