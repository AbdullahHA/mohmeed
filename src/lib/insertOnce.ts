import * as Crypto from 'expo-crypto';
import { supabase } from './supabase';

// The id is made on the phone and kept until the server answers. When the reply
// is lost and the person tries again, the same row goes with the same id, so it
// can't be saved twice.
const unanswered = new Map<string, string>();

/** Whether the server answered and refused. Anything else is worth trying again. */
export function isRefused(error: { code?: string } | null): boolean {
  const code = error?.code ?? '';
  return /^[0-9A-Z]{5}$/.test(code) && !/^(08|40|53|57|58)/.test(code);
}

export async function insertOnce(
  table: 'trips' | 'itinerary_items' | 'trip_checklist' | 'trip_documents' | 'support_tickets' | 'support_messages',
  row: Record<string, unknown>,
  columns = '*'
): Promise<{ data: any; error: { code?: string; message: string } | null }> {
  const key = `${table}:${JSON.stringify(row)}`;
  const id = unanswered.get(key) ?? Crypto.randomUUID();
  unanswered.set(key, id);
  let { data, error } = await supabase.from(table).insert({ id, ...row }).select(columns).single();
  // It arrived the first time, and only the reply was lost.
  if (error?.code === '23505') ({ data, error } = await supabase.from(table).select(columns).eq('id', id).single());
  if (!error || isRefused(error)) unanswered.delete(key);
  return { data, error };
}
