import React, { useMemo } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import BottomSheet from './BottomSheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

export type MenuItem = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  detail?: string;
  /** Leaves or removes something. */
  danger?: boolean;
  onPress: () => void;
};

type Props = { title: string; subtitle?: string; items: MenuItem[]; onClose: () => void };

/** What the ⋯ button opens. */
export default function MenuSheet({ title, subtitle, items, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const choose = (item: MenuItem) => {
    onClose();
    // iPhone can't open a sheet while another is closing.
    setTimeout(item.onPress, Platform.OS === 'ios' ? 400 : 0);
  };
  return (
    <BottomSheet title={title} subtitle={subtitle} onClose={onClose}>
      <View>
        {items.map((item, index) => (
          <TouchableOpacity
            key={item.label}
            style={[styles.row, index > 0 && styles.border]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={item.detail ? `${item.label}، ${item.detail}` : item.label}
            onPress={() => choose(item)}
          >
            <View style={[styles.icon, item.danger && styles.iconDanger]}>
              <Ionicons name={item.icon} size={iconSize.md} color={item.danger ? colors.redDark : colors.primaryInk} />
            </View>
            <View style={styles.text}>
              <Text style={[styles.label, item.danger && styles.labelDanger]}>{item.label}</Text>
              {item.detail ? <Text style={styles.detail}>{item.detail}</Text> : null}
            </View>
            <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} />
          </TouchableOpacity>
        ))}
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm },
  border: { borderTopWidth: 1, borderTopColor: colors.border },
  icon: { width: 40, height: 40, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  iconDanger: { backgroundColor: colors.redSoft },
  text: { flex: 1 },
  label: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
  labelDanger: { color: colors.redDark },
  detail: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
