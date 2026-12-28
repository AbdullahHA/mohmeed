import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// The cards at the top of Home. The dashboard decides which ones show, for how
// long, and when a closed one comes back (0088_home_cards.sql).

export type HomeCardKey =
  | 'new-year'
  | 'ramadan'
  | 'eid-fitr'
  | 'eid-adha'
  | 'founding-day'
  | 'national-day'
  | 'year-wrapped'
  | 'birthday'
  | 'trip-return'
  | 'trip-invite'
  | 'school-holiday'
  | 'document';

export type HomeCardSetting = {
  enabled: boolean;
  /** Days before the occasion that the card starts showing. */
  leadDays: number;
  /** Days it stays, counting the first day of the occasion. */
  lastsDays: number;
  /** Days until a closed card comes back. 0: the next time the app opens. Null: not again. */
  hideDays: number | null;
  /** The occasion's first day when staff moved it, such as after the moon sighting. */
  startOn: string | null;
  /** Staff's own words. What's missing keeps the app's (src/lib/occasions.ts). */
  texts: HomeCardTexts;
};

export type HomeCardTexts = Partial<
  Record<
    'beforeTitle' | 'beforeHeadline' | 'beforeBody' | 'duringTitle' | 'duringSubtitle' | 'duringHeadline' | 'duringBody',
    string
  >
>;

export type HomeCardSettings = Record<HomeCardKey, HomeCardSetting>;

const card = (leadDays: number, lastsDays: number, hideDays: number | null = 3): HomeCardSetting => ({
  enabled: true,
  leadDays,
  lastsDays,
  hideDays,
  startOn: null,
  texts: {},
});

/** Used until the dashboard's choices arrive. Same numbers as the migration,
 * which has no row for the last three. */
export const DEFAULT_HOME_CARDS: HomeCardSettings = {
  'new-year': card(12, 1),
  ramadan: card(14, 3),
  'eid-fitr': card(21, 4),
  'eid-adha': card(21, 4),
  'founding-day': card(10, 1),
  'national-day': card(14, 1),
  'year-wrapped': card(12, 14),
  birthday: card(0, 1, null),
  'trip-return': card(0, 7, null),
  // Once per trip. The trip's page keeps its invite.
  'trip-invite': card(0, 1, null),
  // Families book early. The holidays themselves are a list in the dashboard.
  'school-holiday': card(90, 1, 14),
  // Comes back as another one: see HomeNotices.
  document: card(0, 1, null),
};

/** Which cards were closed, and the day each was: `new-year:2027-01-01` → `2026-12-24`. */
export type ClosedCards = Record<string, string>;

const SETTINGS_KEY = 'yalla-nsafer:home-cards';
const CLOSED_KEY = 'yalla-nsafer:home-cards-closed';

type Row = {
  key: string;
  enabled: boolean;
  lead_days: number;
  lasts_days: number;
  hide_days: number | null;
  /** The last two came with 0092, and a saved copy may be older. */
  start_on?: string | null;
  texts?: HomeCardTexts | null;
};

function fromRows(rows: Row[]): HomeCardSettings {
  const settings = { ...DEFAULT_HOME_CARDS };
  for (const row of rows) {
    if (!(row.key in settings)) continue;
    settings[row.key as HomeCardKey] = {
      enabled: row.enabled,
      leadDays: row.lead_days,
      lastsDays: row.lasts_days,
      hideDays: row.hide_days,
      startOn: row.start_on ?? null,
      texts: row.texts ?? {},
    };
  }
  return settings;
}

// What Home last used, so the page a card opens agrees with the card.
let current = DEFAULT_HOME_CARDS;
export const currentHomeCards = (): HomeCardSettings => current;

/** The dashboard's choices, or the last ones this phone got. */
export async function loadHomeCards(): Promise<HomeCardSettings> {
  const { data, error } = await supabase.from('home_cards').select('*');
  if (!error && data) {
    current = fromRows(data);
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(data)).catch(() => {});
  }
  return current;
}

export async function loadSavedHomeCards(): Promise<{ settings: HomeCardSettings; closed: ClosedCards }> {
  let closed: ClosedCards = {};
  try {
    const [[, saved], [, savedClosed]] = await AsyncStorage.multiGet([SETTINGS_KEY, CLOSED_KEY]);
    if (saved) current = fromRows(JSON.parse(saved));
    if (savedClosed) closed = JSON.parse(savedClosed);
  } catch {
    // Unreadable storage: every card shows with the default choices.
  }
  return { settings: current, closed };
}

export function saveClosedCards(closed: ClosedCards) {
  AsyncStorage.setItem(CLOSED_KEY, JSON.stringify(closed)).catch(() => {});
}

export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Whether a card closed on `closedOn` is still away on `today`, not counting the visit it was closed in. */
export function isStillClosed(closedOn: string | undefined, hideDays: number | null, today: string): boolean {
  if (!closedOn) return false;
  if (hideDays === null) return true;
  return (Date.parse(today) - Date.parse(closedOn)) / 86400000 < hideDays;
}
