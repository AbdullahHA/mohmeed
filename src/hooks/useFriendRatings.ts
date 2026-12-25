import { useEffect, useState } from 'react';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

/** Which places the people someone knows wrote about: the names, by place. */
export function useFriendRatings(): Record<string, string[]> {
  const { session } = useAuth();
  const { friends, followingIds } = useAppState();
  const [names, setNames] = useState<Record<string, string[]>>({});
  const known = session ? [...new Set([...friends.map((f) => f.id), ...followingIds])].sort().join(',') : '';

  useEffect(() => {
    if (!known) {
      setNames({});
      return;
    }
    let cancelled = false;
    supabase
      .from('place_quick_ratings')
      .select('place_id,user:profiles(name)')
      .in('user_id', known.split(','))
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (cancelled || !data) return;
        const byPlace: Record<string, string[]> = {};
        for (const row of data as unknown as { place_id: string; user: { name: string } | null }[]) {
          if (row.user?.name) (byPlace[row.place_id] ??= []).push(row.user.name);
        }
        setNames(byPlace);
      });
    return () => {
      cancelled = true;
    };
  }, [known]);

  return names;
}

/** "فيه رأي نورة وفهد", "فيه رأي نورة و3 غيرهم من ربعك" */
export function friendsRatedLine(names: string[] | undefined): string | null {
  if (!names?.length) return null;
  if (names.length > 2) return `فيه رأي ${names[0]} و${names.length - 1} غيرهم من ربعك`;
  return `فيه رأي ${names.join(' و')}`;
}
