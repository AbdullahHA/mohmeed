import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import { FieldLabel, FormInput, PickerField, SaveButton } from '../FormParts';
import DangerButton from '../DangerButton';
import RtlScrollRow from '../RtlScrollRow';
import SlotPicker from '../SlotPicker';
import { tripDateRange, WEEKDAY_SHORT } from '../DayPicker';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState, type EditResult } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { Alert } from '../../lib/alert';
import { formatClock, itemTimeLabel, parseClock, slotForTime, sortByTime } from '../../lib/itineraryTime';
import { itemDayName, planLength, toIsoDate } from '../../lib/tripDates';
import type { ItineraryItem, ItineraryItemChange, ItinerarySlot, Trip } from '../../types';
import type { RootStackParamList } from '../../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Props = {
  trip: Trip;
  /** The day asked for. A new object asks again, even for the same day. */
  openOn: { day?: string };
  canEdit: boolean;
  isOwner: boolean;
  nameOf: (id: string) => string;
  onSetDates: () => void;
};

/** Items with no day, or left on a day the trip no longer has. */
const NO_DAY = 'none';

/** A day of the trip: a date, or its number while the trip has no dates. */
type Day = { key: string; label: string; itemDate: string | null; dayNumber: number | null };
const numberedDay = (dayNumber: number): Day => ({
  key: `day-${dayNumber}`,
  label: itemDayName(null, dayNumber),
  itemDate: null,
  dayNumber,
});
const keyOf = (item: Pick<ItineraryItem, 'itemDate' | 'dayNumber'>) =>
  item.itemDate ?? (item.dayNumber ? numberedDay(item.dayNumber).key : NO_DAY);

function defaultTime(): Date {
  const date = new Date();
  date.setHours(10, 0, 0, 0);
  return date;
}

function dayLabel(iso: string, date: Date, today: string): string {
  return iso === today ? `اليوم ${date.getDate()}` : `${WEEKDAY_SHORT[date.getDay()]} ${date.getDate()}`;
}

/** The trip day by day, opened on today while the trip is on. */
export default function TripScheduleTab({ trip, openOn, canEdit, isOwner, nameOf, onSetDates }: Props) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addItineraryItem, updateItineraryItem, removeItineraryItem } = useAppState();
  const { profile } = useAuth();

  const today = toIsoDate(new Date());
  const dates = useMemo(
    () =>
      tripDateRange(trip.startDate, trip.endDate).map((date): Day => {
        const itemDate = toIsoDate(date);
        return { key: itemDate, label: dayLabel(itemDate, date, today), itemDate, dayNumber: null };
      }),
    [trip.startDate, trip.endDate, today],
  );
  const lastNumber = planLength(trip.itinerary);
  const days = dates.length > 0 ? dates : Array.from({ length: lastNumber }, (_, i) => numberedDay(i + 1));
  // A plan without dates can grow by a day.
  const formDays = dates.length > 0 || lastNumber === 0 ? days : [...days, numberedDay(lastNumber + 1)];
  const keys = days.map((d) => d.key);
  const withoutDay = trip.itinerary.filter((i) => !keys.includes(keyOf(i)));

  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (openOn.day) setPicked(openOn.day);
  }, [openOn]);
  const isPickable = picked && (picked === NO_DAY ? withoutDay.length > 0 : keys.includes(picked));
  const selected = isPickable ? picked : keys.includes(today) ? today : keys[0] ?? NO_DAY;

  /** The item in the sheet, or a new one. */
  const [editing, setEditing] = useState<ItineraryItem | 'new' | null>(null);

  const shown = sortByTime(selected === NO_DAY ? withoutDay : trip.itinerary.filter((i) => keyOf(i) === selected));

  const handleSave = async (values: ItineraryItemChange, change: Partial<ItineraryItemChange>): Promise<EditResult> => {
    if (!editing) return { error: null };
    const result: EditResult =
      editing !== 'new'
        ? await updateItineraryItem(trip.id, editing.id, change)
        : (await addItineraryItem(trip.id, { ...values, placeId: null, kind: 'place' }))
          ? { error: null }
          : { error: 'تأكد من الاتصال وحاول مرة ثانية.' };
    if (result.error) return result;
    setEditing(null);
    // Follow it to the day it went to.
    if (change.itemDate !== undefined) setPicked(keyOf(values));
    return result;
  };

  const confirmRemove = (item: ItineraryItem) => {
    Alert.alert('حذف من الجدول؟', `بيُحذف «${item.title}» من الجدول عند الكل.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          setEditing(null);
          removeItineraryItem(trip.id, item.id);
        },
      },
    ]);
  };

  return (
    <View>
      {days.length > 0 ? (
        <View style={styles.daysRow}>
          <View style={styles.flex}>
            <DayStrip
              days={days}
              selected={selected}
              noDayLabel={withoutDay.length > 0 ? `بدون يوم (${withoutDay.length})` : null}
              onSelect={setPicked}
            />
          </View>
          {dates.length > 0 ? (
            <TouchableOpacity
              style={styles.mapButton}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="خريطة اليوم"
              onPress={() => navigation.navigate('DayMap', { tripId: trip.id, day: selected === NO_DAY ? undefined : selected })}
            >
              <Ionicons name="map-outline" size={iconSize.md} color={colors.primaryInk} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {dates.length > 0 ? null : trip.datesMode === 'vote' ? (
        <Banner text="الشلة لسا تصوّت على التواريخ. اضغط هنا وشارك" onPress={() => navigation.navigate('TripDatesVote', { tripId: trip.id })} />
      ) : isOwner ? (
        <Banner text="حدد تواريخ الرحلة، ويترتب الجدول عليها" onPress={onSetDates} />
      ) : (
        <Banner text="ما تحددت تواريخ الرحلة للحين، يحددها اللي أنشأها" />
      )}

      <View style={styles.card}>
        {shown.length === 0 ? (
          <Text style={styles.empty}>{trip.itinerary.length === 0 && canEdit ? 'ابدأ بأول نشاط: مكان تزورونه أو مطعم' : days.length > 0 ? 'ما فيه شي بهذا اليوم للحين' : 'ما فيه شي بالجدول للحين'}</Text>
        ) : (
          shown.map((item, index) => {
            const when = itemTimeLabel(item);
            const { placeId } = item;
            return (
              <View key={item.id} style={[styles.item, index > 0 && styles.itemBorder]}>
                <Text style={[styles.when, !when && styles.whenEmpty]} maxFontSizeMultiplier={1.4}>{when ?? '—'}</Text>
                <TouchableOpacity
                  style={styles.itemText}
                  activeOpacity={0.7}
                  accessibilityRole={placeId || canEdit ? 'button' : 'text'}
                  disabled={!placeId && !canEdit}
                  onPress={() => (placeId ? navigation.navigate('PlaceDetail', { placeId }) : setEditing(item))}
                >
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  {item.addedBy && item.addedBy !== profile?.id ? <Text style={styles.itemMeta}>أضافه {nameOf(item.addedBy)}</Text> : null}
                </TouchableOpacity>
                {canEdit ? (
                  <TouchableOpacity
                    style={styles.editButton}
                    activeOpacity={0.7}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`تعديل ${item.title}`}
                    onPress={() => setEditing(item)}
                  >
                    <Ionicons name="pencil" size={iconSize.sm} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}
      </View>

      {canEdit ? (
        <TouchableOpacity style={styles.openAdd} activeOpacity={0.8} accessibilityRole="button" onPress={() => setEditing('new')}>
          <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.openAddText}>أضف للجدول</Text>
        </TouchableOpacity>
      ) : null}

      {editing ? (
        <ItemSheet
          item={editing === 'new' ? undefined : editing}
          dayKey={selected}
          days={formDays}
          onSave={handleSave}
          onClose={() => setEditing(null)}
          onRemove={confirmRemove}
        />
      ) : null}
    </View>
  );
}

type ItemSheetProps = {
  /** The item being changed; none when adding. */
  item?: ItineraryItem;
  /** The day it is on, or goes to. */
  dayKey: string;
  days: Day[];
  /** `change` holds only what was touched: someone else may have edited the rest meanwhile. */
  onSave: (values: ItineraryItemChange, change: Partial<ItineraryItemChange>) => Promise<EditResult>;
  onClose: () => void;
  onRemove: (item: ItineraryItem) => void;
};

function ItemSheet({ item, dayKey, days, onSave, onClose, onRemove }: ItemSheetProps) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [title, setTitle] = useState(item?.title ?? '');
  const [day, setDay] = useState(dayKey);
  const [time, setTime] = useState<Date | null>(() => (item ? parseClock(item.time) : null));
  const [slot, setSlot] = useState<ItinerarySlot | null>(item?.slot ?? null);
  const [pickingTime, setPickingTime] = useState(false);
  const [saving, setSaving] = useState(false);
  const clock = time && formatClock(time);
  const [opened] = useState({ day, clock, slot });

  const handleSave = async () => {
    const chosen = days.find((d) => d.key === day);
    const newDay = { itemDate: chosen?.itemDate ?? null, dayNumber: chosen?.dayNumber ?? null };
    const newTime = { time: clock, slot: time ? slotForTime(time) : slot };
    const values = { title: title.trim(), ...newDay, ...newTime };
    const change = item
      ? {
          ...(values.title !== item.title.trim() ? { title: values.title } : null),
          ...(day !== opened.day ? newDay : null),
          ...(clock !== opened.clock || slot !== opened.slot ? newTime : null),
        }
      : values;
    if (Object.keys(change).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    const { error, gone } = await onSave(values, change);
    if (!error) return;
    // What was typed stays, to try again.
    setSaving(false);
    Alert.alert(item ? 'ما انحفظ التعديل' : 'ما انحفظت الإضافة', error, gone ? [{ text: 'موافق', onPress: onClose }] : undefined);
  };

  return (
    <BottomSheet title={item ? 'تعديل النشاط' : 'أضف للجدول'} onClose={onClose}>
      <FieldLabel>وش بتسوون؟</FieldLabel>
      <FormInput
        accessibilityLabel="وش بتسوون؟"
        placeholder="مثال: غداء بمطعم محلي"
        value={title}
        onChangeText={setTitle}
        maxLength={120}
        autoFocus={!item}
      />
      {days.length > 0 ? (
        <>
          <FieldLabel>أي يوم؟</FieldLabel>
          <DayStrip days={days} selected={day} noDayLabel="بدون يوم" onSelect={setDay} />
        </>
      ) : null}
      <FieldLabel>أي وقت؟</FieldLabel>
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
      <PickerField
        icon="time-outline"
        value={clock}
        placeholder="أو حدد الساعة"
        onPress={() => {
          if (!time) setTime(defaultTime());
          setPickingTime((open) => !open);
        }}
      />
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
      <SaveButton label={item ? 'حفظ' : 'أضف للجدول'} saving={saving} disabled={!title.trim()} onPress={handleSave} />
      {item ? <DangerButton label="حذف من الجدول" icon="trash-outline" disabled={saving} onPress={() => onRemove(item)} /> : null}
    </BottomSheet>
  );
}

type DayStripProps = {
  days: Day[];
  /** A day's key, or NO_DAY. */
  selected: string;
  /** The last chip, for what has no day. None when null. */
  noDayLabel: string | null;
  onSelect: (day: string) => void;
};

/** The trip's days from right to left, opened with the chosen one in the middle. */
function DayStrip({ days, selected, noDayLabel, onSelect }: DayStripProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const places = useRef<Record<string, { x: number; width: number }>>({});
  const [focus, setFocus] = useState<{ x: number; width: number } | null>(null);
  useEffect(() => {
    if (places.current[selected]) setFocus(places.current[selected]);
  }, [selected]);

  const chip = (key: string, label: string) => (
    <DayChip
      key={key}
      label={label}
      active={selected === key}
      onPress={() => onSelect(key)}
      onLayout={({ nativeEvent: { layout } }) => {
        places.current[key] = { x: layout.x, width: layout.width };
        if (key === selected) setFocus(places.current[key]);
      }}
    />
  );
  return (
    <RtlScrollRow focus={focus} contentContainerStyle={styles.days}>
      {days.map(({ key, label }) => chip(key, label))}
      {noDayLabel ? chip(NO_DAY, noDayLabel) : null}
    </RtlScrollRow>
  );
}

type DayChipProps = { label: string; active: boolean; onPress: () => void; onLayout: (event: LayoutChangeEvent) => void };

function DayChip({ label, active, onPress, onLayout }: DayChipProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      onLayout={onLayout}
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
    minHeight: 44,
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
  itemText: { flex: 1, minHeight: 44, justifyContent: 'center' },
  itemTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'right' },
  itemMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  editButton: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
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
  slotRow: { flexDirection: 'row-reverse' },
});
