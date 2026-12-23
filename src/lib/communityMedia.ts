import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

const BUCKET = 'community-chat';

/** The message text beside a photo. App 1.0.0 shows it in place of the photo. */
export const PHOTO_TEXT = 'صورة';

/**
 * Lets the person pick a photo and uploads it to the group's private folder.
 * Returns its path, or null when they changed their mind.
 */
export async function pickAndUploadCommunityPhoto(mediaKey: string, userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;

  const bytes = await (await fetch(asset.uri)).arrayBuffer();
  const type = asset.mimeType ?? 'image/jpeg';
  const path = `${mediaKey}/${userId}/${Date.now()}.${type.split('/')[1] ?? 'jpg'}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type });
  if (error) throw error;
  return path;
}

export async function removeCommunityPhoto(path: string): Promise<void> {
  await supabase.storage.from(BUCKET).remove([path]);
}

/** Links that open the photos for a day. The bucket is private, so each path needs one. */
export async function signCommunityPhotos(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 24);
  const urls: Record<string, string> = {};
  (data ?? []).forEach((d) => {
    if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
  });
  return urls;
}
