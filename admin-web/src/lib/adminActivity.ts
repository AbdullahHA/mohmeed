import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

// Private check-ins and push tokens are readable by owner, mod and support
// only. The charts need just the dates and the person, which these functions
// return for every role.
const rows = <T>(fn: string) =>
  fetchAll<T>(async (from, to) => {
    const { data, error } = await supabase.rpc(fn).order('id').range(from, to);
    return { data: data as T[] | null, error };
  });

export const fetchCheckInActivity = () => rows<{ user_id: string; created_at: string }>('admin_check_in_activity');

export const fetchPushDevices = () => rows<{ profile_id: string; created_at: string }>('admin_push_devices');
