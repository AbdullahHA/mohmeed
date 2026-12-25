import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { communityLink } from '../lib/shareLinks';

export default function CopyCommunityLink({ communityId, style }: { communityId: string; style?: StyleProp<ViewStyle> }) {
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
      await Clipboard.setStringAsync(communityLink(communityId));
      setCopied(true);
      logEvent('community_link_copied');
    } catch {
      Alert.alert('ما قدرنا ننسخ الرابط', 'حاول مرة ثانية.');
    }
  };

  return (
    <TouchableOpacity style={[styles.button, style]} activeOpacity={0.8} hitSlop={6} accessibilityRole="button" onPress={copy}>
      <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={iconSize.sm} color={copied ? colors.successDark : colors.primaryInk} />
      <Text style={[styles.text, copied && { color: colors.successDark }]}>{copied ? 'تم نسخ الرابط' : 'نسخ رابط المجموعة'}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    button: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      minHeight: 44,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    text: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  });
