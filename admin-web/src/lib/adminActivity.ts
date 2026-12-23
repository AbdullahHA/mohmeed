import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

// Private check-ins and push tokens are readable by owner, mod and support
// only (0084_release_safety.sql). The charts need just the dates and the
// person, which these functions return for every role. Before 0084 is run the
// functions don't exist, and the tables are still open to every admin.
const FUNCTION_MISSING = 'PGRST202';

async function rows<T>(fn: string, table: string, columns: string): Promise<T[]> {
  let source: 'function' | 'table' = 'function';
  return fetchAll<T>(async (from, to) => {
    if (source === 'function') {
      const { data, error } = await supabase.rpc(fn).order('id').range(from, to);
      if (error?.code !== FUNCTION_MISSING) return { data: data as T[] | null, error };
      source = 'table';
    }
    const { data, error } = await supabase.from(table).select(columns).order('id').range(from, to);
    return { data: data as T[] | null, error };
  });
}

export const fetchCheckInActivity = () =>
  rows<{ user_id: string; created_at: string }>('admin_check_in_activity', 'check_ins', 'id,user_id,created_at');

export const fetchPushDevices = () =>
  rows<{ profile_id: string; created_at: string }>('admin_push_devices', 'push_tokens', 'id,profile_id,created_at');
