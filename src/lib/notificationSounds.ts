import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// --- Custom notification sounds, per category ------------------------------
//
// ASSUMPTION (backend piece is being built by a separate agent tonight): the
// push sender is expected to tag every push payload with a `data` field
// — `data.soundCategory` — set to one of the `SoundCategory` keys below, and
// for Android, to also set the Expo push message's own `channelId` field to
// that same key (that's what actually makes Android play a given channel's
// sound; see https://docs.expo.dev/versions/v58.0.0/sdk/notifications/ —
// "Set custom notification sounds on Android"). If the backend sends neither
// field, everything still lands on the 'default' channel/category, so this
// degrades safely until that piece ships.
//
// REAL AUDIO STILL NEEDED: there was no time tonight to source or produce
// distinct sound files, so every category below is wired to the platform's
// own default notification sound as a placeholder (`soundFile: null`). The
// plumbing — channel registration, category registration, payload-tag
// normalization — is real and correct; only the *asset* is a stand-in.
//
// To swap in a real sound for a category later:
//   1. Add the audio file under `assets/sounds/<name>.wav` (iOS also
//      supports .caf/.aiff/.m4r; Android wants a format it can play as a
//      raw resource, .wav/.mp3/.ogg all work).
//   2. Add that path to the `expo-notifications` config plugin's `sounds`
//      array in app.json (this requires a new EAS/dev-client build — flag
//      it, don't just do it).
//   3. Change that category's `soundFile` below from `null` to the file's
//      base name without extension, e.g. `'trip_chime'`.
// Nothing else needs to change — channels get re-created with the new sound
// automatically next launch.
export type SoundCategory = 'default' | 'trip' | 'social' | 'chat' | 'admin';

export const SOUND_CATEGORY_KEYS: SoundCategory[] = ['default', 'trip', 'social', 'chat', 'admin'];

type SoundCategoryConfig = {
  /** Android notification channel id. Also the exact string the backend is
   *  expected to echo back as the push payload's `channelId`/`data.soundCategory`. */
  channelId: string;
  label: string;
  description: string;
  importance: Notifications.AndroidImportance;
  /** Base filename (no extension) of a bundled custom sound, once one exists.
   *  `null` = placeholder, meaning "use the platform's default sound". */
  soundFile: string | null;
};

export const SOUND_CATEGORIES: Record<SoundCategory, SoundCategoryConfig> = {
  default: {
    channelId: 'default',
    label: 'عام',
    description: 'إشعارات عامة من التطبيق',
    importance: Notifications.AndroidImportance.DEFAULT,
    soundFile: null,
  },
  trip: {
    channelId: 'trip',
    label: 'الرحلات',
    description: 'تذكيرات وتحديثات رحلاتك (تسجيل الطيران، المهام، المواعيد)',
    importance: Notifications.AndroidImportance.HIGH,
    soundFile: null, // TODO(real-audio): e.g. 'trip_chime'
  },
  social: {
    channelId: 'social',
    label: 'الأصدقاء والمتابعون',
    description: 'طلبات الصداقة، المتابعون الجدد',
    importance: Notifications.AndroidImportance.DEFAULT,
    soundFile: null, // TODO(real-audio): e.g. 'social_ping'
  },
  chat: {
    channelId: 'chat',
    label: 'محادثات الرحلة',
    description: 'رسائل جديدة في محادثات رحلاتك',
    importance: Notifications.AndroidImportance.HIGH,
    soundFile: null, // TODO(real-audio): e.g. 'chat_pop'
  },
  admin: {
    channelId: 'admin',
    label: 'إعلانات التطبيق',
    description: 'إعلانات وعروض من فريق يلا نسافر',
    importance: Notifications.AndroidImportance.DEFAULT,
    soundFile: null, // TODO(real-audio): e.g. 'admin_announce'
  },
};

const DEFAULT_CATEGORY: SoundCategory = 'default';

/** Coerces an arbitrary server-sent tag (unknown shape until the backend
 *  piece ships) into a known category, falling back to 'default' for
 *  anything unrecognized instead of throwing. */
export function normalizeSoundCategory(value: unknown): SoundCategory {
  if (typeof value === 'string' && (SOUND_CATEGORY_KEYS as string[]).includes(value)) {
    return value as SoundCategory;
  }
  return DEFAULT_CATEGORY;
}

/** The value to put in a locally-scheduled/presented notification's
 *  `content.sound` for this category — iOS-flavored ('default' is a
 *  meaningful literal here, unlike on Android). */
export function getIosContentSound(category: SoundCategory): NonNullable<Notifications.NotificationContentInput['sound']> {
  const file = SOUND_CATEGORIES[category]?.soundFile;
  return file ? `${file}.wav` : 'default';
}

/** The value to put in an Android channel's `sound` field for this
 *  category. Returns `undefined` for the placeholder case — Android treats
 *  an *omitted* key as "use the system default sound"; the literal string
 *  `'default'` is instead resolved as a (nonexistent) raw-resource filename
 *  and would silently fail to attach any sound. */
export function getAndroidChannelSound(category: SoundCategory): string | undefined {
  return SOUND_CATEGORIES[category]?.soundFile ?? undefined;
}

let channelsEnsured = false;

/**
 * Creates (or updates) one Android notification channel per sound category,
 * each with its own importance + sound. No-op on iOS/web: iOS has no
 * channel concept, sound there is set per-notification (`content.sound`) or
 * by the push payload directly.
 *
 * Idempotent per app session — safe to call every time push permission is
 * requested/registered.
 */
export async function ensureNotificationChannelsAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (channelsEnsured) return;
  channelsEnsured = true;
  await Promise.all(
    SOUND_CATEGORY_KEYS.map((key) => {
      const cfg = SOUND_CATEGORIES[key];
      const sound = getAndroidChannelSound(key);
      return Notifications.setNotificationChannelAsync(cfg.channelId, {
        name: cfg.label,
        description: cfg.description,
        importance: cfg.importance,
        ...(sound !== undefined ? { sound } : {}),
      }).catch(() => {
        // Best-effort — a failed channel just means that category's push
        // falls back to the OS default channel, not a crash.
      });
    })
  );
}

let categoriesRegistered = false;

/**
 * Registers one notification "category" identifier per sound category with
 * `setNotificationCategoryAsync`. No actions are attached today — this is
 * forward plumbing so a future interactive notification (e.g. "قبول/رفض" on
 * a trip invite) can reuse these identifiers without another registration
 * pass. Safe no-op if it ever throws (older OS versions, web).
 */
export async function registerNotificationCategoriesAsync(): Promise<void> {
  if (Platform.OS === 'web') return;
  if (categoriesRegistered) return;
  categoriesRegistered = true;
  await Promise.all(
    SOUND_CATEGORY_KEYS.map((key) =>
      Notifications.setNotificationCategoryAsync(key, []).catch(() => {})
    )
  );
}
