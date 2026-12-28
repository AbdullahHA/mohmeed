import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import DangerButton from '../DangerButton';
import PersonAvatar from '../PersonAvatar';
import { ChipRow, DateField, FieldLabel, FormChip, FormInput, SaveButton } from '../FormParts';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState, type EditResult } from '../../context/AppState';
import { Alert } from '../../lib/alert';
import { toIsoDate } from '../../lib/tripDates';
import type { TripMember } from '../../hooks/useTripMembers';
import type { ChecklistGroup, ChecklistItem, Trip } from '../../types';

type Props = {
  trip: Trip;
  /** Left out for a new one. */
  item?: ChecklistItem;
  groups: ChecklistGroup[];
  members: TripMember[];
  nameOf: (id: string) => string;
  onClose: () => void;
};

/** One of the trip's preparations: what it is, who does it and by when. */
export default function ChecklistItemSheet({ trip, item, groups, members, nameOf, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addChecklistItem, updateChecklistItem, removeChecklistItem } = useAppState();
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState<ChecklistGroup>('أخرى');
  // Someone who left the trip can't do it any more.
  const [assigneeId, setAssigneeId] = useState(members.some((m) => m.id === item?.assigneeId) ? item!.assigneeId : null);
  const people = trip.people ?? [];
  const [personId, setPersonId] = useState(item?.personId ?? null);
  const [dueDate, setDueDate] = useState(item?.dueDate ?? null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    // One answer in two fields: someone with an account, or without.
    const who = { assigneeId, ...(trip.people ? { personId } : null) };
    // Only what was changed: someone else may have edited the rest meanwhile.
    const change = item && {
      ...(assigneeId !== item.assigneeId || personId !== (item.personId ?? null) ? who : null),
      ...(dueDate !== item.dueDate ? { dueDate } : null),
    };
    if (change && Object.keys(change).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    const { error, gone }: EditResult =
      item && change
        ? await updateChecklistItem(trip.id, item.id, change)
        : {
            error: (await addChecklistItem(trip.id, { group, title: title.trim(), dueDate, ...who }))
              ? null
              : 'تأكد من الاتصال وحاول مرة ثانية.',
          };
    setSaving(false);
    if (!error) onClose();
    else Alert.alert(item ? 'ما انحفظ التعديل' : 'ما انحفظت الإضافة', error, gone ? [{ text: 'موافق', onPress: onClose }] : undefined);
  };

  const handleRemove = (task: ChecklistItem) => {
    Alert.alert('حذف هذه المهمة؟', `بيُحذف «${task.title}» من قائمة التجهيز عند الكل.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          onClose();
          removeChecklistItem(trip.id, task.id);
        },
      },
    ]);
  };

  const today = toIsoDate(new Date());

  return (
    <BottomSheet title={item?.title ?? 'مهمة جديدة'} onClose={onClose}>
      {!item ? (
        <>
          <FormInput accessibilityLabel="وش المهمة؟" placeholder="مثال: احجز الفندق" value={title} onChangeText={setTitle} maxLength={120} autoFocus />
          <ChipRow>
            {groups.map((g) => (
              <FormChip key={g} label={g} active={g === group} onPress={() => setGroup(g)} />
            ))}
          </ChipRow>
        </>
      ) : null}

      <FieldLabel>على مين؟</FieldLabel>
      <View style={styles.people}>
        {members.map((member) => {
          const selected = assigneeId === member.id;
          return (
            <TouchableOpacity
              key={member.id}
              style={[styles.person, selected && styles.active]}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => setAssigneeId(selected ? null : member.id)}
            >
              <PersonAvatar avatarUrl={member.avatarUrl} name={member.name} size={28} />
              <Text style={[styles.personName, selected && styles.activeText]} numberOfLines={1}>{nameOf(member.id)}</Text>
              {selected ? <Ionicons name="checkmark-circle" size={iconSize.md} color={colors.primaryInk} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {people.length > 0 ? (
        <>
          <FieldLabel>يخص مين؟</FieldLabel>
          <ChipRow>
            {people.map((person) => (
              <FormChip
                key={person.id}
                label={person.name}
                active={personId === person.id}
                onPress={() => setPersonId(personId === person.id ? null : person.id)}
              />
            ))}
          </ChipRow>
        </>
      ) : null}

      <FieldLabel>قبل متى؟</FieldLabel>
      <DateField label="قبل متى؟" value={dueDate} opensOn={trip.startDate > today ? trip.startDate : today} onChange={setDueDate} />
      {dueDate ? (
        <TouchableOpacity style={styles.clear} activeOpacity={0.7} accessibilityRole="button" onPress={() => setDueDate(null)}>
          <Text style={styles.clearText}>بدون تاريخ</Text>
        </TouchableOpacity>
      ) : null}

      <SaveButton label={item ? 'حفظ' : 'أضف'} saving={saving} disabled={!item && !title.trim()} onPress={handleSave} />
      {item ? <DangerButton label="حذف من التجهيز" icon="trash-outline" onPress={() => handleRemove(item)} /> : null}
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  people: { gap: spacing.sm },
  person: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  personName: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
  active: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  activeText: { color: colors.primaryInk, fontWeight: '700' },
  clear: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  clearText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
});
