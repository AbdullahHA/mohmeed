import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useAppState } from '../context/AppState';
import type { FeedPost } from '../types';

const FRESH_FOR_MS = 60000;

/** The newest photos from the people I follow. Loaded again on coming back to
 * the page after a minute. What was on screen stays when that fails. */
export default function useFollowingFeed() {
  const { followingIds, loadFollowingFeed } = useAppState();
  const focused = useIsFocused();
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  const loadedAt = useRef(0);
  const following = followingIds.join(',');

  const reload = useCallback(async () => {
    loadedAt.current = Date.now();
    setFailed(false);
    try {
      setPosts(await loadFollowingFeed(4));
    } catch {
      loadedAt.current = 0;
      setFailed(true);
    }
    // loadFollowingFeed asks for whoever is followed now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following]);

  useEffect(() => {
    if (following) void reload();
    else setPosts(null);
  }, [following, reload]);

  useEffect(() => {
    if (!focused || !following) return;
    const refresh = () => {
      if (loadedAt.current && Date.now() - loadedAt.current > FRESH_FOR_MS) void reload();
    };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [focused, following, reload]);

  return { posts, failed, reload };
}
