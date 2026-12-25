import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

export type TripStat = { id: string; owner_id: string; destination: string; created_at: string };

/**
 * Who made a trip, where to and when, and nothing else: staff can't open
 * people's trips (0090_release_102.sql). Before that file is run the function
 * doesn't exist, and the table is still readable.
 */
export async function fetchTripStats(): Promise<TripStat[]> {
  const probe = await supabase.rpc('admin_trip_stats').range(0, 0);
  if (probe.error) {
    return fetchAll<TripStat>((from, to) =>
      supabase.from('trips').select('id,owner_id,destination,created_at').order('created_at').order('id').range(from, to)
    );
  }
  return fetchAll<TripStat>((from, to) =>
    supabase.rpc('admin_trip_stats').order('created_at').order('id').range(from, to)
  );
}
