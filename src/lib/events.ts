import { supabase } from './supabase';

export type EventRow = {
  id: string;
  name: string;
  city: string;
  category: string;
  starts_at: string;
  ends_at: string;
  official_url: string | null;
  audience: 'public' | 'internal' | 'kids' | 'women_only';
  notify_interested: boolean;
  place_id: string | null;
  // From 0085_event_photo_and_price.sql. Missing until that file is run, which
  // is why the queries ask for every column instead of naming these.
  image_url?: string | null;
  price_from?: number | null;
};

/** Events that haven't ended, soonest first. */
export async function loadUpcomingEvents(): Promise<EventRow[]> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    // Staff accounts can read these two as well.
    .eq('is_draft', false)
    .neq('audience', 'internal')
    .gte('ends_at', new Date().toISOString())
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as EventRow[];
}

const LOCALE = 'ar-SA-u-ca-gregory-nu-latn';

/** "25 ديسمبر", "25 ديسمبر إلى 3 يناير", or "حتى 3 يناير" once it has started. */
export function eventDates(startsAt: string, endsAt: string): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' });
  const start = day(startsAt);
  const end = day(endsAt);
  if (start === end) return start;
  return new Date(startsAt).getTime() < Date.now() ? `حتى ${end}` : `${start} إلى ${end}`;
}

/** The price the team entered, or null when they left it empty. */
export function eventPrice(from: number | null | undefined): string | null {
  if (from === null || from === undefined) return null;
  return Number(from) === 0 ? 'مجاني' : `من ${Number(from)} ريال`;
}
