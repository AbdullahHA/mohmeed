import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import DangerButton from '../DangerButton';
import RtlScrollRow from '../RtlScrollRow';
import SlotPicker, { SLOT_LABELS } from '../SlotPicker';
import { tripDateRange, WEEKDAY_SHORT } from '../DayPicker';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { Alert } from '../../lib/alert';
import { formatClock, itemTimeLabel, parseClock, slotForTime, sortByTime } from '../../lib/itineraryTime';
import { toIsoDate } from '../../lib/tripDates';
import type { ItineraryItem, ItineraryItemChange, ItinerarySlot, Trip } from '../../types';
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

function dayLabel(iso: string, date: Date, today?: string): string {
  return iso === today ? `اليوم ${date.getDate()}` : `${WEEKDAY_SHORT[date.getDay()]} ${date.getDate()}`;
}

/** The trip day by day, opened on today while the trip is on. */
export default function TripScheduleTab({ trip, canEdit, isOwner, nameOf, onSetDates }: Props) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addItineraryItem, updateItineraryItem, removeItineraryItem } = useAppState();
  const { profile } = useAuth();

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
  const [editingId, setEditingId] = useState<string | null>(null);

  const shown = sortByTime(selected === NO_DAY ? withoutDay : trip.itinerary.filter((i) => i.itemDate === selected));

  const handleAdd = async (values: ItineraryItemChange): Promise<boolean> => {
    const saved = await addItineraryItem(trip.id, { ...values, placeId: null, kind: 'place' });
    if (saved) setAdding(false);
    return !!saved;
  };

  const handleEdit = async (item: ItineraryItem, values: ItineraryItemChange): Promise<boolean> => {
    const saved = await updateItineraryItem(trip.id, item.id, values);
    if (!saved) return false;
    setEditingId(null);
    // Follow the item to the day it went to.
    if (values.itemDate !== item.itemDate) setPicked(values.itemDate ?? NO_DAY);
    return true;
  };

  const confirmRemove = (item: ItineraryItem) => {
    Alert.alert('حذف من الجدول؟', `بيُحذف "${item.title}" من الجدول لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          setEditingId(null);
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
              today={today}
              selected={selected}
              noDayLabel={withoutDay.length > 0 ? `بدون يوم (${withoutDay.length})` : null}
              onSelect={setPicked}
            />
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
          <Text style={styles.empty}>{trip.itinerary.length === 0 && canEdit ? 'ابدأ بأول نشاط: مكان تزورونه أو مطعم' : days.length > 0 ? 'ما فيه شي بالجدول لهذا اليوم بعد' : 'ما فيه شي بالجدول بعد'}</Text>
        ) : (
          shown.map((item, index) => {
            const when = itemTimeLabel(item);
            const { placeId } = item;
            if (editingId === item.id && canEdit) {
              return (
                <View key={item.id} style={[styles.form, index > 0 && styles.itemBorder]}>
                  <ItemForm
                    item={item}
                    dayIso={selected === NO_DAY ? null : selected}
                    days={days}
                    today={today}
                    onSave={(values) => handleEdit(item, values)}
                    onCancel={() => setEditingId(null)}
                    onRemove={() => confirmRemove(item)}
                  />
                </View>
              );
            }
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
                  {item.addedBy && item.addedBy !== profile?.id ? <Text style={styles.itemMeta}>أضافه {nameOf(item.addedBy)}</Text> : null}
                </TouchableOpacity>
                {canEdit ? (
                  <TouchableOpacity
                    style={styles.editButton}
                    activeOpacity={0.7}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`تعديل ${item.title}`}
                    onPress={() => {
                      setAdding(false);
                      setEditingId(item.id);
                    }}
                  >
                    <Ionicons name="pencil" size={iconSize.sm} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}
      </View>

      {!canEdit ? null : !adding ? (
        <TouchableOpacity
          style={styles.openAdd}
          activeOpacity={0.8}
          accessibilityRole="button"
          onPress={() => {
            setEditingId(null);
            setAdding(true);
          }}
        >
          <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.openAddText}>أضف للجدول</Text>
        </TouchableOpacity>
      ) : (
        <View style={[styles.card, styles.form, styles.addForm]}>
          <ItemForm dayIso={selected === NO_DAY ? null : selected} onSave={handleAdd} onCancel={() => setAdding(false)} />
        </View>
      )}
    </View>
  );
}

type ItemFormProps = {
  /** The item being changed; none when adding. */
  item?: ItineraryItem;
  /** The day it is on, or goes to. */
  dayIso: string | null;
  /** With these it can be moved to another day. */
  days?: { iso: string; date: Date }[];
  today?: string;
  onSave: (values: ItineraryItemChange) => Promise<boolean>;
  onCancel: () => void;
  onRemove?: () => void;
};

function ItemForm({ item, dayIso, days = [], today, onSave, onCancel, onRemove }: ItemFormProps) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [title, setTitle] = useState(item?.title ?? '');
  const [day, setDay] = useState(dayIso);
  const [time, setTime] = useState<Date | null>(() => (item ? parseClock(item.time) : null));
  const [slot, setSlot] = useState<ItinerarySlot | null>(item?.slot ?? null);
  const [pickingTime, setPickingTime] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    const saved = await onSave({
      title: title.trim(),
      day: day ?? 'غير محدد',
      itemDate: day,
      time: time ? formatClock(time) : slot ? SLOT_LABELS[slot] : '—',
      slot: time ? slotForTime(time) : slot,
    });
    if (saved) return;
    // What was typed stays, to try again.
    setSaving(false);
    Alert.alert(item ? 'ما انحفظ التعديل' : 'ما انحفظت الإضافة', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  return (
    <>
      <TextInput
        style={styles.input}
        placeholder="مثال: غداء بمطعم محلي"
        placeholderTextColor={colors.textFaint}
        value={title}
        onChangeText={setTitle}
        textAlign="right"
        maxLength={120}
        autoFocus={!item}
      />
      {days.length > 0 ? (
        <DayStrip
          days={days}
          today={today}
          selected={day ?? NO_DAY}
          noDayLabel="بدون يوم"
          onSelect={(next) => setDay(next === NO_DAY ? null : next)}
        />
      ) : null}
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
          onPress={handleSave}
        >
          {saving ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Text style={styles.saveText}>{item ? 'حفظ' : 'أضف'}</Text>}
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancel} activeOpacity={0.8} accessibilityRole="button" onPress={onCancel}>
          <Text style={styles.cancelText}>إلغاء</Text>
        </TouchableOpacity>
      </View>
      {onRemove ? <DangerButton compact label="حذف من الجدول" icon="trash-outline" onPress={onRemove} /> : null}
    </>
  );
}

type DayStripProps = {
  days: { iso: string; date: Date }[];
  today?: string;
  /** An ISO day, or NO_DAY. */
  selected: string;
  /** The last chip, for what has no day. None when null. */
  noDayLabel: string | null;
  onSelect: (day: string) => void;
};

/** The trip's days from right to left, opened with the chosen one in the middle. */
function DayStrip({ days, today, selected, noDayLabel, onSelect }: DayStripProps) {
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
      {days.map(({ iso, date }) => chip(iso, dayLabel(iso, date, today)))}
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
  editButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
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
  form: { paddingVertical: spacing.md, gap: spacing.sm },
  addForm: { marginTop: spacing.md },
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
