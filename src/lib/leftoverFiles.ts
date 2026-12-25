import { supabase } from './supabase';

/** Removes the photos of deleted trip documents. What couldn't be removed is
 * tried again the next time the app opens. */
export async function clearLeftoverFiles(): Promise<void> {
  const { data } = await supabase.from('leftover_files').select('path').limit(200);
  const paths = (data ?? []).map((row) => row.path as string);
  if (paths.length === 0) return;
  // In this order: the photo can only be removed while its row is here.
  const { error } = await supabase.storage.from('trip-documents').remove(paths);
  if (!error) await supabase.from('leftover_files').delete().in('path', paths);
}
