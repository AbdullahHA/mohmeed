import React, { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../Text';
import DangerButton from '../DangerButton';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { Alert } from '../../lib/alert';
import { PERSON_KIND_LABELS } from '../../lib/tripPeople';
import type { Trip, TripNeed, TripPerson, TripPersonKind } from '../../types';

const KINDS: TripPersonKind[] = ['child', 'senior', 'adult'];

/** Adds someone without an account to a trip, or changes or removes them. */
export default function TripPersonSheet({ trip, person, onClose }: { trip: Trip; person: TripPerson | null; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { saveTripPerson, removeTripPerson } = useAppState();
  const [name, setName] = useState(person?.name ?? '');
  const [kind, setKind] = useState<TripPersonKind>(person?.kind ?? 'child');
  const [under5, setUnder5] = useState(person?.needs.includes('kids_under_5') ?? false);
  const [wheelchair, setWheelchair] = useState(person?.needs.includes('wheelchair') ?? false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) {
      Alert.alert('ناقص', 'اكتب الاسم.');
      return;
    }
    const needs: TripNeed[] = [];
    if (kind === 'child' && under5) needs.push('kids_under_5');
    if (kind === 'senior') needs.push('elderly');
    if (wheelchair) needs.push('wheelchair');
    setBusy(true);
    const { error } = await saveTripPerson(trip.id, { id: person?.id, name: name.trim(), kind, needs });
    setBusy(false);
    if (error) Alert.alert('ما انحفظ', `${error}.`);
    else onClose();
  };

  const confirmRemove = () => {
    if (!person) return;
    const inExpenses =
      trip.budgetItems.some((item) => item.paidBy === person.id || item.splitBetween.includes(person.id)) ||
      (trip.settlements ?? []).some((s) => s.fromId === person.id || s.toId === person.id);
    Alert.alert(
      `حذف ${person.name} من الرحلة؟`,
      inExpenses ? 'المصاريف تبقى مثل ما هي، ونصيبه فيها يصير باسم «عضو سابق» وما ينحسب على اللي أضافه.' : 'تقدر تضيفه مرة ثانية متى ما تبي.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            const { error } = await removeTripPerson(trip.id, person);
            setBusy(false);
            if (error) Alert.alert('صار خطأ', error);
            else onClose();
          },
        },
      ]
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <ScrollView
            contentContainerStyle={[styles.body, { paddingBottom: spacing.lg + insets.bottom }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.title}>{person ? 'تعديل' : 'أضف شخص بدون حساب'}</Text>
            <TextInput
              style={styles.input}
              placeholder="الاسم، مثال: الوالدة"
              placeholderTextColor={colors.textFaint}
              value={name}
              onChangeText={setName}
              textAlign="right"
              maxLength={40}
            />
            <View style={styles.kinds}>
              {KINDS.map((key) => {
                const selected = key === kind;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.kind, selected && styles.active]}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setKind(key)}
                  >
                    <Text style={[styles.kindText, selected && styles.activeText]}>{PERSON_KIND_LABELS[key]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {kind === 'child' ? <Check label="عمره أقل من 5 سنوات" checked={under5} onPress={() => setUnder5((on) => !on)} /> : null}
            <Check label="يحتاج كرسي متحرك" checked={wheelchair} onPress={() => setWheelchair((on) => !on)} />
            <Text style={styles.note}>
              نحفظ الاسم وهذي الخيارات بس، ويشوفها أعضاء الرحلة. ولو دخل في المصاريف، نصيبه ينحسب على اللي أضافه.
            </Text>
            <TouchableOpacity style={[styles.save, busy && styles.disabled]} activeOpacity={0.85} accessibilityRole="button" disabled={busy} onPress={save}>
              {busy ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Text style={styles.saveText}>{person ? 'حفظ' : 'أضف'}</Text>}
            </TouchableOpacity>
            {person ? <DangerButton label="حذف من الرحلة" icon="trash-outline" disabled={busy} onPress={confirmRemove} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Check({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.check} activeOpacity={0.8} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onPress}>
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={iconSize.lg} color={checked ? colors.primaryInk : colors.textMuted} />
      <Text style={styles.checkText}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: {
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  body: { padding: spacing.gutter, paddingTop: spacing.xl, gap: spacing.md },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontSize: fontSize.subtitle,
  },
  kinds: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  kind: {
    flexGrow: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  kindText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  active: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  activeText: { color: colors.primaryInk, fontWeight: '700' },
  check: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  checkText: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: fontSize.small, lineHeight: 18, textAlign: 'right' },
  save: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, backgroundColor: colors.primary },
  saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
