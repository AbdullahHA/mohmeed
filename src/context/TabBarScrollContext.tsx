import { Animated } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

// Shared scroll-direction tracker for the 5 main tab screens + CustomTabBar.
// A module-level singleton (same pattern as src/lib/pendingDeepLink.ts) is
// simpler here than threading a context through RootNavigator: the tab bar
// and the 5 screens are all mounted together under the same bottom-tab
// navigator for the lifetime of a signed-in session, so there's only ever
// one "current" scroll-collapse state to share.
//
// `tabBarCollapsedValue` is the animated 0 (full pill) -> 1 (collapsed
// single-icon button) value CustomTabBar interpolates for its spring
// transition. `subscribeTabBarCollapsed` gives CustomTabBar the plain
// boolean transition too (for `pointerEvents`, which an Animated.Value can't
// drive) without it having to re-derive the threshold logic itself.
export const tabBarCollapsedValue = new Animated.Value(0);

const EXPAND_NEAR_TOP_PX = 20;
const DIRECTION_THRESHOLD_PX = 14;

let collapsed = false;
let lastDirectionChangeY = 0;
let lastKnownY = 0;
const listeners = new Set<(collapsed: boolean) => void>();

function setCollapsed(next: boolean) {
  if (next === collapsed) return;
  collapsed = next;
  Animated.spring(tabBarCollapsedValue, {
    toValue: next ? 1 : 0,
    useNativeDriver: false,
    bounciness: 6,
    speed: 14,
  }).start();
  listeners.forEach((listener) => listener(next));
}

export function subscribeTabBarCollapsed(listener: (collapsed: boolean) => void): () => void {
  listeners.add(listener);
  listener(collapsed);
  return () => {
    listeners.delete(listener);
  };
}

// Fed by each screen's onScroll (see useTabBarScroll below). Ignores jitter
// under DIRECTION_THRESHOLD_PX of net movement since the last direction
// change, and always forces the pill back open near the top of the content
// so it never gets stuck collapsed on a short or just-refreshed screen.
export function reportTabBarScroll(offsetY: number) {
  const y = Math.max(0, offsetY);
  lastKnownY = y;
  if (y <= EXPAND_NEAR_TOP_PX) {
    lastDirectionChangeY = y;
    setCollapsed(false);
    return;
  }
  const delta = y - lastDirectionChangeY;
  if (delta > DIRECTION_THRESHOLD_PX) {
    lastDirectionChangeY = y;
    setCollapsed(true);
  } else if (delta < -DIRECTION_THRESHOLD_PX) {
    lastDirectionChangeY = y;
    setCollapsed(false);
  }
}

// Used when the collapsed floating button is tapped: re-expands immediately
// without waiting for the next scroll event to cross the threshold.
export function expandTabBar() {
  lastDirectionChangeY = lastKnownY;
  setCollapsed(false);
}

// One `onScroll` handler each of the 5 main tab screens attaches to their
// existing top-level ScrollView/FlatList (together with
// `scrollEventThrottle={16}`, matching this throttle). Cheap enough to run
// every scroll frame on the JS thread — a couple of number comparisons, no
// state and no re-render in the screen itself.
export function useTabBarScroll() {
  return (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    reportTabBarScroll(event.nativeEvent.contentOffset.y);
  };
}
