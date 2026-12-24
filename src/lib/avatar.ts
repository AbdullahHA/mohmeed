import * as ImagePicker from 'expo-image-picker';
import { uploadPhoto } from './photoUpload';
import { supabase } from './supabase';

/**
 * Opens the device photo library, uploads the chosen image to the user's
 * own folder in the `avatars` storage bucket (overwriting any previous
 * photo), and returns its public URL. Returns null if the user cancelled or
 * the upload failed.
 */
export async function pickAndUploadAvatar(userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const path = await uploadPhoto('avatars', `${userId}/avatar`, result.assets[0], 'avatar', true);

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  // Bust any cached copy of the previous photo at this same path.
  return `${data.publicUrl}?v=${Date.now()}`;
}
