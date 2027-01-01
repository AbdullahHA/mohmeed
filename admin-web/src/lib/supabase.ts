import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
}

/** Fired on window when a table read fails. Layout shows a retry banner for it. */
export const LOAD_FAILED_EVENT = 'admin:load-failed';

/** Set on a read whose failure the page handles itself. Never sent to the server. */
export const HANDLED_READ_HEADER = 'x-handled-read';

/** Functions that only read. They are POST requests, like the ones that change something. */
const READ_FUNCTIONS = new Set([
  'admin_check_in_activity', 'admin_growth_stats', 'admin_list_profiles', 'admin_notification_reach', 'admin_push_devices', 'admin_retention',
  'admin_staff_ids', 'admin_stamp_count', 'admin_trip_stats', 'community_member_counts', 'get_published_trip',
]);

// Without this a failed read looks the same as an empty table, and staff
// would take a dropped connection for "no open reports".
const fetchReportingFailedReads: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  const handled = headers.has(HANDLED_READ_HEADER);
  headers.delete(HANDLED_READ_HEADER);
  const method = (init?.method ?? 'GET').toUpperCase();
  const [, called] = /\/rest\/v1\/rpc\/(\w+)/.exec(String(input)) ?? [];
  const isRead = called ? READ_FUNCTIONS.has(called) : (method === 'GET' || method === 'HEAD') && String(input).includes('/rest/v1/');
  const report = () => {
    if (isRead && !handled && !init?.signal?.aborted) window.dispatchEvent(new Event(LOAD_FAILED_EVENT));
  };
  try {
    const response = await fetch(input, { ...init, headers });
    // 406 is .single() finding no row, which is an answer and not a failure.
    if (!response.ok && response.status !== 406) report();
    return response;
  } catch (error) {
    report();
    throw error;
  }
};

export const supabase = createClient(url, anonKey, { global: { fetch: fetchReportingFailedReads } });
