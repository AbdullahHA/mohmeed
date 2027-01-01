import * as Notifications from 'expo-notifications';
import { ensureNotificationChannelsAsync } from './notificationSounds';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { countOf, TASKS } from './arabicCount';
import { currentAccount } from './accountData';
import { Platform } from 'react-native';
import { getPrayerTimesForDay, PRAYER_LABELS, type PrayerPlace } from './prayerTimes';
import { toIsoDate } from './tripDates';
import { itemStart } from './itineraryTime';
import { isChatOpenWith } from './openChat';
import { nextDocumentReminders } from './personalDocuments';
import type { PersonalDocument, Trip, TripDocument } from '../types';

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data;
    const reading =
      (data?.type === 'direct_message' && isChatOpenWith(data.senderId)) ||
      (data?.type === 'community_reply' && isChatOpenWith(data.communityId)) ||
      (data?.type === 'trip_message' && isChatOpenWith(data.tripId)) ||
      (data?.type === 'guide_message' && isChatOpenWith(data.conversationId));
    return {
      shouldShowBanner: !reading,
      shouldShowList: !reading,
      shouldPlaySound: !reading,
      shouldSetBadge: false,
    };
  },
});

type TripReminderType = 'offline' | 'checklist' | 'flightCheckin' | 'prayer' | 'quickRate';
export type ReminderType = TripReminderType | 'schedule' | 'documents';

export const REMINDER_TYPE_LABELS: Record<ReminderType, string> = {
  offline: 'حمّل رحلتك بدون نت (قبلها بيوم)',
  checklist: 'ناقصك مهام تجهيز (قبل 7 أيام ويوم)',
  flightCheckin: 'تسجيل دخول الطيران (قبل الإقلاع بـ24 ساعة)',
  schedule: 'موعد في جدول رحلتك (قبله بساعة)',
  prayer: 'تذكير الصلاة القادمة',
  quickRate: 'قيّم تجربتك بعد الوصول',
  documents: 'جوازك أو تأشيرتك قربت تنتهي',
};

const SETTINGS_KEY = 'yalla-nsafer:reminder-settings';
const SCHEDULED_KEY_PREFIX = 'yalla-nsafer:reminder-ids:';
/** An event's reminder, among the trips' ids. */
const EVENT_PREFIX = 'event-';
/** Where the document reminders sit, next to the trips' ids. */
const DOCUMENTS = 'documents';
/** And the ones for the schedules of all the trips. */
const SCHEDULE = 'schedule';
const MAX_PER_DAY = 6;
/** Prayer reminders are set for a few days, and more are added every time the app opens. */
const PRAYER_DAYS = 5;
/** What an iPhone keeps for the whole app. It drops the rest without saying. */
const PHONE_KEEPS = 64;
/** Prayers stop here, which leaves room for the documents and for another
 * trip's flight. */
const PRAYERS_FILL_UP_TO = 50;

const DEFAULT_SETTINGS: Record<ReminderType, boolean> = {
  offline: true,
  checklist: true,
  flightCheckin: true,
  schedule: true,
  prayer: false,
  quickRate: true,
  documents: true,
};

export async function getReminderSettings(): Promise<Record<ReminderType, boolean>> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function setReminderEnabled(type: ReminderType, enabled: boolean): Promise<void> {
  const current = await getReminderSettings();
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...current, [type]: enabled }));
  if (enabled || Platform.OS === 'web') return;
  // Turning one on needs the trips, and is done by refreshReminders in
  // AppState. Turning one off only has to reach the ones already waiting.
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.content.data?.type === type)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {}))
  );
}

// Only looks. iPhone asks once in a lifetime, and maybeRequestPushPermission
// does it at a moment that explains why, where «لاحقًا» keeps the question.
async function isAllowed(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted';
}

type Candidate = { type: TripReminderType; at: Date; title: string; body: string };

const PRIORITY: Record<TripReminderType, number> = {
  offline: 0,
  checklist: 1,
  flightCheckin: 2,
  quickRate: 3,
  prayer: 4,
};

export async function cancelTripReminders(tripId: string, keep: string[] = []): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(SCHEDULED_KEY_PREFIX + tripId);
    if (raw) {
      const ids: string[] = JSON.parse(raw);
      await Promise.all(
        ids.filter((id) => !keep.includes(id)).map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {}))
      );
    }
  } catch {
    // ignore
  }
  const key = SCHEDULED_KEY_PREFIX + tripId;
  await (keep.length > 0 ? AsyncStorage.setItem(key, JSON.stringify(keep)) : AsyncStorage.removeItem(key)).catch(() => {});
}

/** Schedule reminders fill what the other kinds leave. When one of those needs
 * the place, the furthest in the schedule go. */
async function makeRoomFor(count: number): Promise<void> {
  const waiting = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const over = waiting.length + count - PHONE_KEEPS;
  if (over <= 0) return;
  const furthest = waiting
    .filter((n) => n.content.data?.type === 'schedule')
    .sort((a, b) => Number(b.content.data?.at) - Number(a.content.data?.at))
    .slice(0, over);
  await Promise.all(furthest.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
}

/** The flight reminders already waiting for a trip. */
async function waitingFlightReminders(tripId: string): Promise<string[]> {
  if (Platform.OS === 'web') return [];
  const waiting = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  return waiting
    .filter((n) => n.content.data?.tripId === tripId && n.content.data?.type === 'flightCheckin')
    .map((n) => n.identifier);
}

/** For signing out: the next person on this phone shouldn't get these. A guest
 * can only have set the ones of events, and keeps them. */
export async function cancelAllTripReminders(keepEvents = false): Promise<void> {
  const ids = (await AsyncStorage.getAllKeys())
    .filter((k) => k.startsWith(SCHEDULED_KEY_PREFIX))
    .map((k) => k.slice(SCHEDULED_KEY_PREFIX.length))
    .filter((id) => !(keepEvents && id.startsWith(EVENT_PREFIX)));
  await Promise.all(ids.map((id) => cancelTripReminders(id)));
}

/** What the reminders of a trip were set for. The number goes up when how
 * they're set changes, so the ones already waiting are set again. */
const reminderBasis = (trip: Trip, settings: Record<ReminderType, boolean>) => {
  const kinds = (Object.keys(settings) as ReminderType[]).filter((type) => settings[type] && type !== 'documents' && type !== 'schedule').sort();
  // Set again each day it needs more prayers.
  const day = settings.prayer && prayerDays(trip).length > 0 ? `|${toIsoDate(new Date())}` : '';
  return `2|${trip.startDate}|${trip.endDate}|${trip.checklist.filter((c) => !c.done).length}|${kinds.join(',')}${day}`;
};

/** The days of a trip that are close enough to set prayers for. */
function prayerDays(trip: Trip): Date[] {
  const today = new Date();
  return Array.from({ length: PRAYER_DAYS }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 9)).filter(
    (day) => toIsoDate(day) >= trip.startDate && toIsoDate(day) <= trip.endDate
  );
}

// One at a time: two runs for the same trip would leave every reminder twice.
let reminderQueue: Promise<unknown> = Promise.resolve();
function inTurn(work: () => Promise<void>): Promise<void> {
  const run = reminderQueue.then(work);
  reminderQueue = run.catch(() => {});
  return run;
}

/** `flightDocuments` is null when they couldn't be read: the flight reminders
 * already set stay as they are. */
export function scheduleTripReminders(
  trip: Trip,
  flightDocuments: Pick<TripDocument, 'startsAt'>[] | null,
  coordinate: PrayerPlace | null
): Promise<void> {
  return inTurn(() => setTripReminders(trip, flightDocuments, coordinate));
}

/** After the trips were loaded: someone else may have moved, deleted or
 * finished packing for one, and this phone still holds its old reminders.
 * `flightsOf` is for when a kind of reminder was turned on, which also needs
 * the flights. */
export function refreshTripReminders(
  trips: Trip[],
  coordinateOf: (trip: Trip) => PrayerPlace | null,
  flightsOf?: (trip: Trip) => Promise<Pick<TripDocument, 'startsAt'>[] | null>
): Promise<void> {
  return inTurn(async () => {
    if (Platform.OS === 'web') return;
    const waiting = await Notifications.getAllScheduledNotificationsAsync();
    const setFor = new Map<string, unknown>();
    for (const { content } of waiting) {
      if (typeof content.data?.tripId !== 'string' || content.data.type === 'schedule') continue;
      if (content.data.type !== 'flightCheckin' || !setFor.has(content.data.tripId)) setFor.set(content.data.tripId, content.data.basis);
    }
    for (const tripId of setFor.keys()) {
      if (!trips.some((t) => t.id === tripId)) await cancelTripReminders(tripId);
    }
    const today = toIsoDate(new Date());
    const settings = await getReminderSettings();
    // Prayers take what's left, so the trips that need them go last.
    const prayersLast = [...trips].sort((a, b) => Number(prayerDays(a).length > 0) - Number(prayerDays(b).length > 0));
    for (const trip of prayersLast) {
      const upcoming = /^\d{4}-\d{2}-\d{2}$/.test(trip.endDate) && trip.endDate >= today;
      if ((upcoming || setFor.has(trip.id)) && setFor.get(trip.id) !== reminderBasis(trip, settings)) {
        const flights = flightsOf ? await flightsOf(trip).catch(() => null) : null;
        await setTripReminders(trip, flights, coordinateOf(trip));
      }
    }
  });
}

async function setTripReminders(
  trip: Trip,
  flightDocuments: Pick<TripDocument, 'startsAt'>[] | null,
  coordinate: PrayerPlace | null
): Promise<void> {
  const account = currentAccount();
  const kept = flightDocuments ? [] : await waitingFlightReminders(trip.id);
  await cancelTripReminders(trip.id, kept);
  if (Platform.OS === 'web') return;

  if (!(await isAllowed())) return;

  const settings = await getReminderSettings();
  const now = Date.now();
  const hasRealDates = /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(trip.endDate);
  const candidates: Candidate[] = [];

  if (hasRealDates) {
    const start = new Date(`${trip.startDate}T09:00:00`);
    const end = new Date(`${trip.endDate}T20:00:00`);

    if (settings.offline) {
      candidates.push({
        type: 'offline',
        at: new Date(start.getTime() - 24 * 3600 * 1000),
        title: 'حمّل رحلتك بدون نت',
        body: `رحلتك إلى ${trip.destination} تبدأ بكرة. افتح جدولها الحين عشان يتحفظ على جهازك.`,
      });
    }

    const incomplete = trip.checklist.filter((c) => !c.done).length;
    if (settings.checklist && incomplete > 0) {
      [7, 1].forEach((daysBefore) => {
        candidates.push({
          type: 'checklist',
          at: new Date(start.getTime() - daysBefore * 24 * 3600 * 1000),
          title: 'ناقصك تجهيزات',
          body: `باقي ${countOf(incomplete, TASKS)} في قائمة تجهيز رحلة ${trip.destination}.`,
        });
      });
    }

    if (settings.quickRate) {
      candidates.push({
        type: 'quickRate',
        at: end,
        title: `كيف كانت ${trip.destination}؟`,
        body: 'قيّم تجربتك بأقل من 5 ثواني.',
      });
    }

    if (settings.prayer && coordinate) {
      for (const d of prayerDays(trip)) {
        const times = getPrayerTimesForDay(coordinate, d);
        (['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).forEach((name) => {
          candidates.push({
            type: 'prayer',
            at: new Date(times[name].getTime() - 10 * 60 * 1000),
            title: `اقترب وقت ${PRAYER_LABELS[name]}`,
            body: 'باقي 10 دقائق على الأذان.',
          });
        });
      }
    }
  }

  if (settings.flightCheckin) {
    flightDocuments?.forEach((doc) => {
      if (!doc.startsAt) return;
      const departure = new Date(doc.startsAt);
      if (Number.isNaN(departure.getTime())) return;
      candidates.push({
        type: 'flightCheckin',
        at: new Date(departure.getTime() - 24 * 3600 * 1000),
        title: 'سجّل دخول رحلتك',
        body: 'رحلة طيرانك تقلع بعد 24 ساعة. لا تنسى تسجيل الدخول.',
      });
    });
  }

  const future = candidates.filter((c) => c.at.getTime() > now);

  const byDay = new Map<string, Candidate[]>();
  future.forEach((c) => {
    const key = toIsoDate(c.at);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push(c);
  });
  let final: Candidate[] = [];
  byDay.forEach((list) => {
    list.sort((a, b) => PRIORITY[a.type] - PRIORITY[b.type]);
    final.push(...list.slice(0, MAX_PER_DAY));
  });
  const waiting = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const others = waiting.filter((n) => n.content.data?.type !== 'documents' && n.content.data?.type !== 'schedule').length + final.filter((c) => c.type !== 'prayer').length;
  const prayers = final.filter((c) => c.type === 'prayer').sort((a, b) => a.at.getTime() - b.at.getTime());
  const dropped = new Set(prayers.slice(Math.max(0, PRAYERS_FILL_UP_TO - others)));
  final = final.filter((c) => !dropped.has(c));

  const basis = reminderBasis(trip, settings);
  await makeRoomFor(final.length);
  const ids = [...kept];
  for (const c of final) {
    if (currentAccount() !== account) break;
    const id = await Notifications.scheduleNotificationAsync({
      content: { title: c.title, body: c.body, data: { tripId: trip.id, type: c.type, basis } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: c.at },
    });
    ids.push(id);
  }
  if (ids.length > 0) {
    await AsyncStorage.setItem(SCHEDULED_KEY_PREFIX + trip.id, JSON.stringify(ids));
  }
  // Signed out while these were being set.
  if (currentAccount() !== account) await cancelTripReminders(trip.id);
}

/** Before a passport or a visa runs out. Kept like a trip's reminders, so
 * signing out removes them too. */
export function refreshDocumentReminders(documents: PersonalDocument[], trips: Trip[]): Promise<void> {
  return inTurn(async () => {
    if (Platform.OS === 'web') return;
    const account = currentAccount();
    const { documents: enabled } = await getReminderSettings();
    const wanted = enabled && account && (await isAllowed()) ? nextDocumentReminders(documents, trips) : [];
    const basis = JSON.stringify(wanted.map((r) => [r.at.getTime(), r.body]));
    const waiting = (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n.content.data?.type === 'documents');
    if (waiting.length === wanted.length && waiting.every((n) => n.content.data?.basis === basis)) return;
    await cancelTripReminders(DOCUMENTS);
    await makeRoomFor(wanted.length);
    const ids: string[] = [];
    for (const { at, title, body } of wanted) {
      if (currentAccount() !== account) break;
      ids.push(
        await Notifications.scheduleNotificationAsync({
          content: { title, body, data: { type: 'documents', basis } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
        })
      );
    }
    if (ids.length > 0) await AsyncStorage.setItem(SCHEDULED_KEY_PREFIX + DOCUMENTS, JSON.stringify(ids));
    if (currentAccount() !== account) await cancelTripReminders(DOCUMENTS);
  });
}

const HOUR = 3600 * 1000;

/** An hour before, or null once that has passed. */
export function scheduleReminderTime(start: Date | null, now = Date.now()): Date | null {
  return start && start.getTime() - HOUR > now ? new Date(start.getTime() - HOUR) : null;
}

/** What to say before each item of these trips, the nearest first. An item left
 * on a day its trip no longer has shows without a day, so it has no reminder. */
export function nextScheduleReminders(trips: Trip[], now = Date.now()) {
  return trips
    .flatMap((trip) =>
      trip.itinerary.flatMap((item) => {
        const at = scheduleReminderTime(itemStart(item), now);
        if (!at || !item.itemDate || item.itemDate < trip.startDate || item.itemDate > trip.endDate) return [];
        return [{ itemId: item.id, tripId: trip.id, day: item.itemDate, at, title: 'موعدك بعد ساعة', body: `${item.title} الساعة ${item.time}` }];
      })
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Whether a schedule item gets its reminder on this phone. */
export async function areScheduleRemindersOn(): Promise<boolean> {
  return Platform.OS !== 'web' && (await getReminderSettings()).schedule && (await isAllowed());
}

/** After anything changed in the trips. What didn't change stays as it is, the
 * rest is set again or removed. Kept like a trip's reminders, so signing out
 * removes them too. */
export function refreshScheduleReminders(trips: Trip[]): Promise<void> {
  return inTurn(async () => {
    if (Platform.OS === 'web') return;
    const account = currentAccount();
    const on = !!account && (await areScheduleRemindersOn());
    const waiting = await Notifications.getAllScheduledNotificationsAsync();
    const mine = waiting.filter((n) => n.content.data?.type === 'schedule');
    const room = Math.max(0, PHONE_KEEPS - (waiting.length - mine.length));
    const wanted = new Map(
      (on ? nextScheduleReminders(trips).slice(0, room) : []).map((r) => [JSON.stringify([r.itemId, r.tripId, r.at.getTime(), r.body]), r])
    );
    if (mine.length === 0 && wanted.size === 0) return;

    const ids: string[] = [];
    for (const { identifier, content } of mine) {
      if (wanted.delete(String(content.data?.basis))) ids.push(identifier);
      else await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});
    }
    for (const [basis, { tripId, day, at, title, body }] of wanted) {
      if (currentAccount() !== account) break;
      ids.push(
        await Notifications.scheduleNotificationAsync({
          content: { title, body, data: { type: 'schedule', tripId, day, at: at.getTime(), basis } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
        })
      );
    }
    await AsyncStorage.setItem(SCHEDULED_KEY_PREFIX + SCHEDULE, JSON.stringify(ids));
    if (currentAccount() !== account) await cancelTripReminders(SCHEDULE);
  });
}

type RemindedEvent = { id: string; name: string; startsAt: string; about: string };
const eventKey = (eventId: string) => EVENT_PREFIX + eventId;

/** Six in the evening of the day before, or null once that has passed. */
export function eventReminderTime(startsAt: string): Date | null {
  const start = new Date(startsAt);
  const at = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 18);
  return at.getTime() > Date.now() ? at : null;
}

export async function hasEventReminder(eventId: string): Promise<boolean> {
  return (await AsyncStorage.getItem(SCHEDULED_KEY_PREFIX + eventKey(eventId))) !== null;
}

/** The day before an event. Asks for notifications when nobody has yet. Kept
 * like a trip's reminders, so signing out removes it too. */
export async function remindAboutEvent(event: RemindedEvent): Promise<'set' | 'denied' | 'failed'> {
  const at = eventReminderTime(event.startsAt);
  if (!at || Platform.OS === 'web') return 'failed';
  let result: 'set' | 'denied' | 'failed' = 'failed';
  await inTurn(async () => {
    // Android 13 only shows its question once a channel exists.
    await ensureNotificationChannelsAsync();
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') {
      result = 'denied';
      return;
    }
    await makeRoomFor(1);
    const id = await Notifications.scheduleNotificationAsync({
      content: { title: `بكرة: ${event.name}`, body: event.about, data: { type: 'event', eventId: event.id } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
    // A full phone drops it without saying.
    const waiting = await Notifications.getAllScheduledNotificationsAsync();
    if (!waiting.some((n) => n.identifier === id)) return;
    await AsyncStorage.setItem(SCHEDULED_KEY_PREFIX + eventKey(event.id), JSON.stringify([id]));
    result = 'set';
  }).catch(() => {});
  return result;
}

export function cancelEventReminder(eventId: string): Promise<void> {
  return inTurn(() => cancelTripReminders(eventKey(eventId)));
}
