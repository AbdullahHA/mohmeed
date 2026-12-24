import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import RtlScrollRow from '../RtlScrollRow';
import SlotPicker, { SLOT_LABELS } from '../SlotPicker';
import { tripDateRange, WEEKDAY_SHORT } from '../DayPicker';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { Alert } from '../../lib/alert';
import { formatClock, itemTimeLabel, slotForTime, sortByTime } from '../../lib/itineraryTime';
import { toIsoDate } from '../../lib/tripDates';
import type { ItineraryItem, ItinerarySlot, Trip } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Props = {
  trip: Trip;
  canEdit: boolean;
  isOwner: boolean;
  nameOf: (id: string) => string;
  onSetDates: () => void;
};

/** Items with no day, or left on a day the trip no longer has. */
const NO_DAY = 'none';

function defaultTime(): Date {
  const date = new Date();
  date.setHours(10, 0, 0, 0);
  return date;
}

/** The trip day by day, opened on today while the trip is on. */
export default function TripScheduleTab({ trip, canEdit, isOwner, nameOf, onSetDates }: Props) {
  const navigation = useNavigation<Nav>();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addItineraryItem, removeItineraryItem } = useAppState();

  const today = toIsoDate(new Date());
  const days = useMemo(
    () => tripDateRange(trip.startDate, trip.endDate).map((date) => ({ iso: toIsoDate(date), date })),
    [trip.startDate, trip.endDate],
  );
  const isos = days.map((d) => d.iso);
  const withoutDay = trip.itinerary.filter((i) => !i.itemDate || !isos.includes(i.itemDate));

  const [picked, setPicked] = useState<string | null>(null);
  const isPickable = picked && (picked === NO_DAY ? withoutDay.length > 0 : isos.includes(picked));
  const selected = isPickable ? picked : isos.includes(today) ? today : isos[0] ?? NO_DAY;

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [slot, setSlot] = useState<ItinerarySlot | null>(null);
  const [time, setTime] = useState<Date | null>(null);
  const [pickingTime, setPickingTime] = useState(false);
  const [saving, setSaving] = useState(false);

  const shown = sortByTime(selected === NO_DAY ? withoutDay : trip.itinerary.filter((i) => i.itemDate === selected));

  const handleAdd = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    const itemDate = selected === NO_DAY ? null : selected;
    const saved = await addItineraryItem(trip.id, {
      day: itemDate ?? 'غير محدد',
      time: time ? formatClock(time) : slot ? SLOT_LABELS[slot] : '—',
      title: title.trim(),
      itemDate,
      slot: time ? slotForTime(time) : slot,
      placeId: null,
      kind: 'place',
    });
    setSaving(false);
    if (!saved) {
      // What was typed stays, to try again.
      Alert.alert('ما انحفظت الإضافة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setTitle('');
    setSlot(null);
    setTime(null);
    setPickingTime(false);
    setAdding(false);
  };

  const confirmRemove = (item: ItineraryItem) => {
    Alert.alert('حذف من الجدول؟', `بيُحذف "${item.title}" من الجدول لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeItineraryItem(trip.id, item.id) },
    ]);
  };

  return (
    <View>
      {days.length > 0 ? (
        <View style={styles.daysRow}>
          <View style={styles.flex}>
            <RtlScrollRow contentContainerStyle={styles.days}>
              {days.map(({ iso, date }) => (
                <DayChip
                  key={iso}
                  label={iso === today ? `اليوم ${date.getDate()}` : `${WEEKDAY_SHORT[date.getDay()]} ${date.getDate()}`}
                  active={selected === iso}
                  onPress={() => setPicked(iso)}
                />
              ))}
              {withoutDay.length > 0 ? (
                <DayChip label={`بدون يوم (${withoutDay.length})`} active={selected === NO_DAY} onPress={() => setPicked(NO_DAY)} />
              ) : null}
            </RtlScrollRow>
          </View>
          <TouchableOpacity
            style={styles.mapButton}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="الخريطة"
            onPress={() => navigation.navigate('DayMap', { tripId: trip.id, day: selected === NO_DAY ? undefined : selected })}
          >
            <Ionicons name="map-outline" size={iconSize.md} color={colors.primaryInk} />
          </TouchableOpacity>
        </View>
      ) : trip.datesMode === 'vote' ? (
        <Banner text="الشلة لسا تصوّت على التواريخ. اضغط هنا وشارك" onPress={() => navigation.navigate('TripDatesVote', { tripId: trip.id })} />
      ) : isOwner ? (
        <Banner text="حدد تواريخ الرحلة عشان نرتب لك الجدول بالأيام" onPress={onSetDates} />
      ) : (
        <Banner text="ما تحددت تواريخ الرحلة بعد، يحددها اللي أنشأها" />
      )}

      <View style={styles.card}>
        {shown.length === 0 ? (
          <Text style={styles.empty}>{days.length > 0 ? 'ما فيه شي بالجدول لهذا اليوم بعد' : 'ما فيه شي بالجدول بعد'}</Text>
        ) : (
          shown.map((item, index) => {
            const when = itemTimeLabel(item);
            const { placeId } = item;
            return (
              <View key={item.id} style={[styles.item, index > 0 && styles.itemBorder]}>
                <Text style={[styles.when, !when && styles.whenEmpty]} maxFontSizeMultiplier={1.4}>{when ?? '—'}</Text>
                <TouchableOpacity
                  style={styles.flex}
                  activeOpacity={0.7}
                  disabled={!placeId}
                  onPress={() => placeId && navigation.navigate('PlaceDetail', { placeId })}
                >
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  {item.addedBy ? <Text style={styles.itemMeta}>أضافه {nameOf(item.addedBy)}</Text> : null}
                </TouchableOpacity>
                {canEdit ? (
                  <TouchableOpacity
                    style={styles.removeButton}
                    activeOpacity={0.7}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`حذف ${item.title}`}
                    onPress={() => confirmRemove(item)}
                  >
                    <Ionicons name="close" size={iconSize.sm} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}
      </View>

      {!canEdit ? null : !adding ? (
        <TouchableOpacity style={styles.openAdd} activeOpacity={0.8} accessibilityRole="button" onPress={() => setAdding(true)}>
          <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.openAddText}>أضف للجدول</Text>
        </TouchableOpacity>
      ) : (
        <View style={[styles.card, styles.form]}>
          <TextInput
            style={styles.input}
            placeholder="مثال: غداء بمطعم محلي"
            placeholderTextColor={colors.textFaint}
            value={title}
            onChangeText={setTitle}
            textAlign="right"
            maxLength={120}
            autoFocus
          />
          <View style={styles.slotRow}>
            <SlotPicker
              value={time ? null : slot}
              onChange={(next) => {
                setSlot(next);
                setTime(null);
                setPickingTime(false);
              }}
            />
          </View>
          <TouchableOpacity
            style={[styles.timeButton, time && styles.timeButtonActive]}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => {
              if (!time) setTime(defaultTime());
              setPickingTime((open) => !open);
            }}
          >
            <Ionicons name="time-outline" size={iconSize.sm} color={time ? colors.primaryInk : colors.text} />
            <Text style={[styles.timeText, time && styles.timeTextActive]}>{time ? formatClock(time) : 'أو حدد الساعة'}</Text>
          </TouchableOpacity>
          {pickingTime ? (
            <DateTimePicker
              value={time ?? defaultTime()}
              mode="time"
              minuteInterval={5}
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              locale="ar"
              themeVariant={scheme}
              onChange={(_event, next) => {
                if (Platform.OS === 'android') setPickingTime(false);
                if (next) setTime(next);
              }}
            />
          ) : null}
          <View style={styles.formButtons}>
            <TouchableOpacity
              style={[styles.save, (!title.trim() || saving) && styles.disabled]}
              activeOpacity={0.85}
              accessibilityRole="button"
              disabled={!title.trim() || saving}
              onPress={handleAdd}
            >
              {saving ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Text style={styles.saveText}>أضف</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancel} activeOpacity={0.8} accessibilityRole="button" onPress={() => setAdding(false)}>
              <Text style={styles.cancelText}>إلغاء</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

function DayChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={[styles.day, active && styles.dayActive]}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
    >
      <Text style={[styles.dayText, active && styles.dayTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Banner({ text, onPress }: { text: string; onPress?: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.banner} activeOpacity={0.8} disabled={!onPress} onPress={onPress}>
      <Ionicons name="calendar-outline" size={iconSize.sm} color={colors.textOnSoft} />
      <Text style={styles.bannerText}>{text}</Text>
      {onPress ? <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textOnSoft} /> : null}
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  daysRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  days: { flexDirection: 'row-reverse', gap: spacing.sm },
  day: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dayActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  dayText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  dayTextActive: { color: colors.primaryInk, fontWeight: '700' },
  mapButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  bannerText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingHorizontal: spacing.md,
  },
  empty: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.xl },
  item: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, minHeight: 56, paddingVertical: spacing.sm },
  itemBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  when: { minWidth: 58, color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  whenEmpty: { color: colors.textFaint },
  itemTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
  itemMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  removeButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  openAdd: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  openAddText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  form: { marginTop: spacing.md, paddingVertical: spacing.md, gap: spacing.sm },
  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontSize: fontSize.subtitle,
  },
  slotRow: { flexDirection: 'row-reverse' },
  timeButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 44,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  timeButtonActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  timeText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  timeTextActive: { color: colors.primaryInk, fontWeight: '700' },
  formButtons: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.xs },
  save: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  cancelText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
});
