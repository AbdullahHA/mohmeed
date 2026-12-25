import { HANDLED_READ_HEADER, supabase } from './supabase';
import { fetchAll } from './fetchAll';

type BanRow = { community_id: string; profile_id: string; created_at: string };
export type Ban = BanRow & { name: string; community_name: string };

/** Who was removed from a community and can't join it again, newest first. */
export async function readBans(): Promise<Ban[] | 'failed'> {
  let rows: BanRow[];
  try {
    rows = await fetchAll<BanRow>((from, to) =>
      supabase
        .from('community_bans')
        .select('community_id,profile_id,created_at')
        .order('created_at', { ascending: false })
        .order('community_id')
        .order('profile_id')
        .range(from, to)
        .setHeader(HANDLED_READ_HEADER, '1')
    );
  } catch {
    return 'failed';
  }
  if (rows.length === 0) return [];
  const [{ data: people }, { data: communities }] = await Promise.all([
    supabase.from('profiles').select('id,name').in('id', [...new Set(rows.map((r) => r.profile_id))]),
    supabase.from('communities').select('id,name').in('id', [...new Set(rows.map((r) => r.community_id))]),
  ]);
  const names = new Map([...(people ?? []), ...(communities ?? [])].map((x) => [x.id as string, x.name as string]));
  return rows.map((r) => ({
    ...r,
    name: names.get(r.profile_id) ?? 'حساب غير معروف',
    community_name: names.get(r.community_id) ?? r.community_id,
  }));
}
