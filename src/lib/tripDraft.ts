import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TravelerType, TripDatesMode, TripNeed } from '../types';

// A guest fills the whole trip form and is only asked for an account when they
// save. Signing up replaces every screen, so the answers wait here and the form
// opens again with them (see App.tsx's linking.getInitialURL).
const KEY = 'pending_trip_draft';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type TripDraft = {
  /** Null for a city that isn't in our list. */
  destinationId: string | null;
  /** Its name as typed. Drafts saved by 1.0.2 don't have it. */
  city?: string;
  datesMode: TripDatesMode;
  startDate: string | null;
  endDate: string | null;
  flexibleMonthIndex: number | null;
  flexibleDays: number;
  travelerType: TravelerType;
  needs: TripNeed[];
  suggestItinerary: boolean;
};

export async function storeTripDraft(draft: TripDraft) {
  await AsyncStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), draft }));
}

async function readTripDraft(): Promise<TripDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const { savedAt, draft } = JSON.parse(raw) as { savedAt: number; draft: TripDraft };
    return Date.now() - savedAt < MAX_AGE_MS ? draft : null;
  } catch {
    return null;
  }
}

export async function hasTripDraft(): Promise<boolean> {
  return (await readTripDraft()) !== null;
}

export async function consumeTripDraft(): Promise<TripDraft | null> {
  const draft = await readTripDraft();
  await AsyncStorage.removeItem(KEY).catch(() => {});
  return draft;
}
