import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { fontSize, iconSize, spacing } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { duration } from '../../lib/arabicCount';
import { useLiveLocation } from '../../lib/liveLocation';
import { useShareStatus } from '../../lib/liveShareWatch';
import type { RootStackParamList } from '../../navigation/types';

type Props = {
  location: { channel: string; expiresAtMs: number };
  /** The other person in the chat, whoever is sharing. */
  friendId: string;
  mine: boolean;
  onLongPress: () => void;
};

/** A live location in the chat: one's own opens the page that stops it, a
 * friend's opens where they are. */
export default function LiveLocationMessage({ location, friendId, mine, onLongPress }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const { share } = useLiveLocation();
  const { channel, expiresAtMs } = location;
  const sendingHere = mine && share?.channel === channel;
  const { status } = useShareStatus(channel, expiresAtMs, !sendingHere);

  // For the time left.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sendingHere) return;
    const timer = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, [sendingHere]);

  let label = 'انتهت المشاركة';
  let open: (() => void) | undefined;
  if (sendingHere) {
    label = `تشارك موقعك · باقي ${duration(Math.max(1, Math.round((expiresAtMs - Date.now()) / 60000)))}`;
    open = () => navigation.navigate('LocationShare', { friendId });
  } else if (mine) {
    // Closing the app ends it, so only a phone that is still sending says otherwise.
    if (status === 'live') label = 'تشارك موقعك من جهاز ثاني';
  } else if (status !== 'ended') {
    label = status === 'quiet' ? 'الموقع ما يوصل الحين' : 'موقع مباشر · اضغط للتتبع';
    open = () => navigation.navigate('LocationView', { channel, friendId, expiresAtMs });
  }

  const color = mine ? colors.textOnPrimary : colors.text;
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={open ? 0.7 : 1}
      accessibilityRole={open ? 'button' : undefined}
      onLongPress={onLongPress}
      onPress={open}
    >
      <Ionicons name={open ? 'location' : 'location-outline'} size={iconSize.sm} color={mine ? colors.textOnPrimary : colors.primaryInk} />
      <Text style={[styles.text, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 36, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  text: { fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 22 },
});
