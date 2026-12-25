import * as ImagePicker from 'expo-image-picker';
import { uploadPhoto } from './photoUpload';
import { supabase } from './supabase';

/**
 * Opens the device photo library, uploads the chosen image to the user's
 * own folder in the `check-in-photos` storage bucket, and returns its
 * public URL. Returns null if the user cancelled or
 * the upload failed. Mirrors lib/travelPosts.ts's upload helper.
 */
export async function pickAndUploadCheckInPhoto(userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 1,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const path = await uploadPhoto('check-in-photos', `${userId}/${Date.now()}`, result.assets[0], 'photo');

  const { data } = supabase.storage.from('check-in-photos').getPublicUrl(path);
  return data.publicUrl;
}
