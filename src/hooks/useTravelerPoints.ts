import { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { saveForAccount } from '../lib/accountData';
import { supabase } from '../lib/supabase';

const pointsKey = (userId: string) => `yalla-nsafer:points:${userId}`;

/**
 * Your own points as everyone else sees them, so your level is the same on both
 * sides. The last answer stays on the phone, or the level would drop without a
 * connection. `basis` changes when something that earns points does.
 */
export function useTravelerPoints(userId: string | undefined, basis: string): number | null {
  const [points, setPoints] = useState<{ userId: string; value: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let active = true;
      const show = (value: unknown) => {
        if (active && typeof value === 'number') setPoints({ userId, value });
      };
      (async () => {
        const saved = await AsyncStorage.getItem(pointsKey(userId)).catch(() => null);
        if (saved) show(Number(saved));
        const { data } = await supabase.rpc('traveler_points', { _user_id: userId });
        show(data);
        if (typeof data === 'number') saveForAccount(userId, pointsKey(userId), String(data)).catch(() => {});
      })();
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, basis])
  );
  return points && points.userId === userId ? points.value : null;
}
