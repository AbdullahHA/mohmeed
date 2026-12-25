import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { hasAlerts, type PersonAlerts } from '../lib/personAlerts';

const ROWS: { key: keyof PersonAlerts; icon: keyof typeof Ionicons.glyphMap; label: string; hint: string }[] = [
  { key: 'posts', icon: 'image-outline', label: 'مدونة جديدة', hint: 'صورة أو تجربة ينشرها' },
  { key: 'trips', icon: 'map-outline', label: 'رحلة منشورة', hint: 'جدول رحلة تقدر تنسخه' },
  { key: 'visits', icon: 'location-outline', label: 'ختم جديد', hint: 'لما يضيف مدينة لجواز رحلاته' },
];

type Props = {
  visible: boolean;
  name: string;
  alerts: PersonAlerts;
  /** Their cities are private, so there is no telling when they add one. */
  visitsHidden?: boolean;
  onClose: () => void;
  onSave: (alerts: PersonAlerts) => Promise<void>;
};

/** Opened by the bell on someone's profile: what to be told about them. */
export default function PersonAlertsSheet({ visible, name, alerts, visitsHidden, onClose, onSave }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(alerts);
  const [saving, setSaving] = useState(false);

  // The first time, the two everyday ones are already on: one tap on save is enough.
  useEffect(() => {
    if (visible) setDraft(hasAlerts(alerts) ? alerts : { posts: true, trips: true, visits: false });
  }, [visible, alerts]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    await onSave(draft);
    setSaving(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md }]} accessibilityViewIsModal>
          <ScrollView style={styles.scroll} bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={styles.title}>نبهني عن {name}</Text>
            <Text style={styles.subtitle}>اختر وش يوصلك إشعار عنه.</Text>
            {ROWS.filter((row) => !(visitsHidden && row.key === 'visits')).map((row, i) => (
              <View key={row.key} style={[styles.row, i > 0 && styles.rowLine]}>
                <View style={styles.icon}>
                  <Ionicons name={row.icon} size={iconSize.md} color={colors.primaryInk} />
                </View>
                <View style={styles.words}>
                  <Text style={styles.label}>{row.label}</Text>
                  <Text style={styles.hint}>{row.hint}</Text>
                </View>
                <Switch
                  value={draft[row.key]}
                  onValueChange={(on) => setDraft((d) => ({ ...d, [row.key]: on }))}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  accessibilityLabel={row.label}
                />
              </View>
            ))}
          </ScrollView>
          <TouchableOpacity style={styles.save} activeOpacity={0.85} accessibilityRole="button" disabled={saving} onPress={save}>
            {saving ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.saveText}>حفظ</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: colors.overlay },
    sheet: {
      width: '100%',
      maxWidth: 520,
      maxHeight: '85%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      paddingTop: spacing.xl,
      paddingHorizontal: spacing.xl,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
    subtitle: { color: colors.textMuted, fontSize: fontSize.subtitle, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.md },
    row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
    rowLine: { borderTopWidth: 1, borderTopColor: colors.border },
    icon: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    words: { flex: 1, gap: 2 },
    label: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
    hint: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
    save: {
      marginTop: spacing.lg,
      minHeight: 50,
      paddingVertical: spacing.sm,
      borderRadius: radius.button,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveText: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  });
