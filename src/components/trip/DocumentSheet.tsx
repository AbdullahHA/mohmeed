import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import type { ImagePickerAsset } from 'expo-image-picker';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import { ChipRow, FieldLabel, FormChip, FormInput, PickerField, SaveButton } from '../FormParts';
import { fontSize, spacing } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { Alert } from '../../lib/alert';
import { insertOnce, isRefused } from '../../lib/insertOnce';
import { formatClock } from '../../lib/itineraryTime';
import { supabase } from '../../lib/supabase';
import { mapDocumentRow, pickTripDocumentImage, toLocalDateTime, uploadTripDocumentImage } from '../../lib/tripDocuments';
import { formatTripDate, parseIsoDate, toIsoDate } from '../../lib/tripDates';
import type { Trip, TripDocument, TripDocumentKind, TripDocumentVisibility } from '../../types';

const TITLES: Record<TripDocumentKind, string> = {
  flight: 'حجز طيران',
  stay: 'حجز سكن',
  ticket: 'تذكرة',
  personal: 'مستند خاص فيك',
};
const NAME_EXAMPLES: Record<TripDocumentKind, string> = {
  flight: 'مثال: رحلة الذهاب',
  stay: 'مثال: فندق البلدة القديمة',
  ticket: 'مثال: تذاكر المتحف',
  personal: 'مثال: صورة الجواز',
};
const FLIGHT_FIELDS = [
  ['airportFrom', 'من مطار'],
  ['airportTo', 'إلى مطار'],
  ['flightNumber', 'رقم الرحلة'],
] as const;

type Props = {
  trip: Trip;
  userId: string;
  kind: TripDocumentKind;
  /** Someone who only looks at the trip keeps what they add to themselves. */
  isViewer: boolean;
  onClose: () => void;
  onSaved: (doc: TripDocument) => void;
};

/** Adds a booking, a ticket or a private paper to a trip. */
export default function DocumentSheet({ trip, userId, kind, isViewer, onClose, onSaved }: Props) {
  const { colors, scheme } = useTheme();
  const onlyMine = kind === 'personal' || isViewer;
  const [title, setTitle] = useState('');
  const [chosen, setChosen] = useState<TripDocumentVisibility>('shared');
  const visibility = onlyMine ? 'private' : chosen;
  const [fields, setFields] = useState<Record<string, string>>({});
  const [image, setImage] = useState<ImagePickerAsset | null>(null);
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);
  const [saving, setSaving] = useState(false);
  // Trying again after a lost reply sends the photo already uploaded.
  const uploaded = useRef<{ image: ImagePickerAsset; visibility: TripDocumentVisibility; path: string } | null>(null);

  const hasTime = kind === 'flight' || kind === 'stay';
  const setField = (key: string, value: string) => setFields((prev) => ({ ...prev, [key]: value }));

  // Opens on the trip's first day, at noon.
  const defaultStart = () => {
    const date = parseIsoDate(trip.startDate) ?? new Date();
    date.setHours(12, 0, 0, 0);
    return date;
  };

  const pickImage = async () => {
    try {
      const picked = await pickTripDocumentImage();
      if (picked) setImage(picked);
    } catch {
      Alert.alert('ما قدرنا نفتح الصورة', 'جرّب صورة ثانية.');
    }
  };

  const save = async () => {
    setSaving(true);
    if (image && (uploaded.current?.image !== image || uploaded.current.visibility !== visibility)) {
      try {
        uploaded.current = { image, visibility, path: await uploadTripDocumentImage(trip.id, userId, visibility, image) };
      } catch {
        setSaving(false);
        Alert.alert('ما قدرنا نرفع الصورة', 'المستند ما انحفظ. تأكد من الاتصال وحاول مرة ثانية.');
        return;
      }
    }
    const path = image ? uploaded.current?.path ?? null : null;
    const { data, error } = await insertOnce('trip_documents', {
      trip_id: trip.id,
      owner_id: userId,
      kind,
      visibility,
      title: title.trim(),
      data: startsAt ? { ...fields, startsAt: toLocalDateTime(startsAt) } : fields,
      file_url: path,
      starts_at: startsAt?.toISOString() ?? null,
    });
    setSaving(false);
    if (error || !data) {
      if (path && isRefused(error)) {
        supabase.storage.from('trip-documents').remove([path]);
        uploaded.current = null;
      }
      Alert.alert('ما انحفظ المستند', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    onClose();
    onSaved(mapDocumentRow(data));
  };

  return (
    <BottomSheet title={TITLES[kind]} onClose={onClose}>
      <FieldLabel>وش تسميه؟</FieldLabel>
      <FormInput accessibilityLabel="وش تسميه؟" placeholder={NAME_EXAMPLES[kind]} value={title} onChangeText={setTitle} maxLength={80} />

      {kind === 'flight'
        ? FLIGHT_FIELDS.map(([key, label]) => (
            <FormInput key={key} accessibilityLabel={label} placeholder={label} value={fields[key] ?? ''} onChangeText={(v) => setField(key, v)} />
          ))
        : null}
      {kind === 'stay' ? (
        <FormInput accessibilityLabel="عنوان السكن" placeholder="عنوان السكن" value={fields.address ?? ''} onChangeText={(v) => setField('address', v)} />
      ) : null}

      {hasTime ? (
        <>
          <FieldLabel>{kind === 'flight' ? 'متى الإقلاع؟' : 'متى الدخول؟'}</FieldLabel>
          <View style={styles.row}>
            {(['date', 'time'] as const).map((mode) => (
              <PickerField
                key={mode}
                style={styles.flex}
                icon={mode === 'date' ? 'calendar-outline' : 'time-outline'}
                value={startsAt && (mode === 'date' ? formatTripDate(toIsoDate(startsAt)) : formatClock(startsAt))}
                placeholder={mode === 'date' ? 'اليوم' : 'الساعة'}
                onPress={() => {
                  setStartsAt((current) => current ?? defaultStart());
                  setPicker(picker === mode ? null : mode);
                }}
              />
            ))}
          </View>
          {picker ? (
            <DateTimePicker
              key={picker}
              value={startsAt ?? defaultStart()}
              mode={picker}
              display={Platform.OS === 'ios' ? (picker === 'date' ? 'inline' : 'spinner') : 'default'}
              locale="ar"
              themeVariant={scheme}
              onChange={(_event, selected) => {
                if (Platform.OS === 'android') setPicker(null);
                if (selected) setStartsAt(selected);
              }}
            />
          ) : null}
        </>
      ) : null}

      <FieldLabel>صورته</FieldLabel>
      <PickerField icon="image-outline" value={image ? 'تم اختيار صورة' : null} placeholder="أضف صورة" onPress={pickImage} />

      <FieldLabel>مين يشوفه؟</FieldLabel>
      {onlyMine ? (
        <Text style={[styles.note, { color: colors.textMuted }]}>
          {isViewer && kind !== 'personal' ? 'أنت تشوف الرحلة بس، فاللي تضيفه يبقى لك وحدك.' : 'أنت بس، وما يطلع لأحد من الرحلة.'}
        </Text>
      ) : (
        <ChipRow>
          <FormChip label="كل الرحلة" active={visibility === 'shared'} onPress={() => setChosen('shared')} />
          <FormChip label="أنا بس" active={visibility === 'private'} onPress={() => setChosen('private')} />
        </ChipRow>
      )}

      <SaveButton label="حفظ" saving={saving} disabled={!title.trim()} onPress={save} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row-reverse', gap: spacing.sm },
  note: { fontSize: fontSize.body, textAlign: 'right' },
});
