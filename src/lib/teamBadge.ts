import { useEffect, useSyncExternalStore } from 'react';
import { currentAccount } from './accountData';
import { supabase } from './supabase';

// Who carries the team's badge. The owner gives it from the dashboard, and it's
// a handful of people, so the app asks for the list once instead of asking
// about every name it shows.

const FRESH_MS = 10 * 60 * 1000;

let team: ReadonlySet<string> = new Set();
let loadedAt = 0;
let loadedFor: string | null | undefined;
let loading = false;
const listeners = new Set<() => void>();

async function load() {
  const account = currentAccount();
  if (loading || (loadedFor === account && Date.now() - loadedAt < FRESH_MS)) return;
  loading = true;
  const { data, error } = await supabase.from('profiles').select('id').eq('team_badge', true);
  loading = false;
  loadedAt = Date.now();
  loadedFor = account;
  // Without a connection, or on a database without migration 0095, the names
  // show as they did.
  if (error) return;
  team = new Set(data.map((row) => row.id as string));
  listeners.forEach((changed) => changed());
}

function subscribe(changed: () => void) {
  listeners.add(changed);
  return () => {
    listeners.delete(changed);
  };
}

/** Whether this person is from the app's team, as its owner confirmed. */
export function useIsTeam(userId: string | null | undefined): boolean {
  useEffect(() => {
    if (userId) load().catch(() => {});
  }, [userId]);
  return useSyncExternalStore(subscribe, () => !!userId && team.has(userId));
}
