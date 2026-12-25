import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export type Person = { id: string; name: string; avatarUrl: string | null };

/** Names and photos of the people in a group chat, loaded as they show up. */
export function usePeople(ids: string[]): Record<string, Person> {
  const [people, setPeople] = useState<Record<string, Person>>({});
  const missing = [...new Set(ids)].filter((id) => !people[id]).sort();
  const wanted = missing.join(',');
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    supabase.from('profiles').select('id,name,avatar_url').in('id', wanted.split(',')).then(({ data }) => {
      if (cancelled || !data) return;
      setPeople((prev) => ({
        ...prev,
        // Someone whose account is gone isn't asked for again.
        ...Object.fromEntries(wanted.split(',').map((id) => [id, { id, name: 'عضو', avatarUrl: null }])),
        ...Object.fromEntries(data.map((p: any) => [p.id, { id: p.id, name: p.name || 'عضو', avatarUrl: p.avatar_url ?? null }])),
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [wanted]);
  return people;
}
