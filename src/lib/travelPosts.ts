import * as ImagePicker from 'expo-image-picker';
import { uploadPhoto } from './photoUpload';
import { supabase } from './supabase';

/**
 * Opens the device photo library, uploads the chosen image to the user's
 * own folder in the `travel-posts` storage bucket, and returns its public
 * URL. Returns null if the user cancelled or the
 * upload failed.
 */
export async function pickAndUploadTravelPostImage(userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (result.canceled || !result.assets?.[0]) return null;

  const name = `${userId}/${Date.now()}`;
  const [path] = await Promise.all([
    uploadPhoto('travel-posts', name, result.assets[0], 'photo'),
    // Only makes the grid load faster, so the post goes on without it.
    uploadPhoto('travel-posts', `${name}_s`, result.assets[0], 'small').catch(() => {}),
  ]);

  const { data } = supabase.storage.from('travel-posts').getPublicUrl(path);
  return data.publicUrl;
}
