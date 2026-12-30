import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

export type TripStat = { id: string; owner_id: string; destination: string; created_at: string };

/** Who made a trip, where to and when, and nothing else: staff can't open people's trips. */
export const fetchTripStats = () =>
  fetchAll<TripStat>((from, to) => supabase.rpc('admin_trip_stats').order('created_at').order('id').range(from, to));
