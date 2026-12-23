import { supabase } from './supabase';

/** What the bell on someone's profile tells you about. */
export type PersonAlerts = { posts: boolean; trips: boolean; visits: boolean };

export const NO_ALERTS: PersonAlerts = { posts: false, trips: false, visits: false };

export const hasAlerts = (a: PersonAlerts | null) => !!a && (a.posts || a.trips || a.visits);

/** Null when they can't be read, and until migration 0087 has run. The bell stays hidden then. */
export async function loadPersonAlerts(myId: string, personId: string): Promise<PersonAlerts | null> {
  const { data, error } = await supabase
    .from('person_alerts')
    .select('posts,trips,visits')
    .eq('subscriber_id', myId)
    .eq('person_id', personId)
    .maybeSingle();
  if (error) return null;
  return data ? { posts: data.posts, trips: data.trips, visits: data.visits } : NO_ALERTS;
}

export async function savePersonAlerts(myId: string, personId: string, alerts: PersonAlerts): Promise<boolean> {
  const { error } = hasAlerts(alerts)
    ? await supabase
        .from('person_alerts')
        .upsert({ subscriber_id: myId, person_id: personId, ...alerts }, { onConflict: 'subscriber_id,person_id' })
    : await supabase.from('person_alerts').delete().eq('subscriber_id', myId).eq('person_id', personId);
  return !error;
}
