import * as ImagePicker from 'expo-image-picker';
import type { Message } from './chats';
import { uploadPhoto } from './photoUpload';
import { supabase } from './supabase';

type Bucket = 'trip-chat' | 'community-chat';

/** The message text beside a community photo. App 1.0.0 shows it in place of the photo. */
export const PHOTO_TEXT = 'صورة';

// trip_messages holds only text, so a photo or a poll is a code the bubble
// turns into a card.
const IMAGE_PREFIX = '__IMAGE__:';
const POLL_PREFIX = '__POLL__:';

const after = (prefix: string, text: string) => (text.startsWith(prefix) ? text.slice(prefix.length) || null : null);

export const encodeImageMessage = (path: string) => IMAGE_PREFIX + path;
export const parseImageMessage = (text: string) => after(IMAGE_PREFIX, text);
export const encodePollMessage = (pollId: string) => POLL_PREFIX + pollId;
export const parsePollMessage = (text: string) => after(POLL_PREFIX, text);

export type ChatPhoto = { bucket: Bucket; path: string };

export function photoOf(message: Pick<Message, 'text' | 'imagePath'>): ChatPhoto | null {
  if (message.imagePath) return { bucket: 'community-chat', path: message.imagePath };
  const path = parseImageMessage(message.text);
  return path ? { bucket: 'trip-chat', path } : null;
}

/**
 * Lets the person pick a photo and uploads it to the chat's private folder.
 * Returns its path, or null when they changed their mind.
 */
export async function pickAndUploadChatPhoto(bucket: Bucket, folder: string, userId: string): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  return uploadPhoto(bucket, `${folder}/${userId}/${Date.now()}`, asset, 'photo');
}

export async function removeChatPhoto({ bucket, path }: ChatPhoto): Promise<void> {
  await supabase.storage.from(bucket).remove([path]);
}

const LINK_SECONDS = 60 * 60 * 24;
const links = new Map<string, { url: string; until: number }>();

/** A link that opens a photo for a day. The buckets are private, so each path needs one. */
export async function chatPhotoLink({ bucket, path }: ChatPhoto, fresh = false): Promise<string | null> {
  const known = links.get(path);
  if (known && !fresh && known.until > Date.now()) return known.url;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, LINK_SECONDS);
  if (!data?.signedUrl) return null;
  links.set(path, { url: data.signedUrl, until: Date.now() + (LINK_SECONDS / 2) * 1000 });
  return data.signedUrl;
}
