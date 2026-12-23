import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';

/**
 * Your own points as everyone else sees them, so your level is the same on both
 * sides. Null until they load; use computeXp with what's on the phone then.
 */
export function useTravelerPoints(userId: string | undefined): number | null {
  const [points, setPoints] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setPoints(null);
        return;
      }
      let active = true;
      supabase.rpc('traveler_points', { _user_id: userId }).then(({ data }) => {
        if (active && typeof data === 'number') setPoints(data);
      });
      return () => {
        active = false;
      };
    }, [userId])
  );
  return points;
}
