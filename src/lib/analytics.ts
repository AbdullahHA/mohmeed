import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// Minimal first-party event log (table: analytics_events). Fire-and-forget
// by design — a failed analytics write must never surface to the user or
// block the action it's describing.
export function logEvent(name: string, props?: Record<string, unknown>) {
  supabase.auth.getSession().then(({ data }) => {
    const profileId = data.session?.user?.id;
    if (!profileId) return;
    supabase
      .from('analytics_events')
      .insert({ profile_id: profileId, name, props: props ?? {}, platform: Platform.OS })
      .then(() => {});
  });
}

const GUEST_COUNTED_KEY = 'yalla-nsafer:guest-counted';

/** Adds one to today's number of visitors without an account. No name, phone or
 * device goes with it. Each phone counts once a day for each kind. */
export async function countGuest(kind: 'opened' | 'invite_opened' | 'join_pressed' | 'signup_opened'): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session) return;
    const today = new Date().toDateString();
    const saved = JSON.parse((await AsyncStorage.getItem(GUEST_COUNTED_KEY)) ?? '{}');
    if (saved[kind] === today) return;
    const { error } = await supabase.rpc('count_guest', { _kind: kind });
    if (!error) await AsyncStorage.setItem(GUEST_COUNTED_KEY, JSON.stringify({ ...saved, [kind]: today }));
  } catch {
    // Only a number is lost.
  }
}
