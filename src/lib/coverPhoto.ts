import * as ImagePicker from 'expo-image-picker';
import { uploadPhoto } from './photoUpload';
import { supabase } from './supabase';

/**
 * Opens the device photo library, uploads the chosen image to the user's
 * own folder in the `covers` storage bucket (overwriting any previous
 * cover), and returns its public URL. Returns null if the user cancelled or
 * the upload failed. Mirrors lib/avatar.ts.
 */
export async function pickAndUploadCoverPhoto(userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 9],
    quality: 1,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const path = await uploadPhoto('covers', `${userId}/cover`, result.assets[0], 'cover', true);

  const { data } = supabase.storage.from('covers').getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

export async function pickTripCover(): Promise<ImagePicker.ImagePickerAsset | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 1 });
  return result.canceled ? null : (result.assets?.[0] ?? null);
}

/** The photo someone chose for a trip, in their own folder. Returns its address. */
export async function uploadTripCover(userId: string, tripId: string, photo: ImagePicker.ImagePickerAsset): Promise<string> {
  const path = await uploadPhoto('covers', `${userId}/trip-${tripId}`, photo, 'cover', true);
  const { data } = supabase.storage.from('covers').getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

export async function removeTripCover(userId: string, tripId: string): Promise<void> {
  await supabase.storage.from('covers').remove([`${userId}/trip-${tripId}.jpg`]);
}
