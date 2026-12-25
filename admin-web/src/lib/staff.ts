import { supabase } from './supabase';

/**
 * Accounts of the team, left out of the numbers about travelers. Null until
 * 0094_release_january.sql is run: the numbers then still include the team.
 */
export async function fetchStaffIds(): Promise<Set<string> | null> {
  const { data, error } = await supabase.rpc('admin_staff_ids');
  return error ? null : new Set(data as string[]);
}
