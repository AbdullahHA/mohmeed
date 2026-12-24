import { SLOT_LABELS } from '../components/SlotPicker';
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

/** What to show beside an item: its exact time, or the part of the day. */
export function itemTimeLabel(item: ItineraryItem): string | null {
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
