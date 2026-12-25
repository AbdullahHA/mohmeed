import * as ImagePicker from 'expo-image-picker';
import { uploadPhoto } from './photoUpload';
import { supabase } from './supabase';

/** A square photo from the phone's library, or null when nothing was picked.
 * It stays on the phone until uploadAvatar. */
export async function pickAvatar(): Promise<ImagePicker.ImagePickerAsset | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  return result.canceled ? null : (result.assets?.[0] ?? null);
}

/** Puts the photo in the user's own folder, over the one before it, and
 * returns its public link. Throws when it couldn't. */
export async function uploadAvatar(userId: string, asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const path = await uploadPhoto('avatars', `${userId}/avatar`, asset, 'avatar', true);
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  // Bust any cached copy of the previous photo at this same path.
  return `${data.publicUrl}?v=${Date.now()}`;
}

/** After the photo is off the profile, so its old link stops opening too. */
export async function deleteAvatarFile(userId: string): Promise<void> {
  await supabase.storage.from('avatars').remove([`${userId}/avatar.jpg`]).catch(() => {});
}
