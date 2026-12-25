import React from 'react';
import { TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { iconSize } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

/** The three dots next to something another person wrote: report or block. */
export default function ReportButton({ onPress, color }: { onPress: () => void; color?: string }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} hitSlop={14} accessibilityRole="button" accessibilityLabel="إبلاغ أو حظر">
      <Ionicons name="ellipsis-horizontal" size={iconSize.sm} color={color ?? colors.textFaint} />
    </TouchableOpacity>
  );
}
