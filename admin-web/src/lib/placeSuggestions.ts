import { supabase } from './supabase';
import { friendlyDbError } from './friendlyError';

export type SuggestionState = { id: string; name: string; city: string; why: string | null };

/** `gone` when the suggestion went with its writer's account. */
export async function answerSuggestion(id: string, status: 'accepted' | 'rejected'): Promise<'saved' | 'gone' | { error: string }> {
  const { data: me } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from('place_suggestions')
    .update({ status, reviewed_by: me.user?.id, reviewed_at: new Date().toISOString() })
    .eq('id', id)
    .select('id');
  if (error) return { error: friendlyDbError(error) };
  return data.length ? 'saved' : 'gone';
}
