import { useCallback, useEffect, useRef, useState } from 'react';
import { POSTS_PAGE, useAppState } from '../context/AppState';
import { Alert } from '../lib/alert';
import { supabase } from '../lib/supabase';
import { loadGuide, type TourGuideRow } from '../lib/tourGuides';
import type { Plan } from '../components/profile/PlanRows';
import type { ProfileHead, TravelPost } from '../types';

/** Everything on someone's page. The top is one request, and the rest follows
 * under it without holding it back. */
export function useProfilePage(userId: string) {
  const { loadProfileHead, loadUserPosts } = useAppState();
  /** Null when the account isn't available to me. */
  const [head, setHead] = useState<ProfileHead | null>(null);
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>('loading');
  const [guide, setGuide] = useState<TourGuideRow | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [posts, setPosts] = useState<TravelPost[] | null>(null);
  const [morePosts, setMorePosts] = useState<'none' | 'some' | 'loading'>('none');
  const [ratedPlaceIds, setRatedPlaceIds] = useState<string[]>([]);
  /** Something under the top didn't arrive. */
  const [partFailed, setPartFailed] = useState(false);
  const requestRef = useRef(0);
  const shownRef = useRef<string | null>(null);

  /** What is already on screen stays while it loads again, and if that fails. */
  const load = useCallback(async () => {
    const request = ++requestRef.current;
    const current = () => request === requestRef.current;
    if (shownRef.current !== userId) setState('loading');
    let top: ProfileHead | null;
    try {
      top = await loadProfileHead(userId);
    } catch {
      if (!current()) return;
      if (shownRef.current === userId) Alert.alert('ما قدرنا نحدّث الصفحة', 'تأكد من النت وحاول مرة ثانية.');
      else setState('failed');
      return;
    }
    if (!current()) return;
    shownRef.current = userId;
    setHead(top);
    setState('ready');
    if (!top) return;
    setPartFailed(false);
    const part = async (work: () => Promise<void>) => {
      try {
        await work();
      } catch {
        if (current()) setPartFailed(true);
      }
    };
    await Promise.all([
      part(async () => {
        const newest = await loadUserPosts(userId);
        if (!current()) return;
        setPosts(newest);
        setMorePosts(newest.length === POSTS_PAGE ? 'some' : 'none');
      }),
      part(async () => {
        const { data, error } = await supabase.rpc('list_published_trips', { _owner_id: userId });
        if (error) throw error;
        if (current()) setPlans((data ?? []) as Plan[]);
      }),
      part(async () => {
        const row = top.guideId ? await loadGuide(top.guideId) : null;
        if (current()) setGuide(row);
      }),
      // For «خبير محلي», which would name a city they keep private.
      part(async () => {
        if (!top.visits) return setRatedPlaceIds([]);
        const { data, error } = await supabase.from('place_quick_ratings').select('place_id').eq('user_id', userId);
        if (!error && current()) setRatedPlaceIds(data.map((r: any) => r.place_id as string));
      }),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    setHead(null);
    setGuide(null);
    setPlans([]);
    setPosts(null);
    void load();
    return () => {
      requestRef.current++;
    };
  }, [load]);

  const loadMorePosts = async () => {
    const last = posts?.[posts.length - 1];
    if (!last || morePosts !== 'some') return;
    const request = requestRef.current;
    setMorePosts('loading');
    try {
      const older = await loadUserPosts(userId, last.createdAt);
      if (request !== requestRef.current) return;
      setPosts((shown) => [...(shown ?? []), ...older.filter((p) => !shown?.some((s) => s.id === p.id))]);
      setMorePosts(older.length === POSTS_PAGE ? 'some' : 'none');
    } catch {
      if (request === requestRef.current) setMorePosts('some');
      Alert.alert('ما قدرنا نحمّل الباقي', 'تأكد من النت وحاول مرة ثانية.');
    }
  };

  /** Shown at once after following or unfollowing. */
  const addFollower = (n: 1 | -1) => setHead((h) => h && { ...h, followers: Math.max(0, h.followers + n) });

  return { head, state, guide, plans, posts, morePosts, loadMorePosts, ratedPlaceIds, partFailed, load, addFollower };
}
