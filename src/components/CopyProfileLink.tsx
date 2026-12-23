import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { profileLink } from '../lib/shareLinks';

export default function CopyProfileLink({ username, style }: { username: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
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

  return (
    <TouchableOpacity
      style={[styles.button, copied && styles.buttonDone, style]}
      activeOpacity={0.8}
      hitSlop={8}
      accessibilityRole="button"
      onPress={copy}
    >
      <Ionicons name={copied ? 'checkmark' : 'link-outline'} size={iconSize.xs} color={copied ? colors.successDark : colors.primaryInk} />
      <Text style={[styles.text, copied && styles.textDone]}>{copied ? 'تم نسخ الرابط' : 'نسخ رابط الملف'}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    button: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.primarySoft,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
    },
    buttonDone: { backgroundColor: colors.successSoft },
    text: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700' },
    textDone: { color: colors.successDark },
  });
