import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import DangerButton from '../DangerButton';
import { ChipRow, FormChip, FormInput, SaveButton } from '../FormParts';
import { fontSize, iconSize, spacing, type ThemeColors } from '../../theme/colors';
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
            if (error) Alert.alert('ما انحذف', error);
            else onClose();
          },
        },
      ]
    );
  };

  return (
    <BottomSheet title={person ? 'تعديل' : 'أضف شخص بدون حساب'} onClose={onClose}>
      <FormInput accessibilityLabel="الاسم" placeholder="الاسم، مثال: الوالدة" value={name} onChangeText={setName} maxLength={40} />
      <ChipRow>
        {KINDS.map((key) => (
          <FormChip key={key} label={PERSON_KIND_LABELS[key]} active={key === kind} onPress={() => setKind(key)} />
        ))}
      </ChipRow>
      {kind === 'child' ? <Check label="عمره أقل من 5 سنوات" checked={under5} onPress={() => setUnder5((on) => !on)} /> : null}
      <Check label="يحتاج كرسي متحرك" checked={wheelchair} onPress={() => setWheelchair((on) => !on)} />
      <Text style={styles.note}>
        نحفظ الاسم وهذي الخيارات بس، ويشوفها أعضاء الرحلة. ولو دخل في المصاريف، نصيبه ينحسب على اللي أضافه.
      </Text>
      <SaveButton label={person ? 'حفظ' : 'أضف'} saving={busy} onPress={save} />
      {person ? <DangerButton label="حذف من الرحلة" icon="trash-outline" disabled={busy} onPress={confirmRemove} /> : null}
    </BottomSheet>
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
  check: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  checkText: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: fontSize.small, lineHeight: 18, textAlign: 'right' },
});
