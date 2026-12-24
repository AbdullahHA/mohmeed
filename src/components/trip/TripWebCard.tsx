import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { Alert } from '../../lib/alert';
import { logEvent } from '../../lib/analytics';
import { tripWebLink } from '../../lib/shareLinks';
import type { Trip } from '../../types';

/** The trip's page in the browser: the organizer opens it, everyone may send its link. */
export default function TripWebCard({ trip, canSwitch }: { trip: Trip; canSwitch: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { setTripWebOpen } = useAppState();
  const [saving, setSaving] = useState<boolean | null>(null);

  // Undefined before the database has the page (0095).
  if (trip.webOpen === undefined || (!canSwitch && !trip.webOpen)) return null;

  const change = async (open: boolean) => {
    if (saving !== null) return;
    setSaving(open);
    const { error } = await setTripWebOpen(trip.id, open);
    setSaving(null);
    if (error) Alert.alert(open ? 'ما انفتحت الصفحة' : 'ما انقفلت الصفحة', `${error}.`);
  };

  const sendLink = () => {
    logEvent('trip_shared', { tripId: trip.id, to: 'browser' });
    Share.share({ message: `رحلة «${trip.title}» تنفتح في المتصفح، بدون تطبيق ولا حساب:\n${tripWebLink(trip.shareCode)}` }).catch(() => {});
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="globe-outline" size={iconSize.lg} color={colors.primaryInk} />
        <Text style={styles.title}>{canSwitch ? 'افتح الرحلة في المتصفح' : 'الرحلة تنفتح في المتصفح'}</Text>
        {canSwitch ? (
          <Switch
            value={saving ?? trip.webOpen}
            onValueChange={change}
            disabled={saving !== null}
            trackColor={{ false: colors.border, true: colors.primary }}
            accessibilityLabel="افتح الرحلة في المتصفح"
          />
        ) : null}
      </View>
      <Text style={styles.text}>
        للي ما عنده التطبيق. يشوف اسم الرحلة وموعدها وجدولها والأسماء الأولى للأعضاء، ويصوّت على الموعد. ما يشوف المحادثة ولا المستندات، ومن المصاريف
        يشوف نصيبه بس.
      </Text>
      {trip.webOpen ? (
        <TouchableOpacity style={styles.button} activeOpacity={0.85} accessibilityRole="button" onPress={sendLink}>
          <Ionicons name="share-outline" size={iconSize.md} color={colors.textOnSoft} />
          <Text style={styles.buttonText}>أرسل رابط المتصفح</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, minHeight: 40 },
  title: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  text: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 21, textAlign: 'right' },
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  buttonText: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
});
