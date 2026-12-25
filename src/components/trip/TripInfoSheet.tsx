import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import { ChipRow, FieldLabel, FormChip, FormInput, SaveButton } from '../FormParts';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useAppState } from '../../context/AppState';
import { useContent } from '../../context/ContentContext';
import { Alert } from '../../lib/alert';
import { foldArabic } from '../../lib/arabic';
import { pickTripCover } from '../../lib/coverPhoto';
import { cleanCityName, findDestinationByName, MAX_CITY_LENGTH, NEUTRAL_COVER } from '../../lib/tripDestination';
import type { Trip } from '../../types';

/** The trip's name, city and photo. */
export default function TripInfoSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations, allDestinations } = useContent();
  const { updateTripInfo } = useAppState();
  const [title, setTitle] = useState(trip.title);
  const [city, setCity] = useState(trip.destination);
  // Undefined leaves the photo as it is, null goes back to the city's.
  const [photo, setPhoto] = useState<ImagePickerAsset | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const typed = foldArabic(cleanCityName(city));
  const listed = findDestinationByName(allDestinations, city);
  const suggestions = typed && !listed ? destinations.filter((d) => foldArabic(d.name).includes(typed)).slice(0, 5) : [];
  const ownPhoto = photo !== null && !!(photo || (trip.coverImage as { uri?: string }).uri?.includes('/covers/'));
  const shown = photo
    ? { uri: photo.uri }
    : photo === undefined && (ownPhoto || city === trip.destination)
      ? trip.coverImage
      : listed?.image ?? NEUTRAL_COVER;

  const pick = async () => {
    try {
      const picked = await pickTripCover();
      if (picked) setPhoto(picked);
    } catch {
      Alert.alert('ما قدرنا نفتح الصورة', 'جرّب صورة ثانية.');
    }
  };

  const save = async () => {
    setSaving(true);
    const { error } = await updateTripInfo(trip.id, { title: title.trim(), destination: listed?.name ?? cleanCityName(city), photo });
    setSaving(false);
    if (error) Alert.alert('ما انحفظ التعديل', error);
    else onClose();
  };

  return (
    <BottomSheet title="تعديل الرحلة" subtitle="يتغير عند الكل، والجدول يبقى مثل ما هو." onClose={onClose}>
      <FieldLabel>اسم الرحلة</FieldLabel>
      <FormInput accessibilityLabel="اسم الرحلة" value={title} onChangeText={setTitle} maxLength={60} />
      <FieldLabel>وين؟</FieldLabel>
      <FormInput accessibilityLabel="وين؟" placeholder="اكتب اسم المدينة" value={city} onChangeText={setCity} maxLength={MAX_CITY_LENGTH} />
      {suggestions.length > 0 ? (
        <ChipRow>
          {suggestions.map((d) => (
            <FormChip key={d.id} label={d.name} active={false} onPress={() => setCity(d.name)} />
          ))}
        </ChipRow>
      ) : null}
      <FieldLabel>صورة الرحلة</FieldLabel>
      <Image source={shown} style={styles.photo} accessibilityIgnoresInvertColors />
      <View style={styles.photoButtons}>
        <TouchableOpacity style={styles.photoButton} activeOpacity={0.8} accessibilityRole="button" onPress={pick}>
          <Ionicons name="image-outline" size={iconSize.sm} color={colors.primaryInk} />
          <Text style={styles.photoText}>اختر من صورك</Text>
        </TouchableOpacity>
        {ownPhoto ? (
          <TouchableOpacity style={styles.photoButton} activeOpacity={0.8} accessibilityRole="button" onPress={() => setPhoto(null)}>
            <Ionicons name="refresh" size={iconSize.sm} color={colors.primaryInk} />
            <Text style={styles.photoText}>صورة المدينة</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <SaveButton label="حفظ" saving={saving} disabled={!title.trim() || !typed} onPress={save} />
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  photo: { width: '100%', height: 140, borderRadius: radius.card, backgroundColor: colors.surfaceAlt },
  photoButtons: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  photoButton: {
    flexGrow: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  photoText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
