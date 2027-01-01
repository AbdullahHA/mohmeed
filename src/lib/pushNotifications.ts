import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { Alert } from './alert';
import { ensureNotificationChannelsAsync, registerNotificationCategoriesAsync, normalizeSoundCategory } from './notificationSounds';
import { ackNotificationDelivered, ackNotificationOpened } from './notificationDelivery';
import { logEvent } from './analytics';

export async function getNotificationPermissionStatus(): Promise<Notifications.PermissionStatus | 'web'> {
  if (Platform.OS === 'web') return 'web';
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

// Requests OS notification permission (if not already decided) and, on
// success, registers this device's Expo push token against the signed-in
// profile so the admin "send notification" tools actually have somewhere
// to deliver to — the piece that was missing: push_tokens stayed empty
// because nothing ever called getExpoPushTokenAsync.
export async function registerForPushNotifications(
  profileId: string
): Promise<{ granted: boolean; token?: string }> {
  if (Platform.OS === 'web') return { granted: false };

  // One Android notification channel per sound category (see
  // lib/notificationSounds.ts), plus the matching category identifiers —
  // both are placeholder-sound/no-actions today, real plumbing either way.
  await ensureNotificationChannelsAsync();
  await registerNotificationCategoriesAsync();
  attachNotificationDeliveryListeners();

  const { status: existing } = await Notifications.getPermissionsAsync();
  let status = existing;
  if (status !== 'granted') {
    const result = await Notifications.requestPermissionsAsync();
    status = result.status;
  }
  if (status !== 'granted') return { granted: false };

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return { granted: true };

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = data;
    // The function can take over a token another account left on this phone.
    // The plain upsert covers a database without migration 0077.
    let { error } = await supabase.rpc('register_push_token', { _token: token });
    if (error) {
      ({ error } = await supabase
        .from('push_tokens')
        .upsert({ profile_id: profileId, expo_push_token: token }, { onConflict: 'expo_push_token' }));
    }
    if (error) return { granted: true };
    return { granted: true, token };
  } catch {
    // Push tokens aren't available in every environment (simulators,
    // Expo Go without a dev build, etc.) — permission was still granted.
    return { granted: true };
  }
}

// Ask for notification permission at a moment the user has a concrete
// reason to want it (just created/joined a trip), instead of blindly on
// every app open — per Apple's HIG, and because iOS never re-shows its own
// prompt once denied, so a cold contextless ask burns that one shot for
// good. Shows a short explainer first, only the very first time (status
// "undetermined"); a returning user who already decided isn't interrupted
// again.
export async function maybeRequestPushPermission(profileId: string, message: string, onAllowed?: () => void) {
  if (Platform.OS === 'web') return;
  const { status } = await Notifications.getPermissionsAsync();
  if (status === 'granted') {
    registerForPushNotifications(profileId);
    return;
  }
  if (status !== 'undetermined') return;

  Alert.alert('فعّل الإشعارات؟', message, [
    { text: 'لاحقًا', style: 'cancel' },
    {
      text: 'تفعيل',
      onPress: async () => {
        const { granted } = await registerForPushNotifications(profileId);
        if (granted) onAllowed?.();
      },
    },
  ]);
}

/** Keeps the phone's token current for users who already allowed notifications. */
export async function refreshPushToken(profileId: string): Promise<void> {
  if ((await getNotificationPermissionStatus()) === 'granted') await registerForPushNotifications(profileId);
}

/** Call before signing out, so this phone stops getting the account's messages. */
export async function removePushToken(): Promise<void> {
  if ((await getNotificationPermissionStatus()) !== 'granted') return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) return;
  const remove = async () => {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.from('push_tokens').delete().eq('expo_push_token', token);
    return !error;
  };
  // Offline, the sign-out must still go through.
  const removed = await Promise.race([remove().catch(() => false), new Promise<boolean>((resolve) => setTimeout(resolve, 2500, false))]);
  // The server still knows this phone, so the phone itself stops listening.
  // Signing in registers it again, and reminders set on the phone aren't affected.
  if (!removed) await Notifications.unregisterForNotificationsAsync().catch(() => {});
}

/** After a new password: the phones signed out by it stop getting the
 * account's messages too. Only this phone stays. */
export async function removeOtherPushTokens(profileId: string): Promise<void> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  let mine: string | null = null;
  if (projectId && (await getNotificationPermissionStatus()) === 'granted') {
    mine = await Notifications.getExpoPushTokenAsync({ projectId }).then((t) => t.data, () => null);
  }
  const others = supabase.from('push_tokens').delete().eq('profile_id', profileId);
  await (mine ? others.neq('expo_push_token', mine) : others);
  // This phone's own, in case its token couldn't be read just now.
  if (!mine) await refreshPushToken(profileId);
}

let deliveryListenersAttached = false;

// Hooks the "did this push actually arrive / get opened" signal straight
// from the device, as a supplement to whatever the backend's own delivery
// tracking does server-side. Assumes the push payload's `data` carries a
// `deliveryId` (matching a notification_deliveries.id row — see
// lib/notificationDelivery.ts) and, optionally, a `soundCategory` tag (see
// lib/notificationSounds.ts) for the logged event's props. Both are
// best-effort: a push missing either field is simply not ack'd/tagged,
// nothing breaks.
//
// Idempotent and called automatically from registerForPushNotifications —
// nothing else needs to wire this up.
function attachNotificationDeliveryListeners(): void {
  if (deliveryListenersAttached) return;
  deliveryListenersAttached = true;

  Notifications.addNotificationReceivedListener((event) => {
    const data = event.request.content.data as { deliveryId?: string; soundCategory?: string } | undefined;
    const category = normalizeSoundCategory(data?.soundCategory);
    logEvent('push_notification_received', { category });
    if (data?.deliveryId) ackNotificationDelivered(data.deliveryId);
  });

  Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as
      | { deliveryId?: string; soundCategory?: string }
      | undefined;
    const category = normalizeSoundCategory(data?.soundCategory);
    logEvent('push_notification_opened', { category });
    if (data?.deliveryId) ackNotificationOpened(data.deliveryId);
  });
}
