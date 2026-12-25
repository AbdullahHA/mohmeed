import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useGuestProfileOffer } from '../hooks/useGuestProfileOffer';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { profileLink } from '../lib/shareLinks';

// The @username with a copy icon; tapping it copies the profile link.
export default function CopyProfileLink({ username, style }: { username: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const offerGuestProfile = useGuestProfileOffer();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(profileLink(username));
      setCopied(true);
      logEvent('profile_link_copied');
    } catch {
      Alert.alert('ما قدرنا ننسخ الرابط', 'حاول مرة ثانية.');
    }
  };
  const press = () => (username === profile?.username ? void offerGuestProfile(copy) : void copy());

  return (
    <TouchableOpacity
      style={[styles.row, style]}
      activeOpacity={0.6}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="نسخ رابط الملف"
      onPress={press}
    >
      <Text style={styles.username}>@{username}</Text>
      <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={iconSize.xs} color={copied ? colors.successDark : colors.textMuted} />
      {copied ? <Text style={styles.done}>تم نسخ الرابط</Text> : null}
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
    username: { color: colors.textMuted, fontSize: fontSize.body },
    done: { color: colors.successDark, fontSize: fontSize.small, fontWeight: '700' },
  });
