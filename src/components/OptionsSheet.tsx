import React, { useMemo } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Text';
import { fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useSheetSides } from '../lib/columns';

export type Option = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  danger?: boolean;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  title: string;
  /** Top to bottom: the everyday ones first, the red ones last. */
  options: Option[];
  onClose: () => void;
};

/** iOS doesn't open a sheet while another one is still closing. */
const CLOSING_MS = Platform.OS === 'ios' ? 400 : 0;

/** What the ⋯ button opens: a row with an icon for each thing to do. */
export default function OptionsSheet({ visible, title, options, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.root, sides]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="إغلاق" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          <ScrollView style={styles.scroll} bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={styles.title}>{title}</Text>
            {options.map((option, i) => (
              <TouchableOpacity
                key={option.label}
                style={[styles.row, i > 0 && styles.rowLine]}
                activeOpacity={0.7}
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  setTimeout(option.onPress, CLOSING_MS);
                }}
              >
                <View style={[styles.icon, option.danger && { backgroundColor: colors.redSoft }]}>
                  <Ionicons name={option.icon} size={iconSize.md} color={option.danger ? colors.redDark : colors.primaryInk} />
                </View>
                <View style={styles.words}>
                  <Text style={[styles.label, option.danger && { color: colors.redDark }]}>{option.label}</Text>
                  {option.hint ? <Text style={styles.hint}>{option.hint}</Text> : null}
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: colors.overlay },
  sheet: {
    width: '100%',
    maxWidth: maxWidth.sheet,
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: radius.pill, backgroundColor: colors.border },
  scroll: { flexGrow: 0, flexShrink: 1 },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right', marginTop: spacing.md, marginBottom: spacing.xs },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  icon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, gap: 2 },
  label: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  hint: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
