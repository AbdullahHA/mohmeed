import { SLOT_LABELS } from '../components/SlotPicker';
import { daysBetween, parseIsoDate, toIsoDate } from './tripDates';
import type { ItineraryItem, ItinerarySlot } from '../types';

const SLOT_START: Record<ItinerarySlot, number> = {
  breakfast: 8 * 60,
  morning: 9 * 60,
  lunch: 13 * 60,
  afternoon: 14 * 60,
  dinner: 20 * 60,
  evening: 20 * 60 + 1,
};

/** "8:30 ص", how an exact time is saved on a schedule item. */
export function formatClock(date: Date): string {
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'ص' : 'م'}`;
}

/** The part of the day an exact time falls in, for older versions of the app. */
export function slotForTime(date: Date): ItinerarySlot {
  const hours = date.getHours();
  return hours < 12 ? 'morning' : hours < 17 ? 'afternoon' : 'evening';
}

function minutesOf(time: string): number | null {
  const match = time.match(/^(\d{1,2}):(\d{2})\s*(ص|م)?/);
  if (!match) return null;
  const hours = Number(match[1]) % (match[3] ? 12 : 24);
  return (hours + (match[3] === 'م' ? 12 : 0)) * 60 + Number(match[2]);
}

/** The exact time saved on an item, as a Date for the time picker. */
export function parseClock(time: string): Date | null {
  const minutes = minutesOf(time);
  if (minutes === null) return null;
  const date = new Date();
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date;
}

/** When an item with a day and an exact time is, by this phone's clock. Null for the others. */
export function itemStart(item: Pick<ItineraryItem, 'itemDate' | 'time'>): Date | null {
  const day = parseIsoDate(item.itemDate);
  const minutes = minutesOf(item.time);
  if (!day || minutes === null) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
}

/** How an item's time is written when it's saved: the exact time, or the part of the day in words. */
export function writtenTime(time: string | null | undefined, slot: ItinerarySlot | null): string {
  if (time && minutesOf(time) !== null) return time;
  return slot ? SLOT_LABELS[slot] : '—';
}

/** What to show beside an item: its exact time, or the part of the day. */
export function itemTimeLabel(item: Pick<ItineraryItem, 'time' | 'slot'>): string | null {
  if (minutesOf(item.time) !== null) return item.time;
  return item.slot ? SLOT_LABELS[item.slot] : null;
}

/** A day's items from morning to night. Those without a time come last. */
export function sortByTime(items: ItineraryItem[]): ItineraryItem[] {
  const at = (item: ItineraryItem) => minutesOf(item.time) ?? (item.slot ? SLOT_START[item.slot] : Infinity);
  return items
    .map((item, index) => ({ item, index, at: at(item) }))
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at))
    .map(({ item }) => item);
}

const SLOT_END: Record<ItinerarySlot, number> = {
  breakfast: 11 * 60,
  morning: 12 * 60,
  lunch: 16 * 60,
  afternoon: 17 * 60,
  dinner: 24 * 60,
  evening: 24 * 60,
};

/** An item with an exact time stays "next" this long after it, for whoever is running late. */
const GRACE_MINUTES = 60;

function endOf(item: ItineraryItem): number {
  const minutes = minutesOf(item.time);
  if (minutes !== null) return minutes + GRACE_MINUTES;
  return item.slot ? SLOT_END[item.slot] : Infinity;
}

const minutesNow = (now: Date) => now.getHours() * 60 + now.getMinutes();

/** What comes next out of one day's items, or null when the day is over. */
export function nextOfDay(items: ItineraryItem[], now: Date): ItineraryItem | null {
  return sortByTime(items).find((item) => minutesNow(now) < endOf(item)) ?? null;
}

/** Its time has passed, no more than `days` ago. One without a time is over the next day. */
export function isItemOver(item: ItineraryItem, now: Date, days: number): boolean {
  if (!item.itemDate) return false;
  const ago = daysBetween(item.itemDate, toIsoDate(now));
  return ago === 0 ? minutesNow(now) >= endOf(item) : ago > 0 && ago <= days;
}
