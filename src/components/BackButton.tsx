import React from 'react';
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { iconSize, radius } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

export const HEADER_BUTTON_SIZE = 44;

type Variant = 'plain' | 'overlay';

type HeaderButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  /** `overlay` sits on a photo or on the navy header; `plain` on the page. */
  variant?: Variant;
  color?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

/** Any icon button in a screen header: a 44pt circle. */
export function HeaderButton({ icon, label, onPress, variant = 'plain', color, size = iconSize.md, style }: HeaderButtonProps) {
  const { colors } = useTheme();
  const surface =
    variant === 'overlay'
      ? { backgroundColor: colors.overlay }
      : { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border };
  return (
    <TouchableOpacity
      style={[styles.button, surface, style]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
    >
      <Ionicons name={icon} size={size} color={color ?? (variant === 'overlay' ? '#fff' : colors.text)} />
    </TouchableOpacity>
  );
}

type BackButtonProps = {
  onPress: () => void;
  variant?: Variant;
  /** `close` is only for a panel over the current screen, never a whole page. */
  icon?: 'back' | 'close';
  style?: StyleProp<ViewStyle>;
};

/**
 * The one way back out of a screen: on the right, with an arrow pointing right
 * because the app reads right to left.
 */
export default function BackButton({ icon = 'back', ...rest }: BackButtonProps) {
  return (
    <HeaderButton
      {...rest}
      icon={icon === 'close' ? 'close' : 'chevron-forward'}
      label={icon === 'close' ? 'إغلاق' : 'رجوع'}
      size={iconSize.lg}
    />
  );
}

/** Balances the back button so a header title stays in the middle. */
export function HeaderSpacer() {
  return <View style={styles.spacer} />;
}

const styles = StyleSheet.create({
  button: {
    width: HEADER_BUTTON_SIZE,
    height: HEADER_BUTTON_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: { width: HEADER_BUTTON_SIZE },
});
