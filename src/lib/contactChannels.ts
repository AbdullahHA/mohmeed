import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export type ContactKey =
  | 'whatsapp' | 'phone' | 'email' | 'hours'
  | 'instagram' | 'x' | 'tiktok' | 'snapchat' | 'youtube' | 'linkedin' | 'facebook';
export type ContactChannels = Partial<Record<ContactKey, string>>;

const CACHE_KEY = 'yalla-nsafer:contact-channels';

const LINKS: Record<Exclude<ContactKey, 'hours'>, (value: string) => string> = {
  whatsapp: (v) => `https://wa.me/${v.replace(/\D/g, '')}`,
  phone: (v) => `tel:${v}`,
  email: (v) => `mailto:${v}`,
  instagram: (v) => `https://www.instagram.com/${v}`,
  x: (v) => `https://x.com/${v}`,
  tiktok: (v) => `https://www.tiktok.com/@${v}`,
  snapchat: (v) => `https://www.snapchat.com/add/${v}`,
  youtube: (v) => `https://www.youtube.com/@${v}`,
  linkedin: (v) => `https://www.linkedin.com/${v}`,
  facebook: (v) => `https://www.facebook.com/${v}`,
};

export function contactLink(key: Exclude<ContactKey, 'hours'>, value: string): string {
  return LINKS[key](value);
}

export async function readSavedContactChannels(): Promise<ContactChannels | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Null when it couldn't be loaded. Kept on the phone for the next time
 * someone needs our number without a connection. */
export async function loadContactChannels(): Promise<ContactChannels | null> {
  const { data, error } = await supabase.from('contact_channels').select('key,value');
  if (error || !data) return null;
  const channels: ContactChannels = Object.fromEntries(data.map((r: any) => [r.key, r.value]));
  AsyncStorage.setItem(CACHE_KEY, JSON.stringify(channels)).catch(() => {});
  return channels;
}
