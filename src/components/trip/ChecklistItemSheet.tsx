import React, { useState, useMemo } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../Text';
import DangerButton from '../DangerButton';
import PersonAvatar from '../PersonAvatar';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { Alert } from '../../lib/alert';
import { formatTripDate, parseIsoDate, toIsoDate } from '../../lib/tripDates';
import type { TripMember } from '../../hooks/useTripMembers';
import type { ChecklistItem, Trip } from '../../types';

type Props = {
  trip: Trip;
  item: ChecklistItem;
  members: TripMember[];
  nameOf: (id: string) => string;
  onClose: () => void;
};

/** Who does one of the trip's preparations, by when, and deleting it. */
export default function ChecklistItemSheet({ trip, item, members, nameOf, onClose }: Props) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { updateChecklistItem, removeChecklistItem } = useAppState();
  // Someone who left the trip can't do it any more.
  const [assigneeId, setAssigneeId] = useState(members.some((m) => m.id === item.assigneeId) ? item.assigneeId : null);
  const people = trip.people ?? [];
  const [personId, setPersonId] = useState(item.personId ?? null);
  const [dueDate, setDueDate] = useState(item.dueDate);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    const saved = await updateChecklistItem(trip.id, item.id, { assigneeId, dueDate, ...(trip.people ? { personId } : null) });
    setSaving(false);
    if (saved) onClose();
    else Alert.alert('ما انحفظ التعديل', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const handleRemove = () => {
    Alert.alert('حذف هذه المهمة؟', `بيُحذف "${item.title}" من قائمة التجهيز لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          onClose();
          removeChecklistItem(trip.id, item.id);
        },
      },
    ]);
  };

  const defaultDate = () => {
    const today = new Date();
    const start = parseIsoDate(trip.startDate);
    return start && start > today ? start : today;
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="إغلاق">
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <ScrollView contentContainerStyle={[styles.body, { paddingBottom: spacing.lg + insets.bottom }]} showsVerticalScrollIndicator={false}>
            <Text style={styles.title}>{item.title}</Text>

            <Text style={styles.label}>على مين؟</Text>
            <View style={styles.people}>
              {members.map((member) => {
                const selected = assigneeId === member.id;
                return (
                  <TouchableOpacity
                    key={member.id}
                    style={[styles.person, selected && styles.active]}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setAssigneeId(selected ? null : member.id)}
                  >
                    <PersonAvatar avatarUrl={member.avatarUrl} size={28} />
                    <Text style={[styles.personName, selected && styles.activeText]} numberOfLines={1}>{nameOf(member.id)}</Text>
                    {selected ? <Ionicons name="checkmark-circle" size={iconSize.md} color={colors.primaryInk} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>

            {people.length > 0 ? (
              <>
                <Text style={styles.label}>يخص مين؟</Text>
                <View style={styles.chips}>
                  {people.map((person) => {
                    const selected = personId === person.id;
                    return (
                      <TouchableOpacity
                        key={person.id}
                        style={[styles.chip, selected && styles.active]}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setPersonId(selected ? null : person.id)}
                      >
                        <Text style={[styles.dateText, selected && styles.activeText]}>{person.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : null}

            <Text style={styles.label}>قبل متى؟</Text>
            <View style={styles.dateRow}>
              <TouchableOpacity
                style={[styles.date, dueDate && styles.active]}
                activeOpacity={0.8}
                accessibilityRole="button"
                onPress={() => {
                  if (!dueDate) setDueDate(toIsoDate(defaultDate()));
                  setPicking((open) => !open);
                }}
              >
                <Ionicons name="calendar-outline" size={iconSize.sm} color={dueDate ? colors.primaryInk : colors.text} />
                <Text style={[styles.dateText, dueDate && styles.activeText]}>{dueDate ? formatTripDate(dueDate) : 'حدد تاريخ'}</Text>
              </TouchableOpacity>
              {dueDate ? (
                <TouchableOpacity
                  style={styles.clear}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  onPress={() => {
                    setDueDate(null);
                    setPicking(false);
                  }}
                >
                  <Text style={styles.clearText}>بدون تاريخ</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {picking ? (
              <DateTimePicker
                value={parseIsoDate(dueDate) ?? defaultDate()}
                mode="date"
                display={Platform.OS === 'ios' ? 'inline' : 'default'}
                locale="ar"
                themeVariant={scheme}
                onChange={(_event, next) => {
                  if (Platform.OS === 'android') setPicking(false);
                  if (next) setDueDate(toIsoDate(next));
                }}
              />
            ) : null}

            <TouchableOpacity
              style={[styles.save, saving && styles.disabled]}
              activeOpacity={0.85}
              accessibilityRole="button"
              disabled={saving}
              onPress={handleSave}
            >
              <Text style={styles.saveText}>{saving ? 'جاري الحفظ...' : 'حفظ'}</Text>
            </TouchableOpacity>
            <DangerButton label="حذف من التجهيز" icon="trash-outline" onPress={handleRemove} />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  body: { padding: spacing.gutter, paddingTop: spacing.xl, gap: spacing.md },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  label: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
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
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dateRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  date: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  dateText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  clear: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md },
  clearText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  save: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
