import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Text from '../components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { colors as lightColors, fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useChats } from '../context/ChatsContext';
import { useTheme } from '../context/ThemeContext';
import { expandTabBar, subscribeTabBarCollapsed, tabBarCollapsedValue } from '../context/TabBarScrollContext';
import type { MainTabParamList } from './types';

// iPhone-style frosted glass: a system blur material (UIVisualEffectView on
// iOS, backdrop-filter on web) with a light tint, a white rim and a soft top
// sheen. `expo-glass-effect`'s GlassView previously crashed on device in
// builds 12-13 (TestFlight crash: "لما اغير خيارات الايقونات يقفل التطبيق
// فجأة" — the tab bar area closing the app). It's reintroduced below, but
// only behind isGlassEffectAPIAvailable() (added upstream specifically
// because some iOS versions/betas lack the underlying API and crash without
// this check — https://github.com/expo/expo/issues/40911, most likely the
// actual cause of builds 12-13's crash) AND a try/catch around the module's
// own require — see getGlassEffectModule() below. BlurView is still the
// fallback for every case where either check fails, so nothing changes
// there.
// Each mode has its own glass. The light one in dark mode turned into a gray
// slab where neither the icons nor the blue tab could be read.
const GLASS = {
  light: {
    blur: 'systemThinMaterialLight',
    inactive: '#3A4352',
    fill: Platform.OS === 'android' ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.12)',
    sheen: ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)'],
    rim: 'rgba(255,255,255,0.7)',
    pill: 'rgba(1,81,227,0.12)',
    pillRim: 'rgba(255,255,255,0.8)',
  },
  dark: {
    blur: 'systemThinMaterialDark',
    inactive: '#c3cadc',
    fill: Platform.OS === 'android' ? 'rgba(24,32,58,0.94)' : 'rgba(24,32,58,0.6)',
    sheen: ['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)'],
    rim: 'rgba(255,255,255,0.16)',
    pill: 'rgba(131,176,255,0.18)',
    pillRim: 'rgba(131,176,255,0.3)',
  },
} as const;
const PILL_INSET = 4;
// Roughly the bar's own height; the fade behind it starts at its top edge.
const BAR_HEIGHT = 70;
const FLOATING_SIZE = 56;

// Lazily (and defensively) loads expo-glass-effect. A static top-level
// `import` resolves the native module at import time, which would throw on
// any build compiled before this feature shipped, so this is a
// dynamic `require` inside a try/catch, called from inside the component
// (never at module-eval time), and cached after the first call.
type GlassEffectModule = {
  GlassView: React.ComponentType<{
    glassEffectStyle?: 'clear' | 'regular' | 'none';
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
  }>;
  isGlassEffectAPIAvailable: () => boolean;
};
let glassEffectModule: GlassEffectModule | null | undefined;
const getGlassEffectModule = (): GlassEffectModule | null => {
  if (glassEffectModule !== undefined) return glassEffectModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-glass-effect');
    glassEffectModule = { GlassView: mod.GlassView, isGlassEffectAPIAvailable: mod.isGlassEffectAPIAvailable };
  } catch {
    glassEffectModule = null;
  }
  return glassEffectModule;
};

const TAB_ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Discover: 'compass-outline',
  Trips: 'briefcase-outline',
  Home: 'home-outline',
  Chat: 'chatbubbles-outline',
  Profile: 'person-outline',
};

const TAB_ACTIVE_ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Discover: 'compass',
  Trips: 'briefcase',
  Home: 'home',
  Chat: 'chatbubbles',
  Profile: 'person',
};

const TAB_LABELS: Record<keyof MainTabParamList, string> = {
  Discover: 'اكتشف',
  Trips: 'رحلاتي',
  Home: 'الرئيسية',
  Chat: 'المحادثة',
  Profile: 'حسابي',
};

export default function CustomTabBar({ state, navigation }: BottomTabBarProps) {
  const { colors, scheme } = useTheme();
  const glass = GLASS[scheme];
  const styles = useMemo(() => createStyles(colors, GLASS[scheme]), [colors, scheme]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { unreadTotal } = useChats();
  // Sits just above the home indicator. The full inset left a wide strip of
  // the page showing under the bar.
  const bottomGap = Math.max(insets.bottom - 14, spacing.md);
  const fadeHeight = BAR_HEIGHT + bottomGap;
  const layoutsRef = useRef<Array<{ x: number; width: number } | undefined>>([]);
  const [pillReady, setPillReady] = useState(false);
  const translateX = useRef(new Animated.Value(0)).current;
  const pillWidth = useRef(new Animated.Value(0)).current;
  // Tracks the previously-focused tab index so the effect below can tell an
  // actual tab switch apart from the initial mount.
  const prevIndexRef = useRef(state.index);

  // Collapses the full pill down to a single floating icon button while the
  // active screen is scrolled down (see TabBarScrollContext) — `isCollapsed`
  // drives `pointerEvents` (which an Animated.Value can't), while
  // `tabBarCollapsedValue` itself drives the spring transition below.
  const [isCollapsed, setIsCollapsed] = useState(false);
  useEffect(() => subscribeTabBarCollapsed(setIsCollapsed), []);

  // See the safety note above getGlassEffectModule(): only render GlassView
  // when the module loaded AND the device itself reports the Liquid Glass
  // API as available. Anything else — the require throwing, the check
  // throwing, the check returning false (older iOS, Android, web, or an iOS
  // 26 beta without the API) — falls back to the untouched BlurView path.
  //
  // Temporarily forced off (2026-12-22): reproduced an instant app exit
  // right as this tab bar mounts, on the exact same build/device class as
  // the documented builds-12-13 TestFlight crash this guard was meant to
  // prevent — isGlassEffectAPIAvailable() returning true here evidently
  // isn't enough to keep GlassView itself from crashing the whole process
  // (a native crash isn't catchable from JS, so the try/catches below can't
  // stop it either). Falling back to BlurView unconditionally until this
  // gets proper TestFlight verification on real hardware across iOS
  // versions — flip this back to true once that's done.
  const LIQUID_GLASS_ENABLED = false;
  const glassAvailable = useMemo(() => {
    if (!LIQUID_GLASS_ENABLED) return false;
    const mod = getGlassEffectModule();
    if (!mod) return false;
    try {
      return mod.isGlassEffectAPIAvailable();
    } catch {
      return false;
    }
  }, []);
  const GlassView = glassAvailable ? getGlassEffectModule()?.GlassView ?? null : null;

  const moveTo = (index: number, animated: boolean) => {
    const layout = layoutsRef.current[index];
    if (!layout) return;
    const x = layout.x + PILL_INSET;
    const width = layout.width - PILL_INSET * 2;
    if (!animated) {
      translateX.setValue(x);
      pillWidth.setValue(width);
      setPillReady(true);
      return;
    }
    Animated.parallel([
      Animated.spring(translateX, { toValue: x, useNativeDriver: false, bounciness: 6, speed: 14 }),
      Animated.spring(pillWidth, { toValue: width, useNativeDriver: false, bounciness: 6, speed: 14 }),
    ]).start();
  };

  useEffect(() => {
    if (pillReady) moveTo(state.index, true);
    // `tabBarCollapsedValue`/`collapsed` in TabBarScrollContext is a single
    // module-level value shared by all 5 main screens (see that file's
    // header comment), fed only by each screen's own onScroll. Screens stay
    // mounted across tab switches, so if the bar was left collapsed on the
    // tab the user is leaving (e.g. scrolled down on Home), switching to a
    // tab that never fires a scroll event itself — either because its
    // content is shorter than the viewport, or because it's still sitting at
    // whatever offset it was left at without the user scrolling again right
    // away — would otherwise leave the bar stuck collapsed with no onScroll
    // ever coming in to clear it. Force it back open on every real tab
    // change (guarded by prevIndexRef so this doesn't also fire on initial
    // mount, when it's already expanded by default); the newly-focused
    // screen's own next scroll event will re-collapse it if appropriate.
    if (prevIndexRef.current !== state.index) {
      prevIndexRef.current = state.index;
      expandTabBar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.index]);

  const handleTabLayout = (index: number) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    layoutsRef.current[index] = { x, width };
    if (index === state.index) moveTo(index, pillReady);
  };

  // Full pill fades/shrinks out as tabBarCollapsedValue goes 0 -> 1; the
  // floating button does the reverse — both driven by the same value so
  // they're always in sync, same spring params as moveTo() above.
  const pillAnimatedStyle = {
    opacity: tabBarCollapsedValue.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [{ scale: tabBarCollapsedValue.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] }) }],
  };
  const floatingAnimatedStyle = {
    opacity: tabBarCollapsedValue,
    transform: [{ scale: tabBarCollapsedValue.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
  };

  const activeRoute = state.routes[state.index];
  const activeName = activeRoute.name as keyof MainTabParamList;

  const handleCollapsedPress = () => {
    expandTabBar();
    if (activeRoute.name !== 'Home') {
      navigation.navigate('Home');
    }
  };

  const barInner = (
    <>
      <View pointerEvents="none" style={styles.tint} />
      <LinearGradient
        pointerEvents="none"
        colors={glass.sheen}
        locations={[0, 0.55]}
        style={StyleSheet.absoluteFill}
      />
      {pillReady ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.activePill, { width: pillWidth, transform: [{ translateX }] }]}
        />
      ) : null}
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const name = route.name as keyof MainTabParamList;

        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <TouchableOpacity
            key={route.key}
            onPress={onPress}
            onLayout={handleTabLayout(index)}
            activeOpacity={0.7}
            style={styles.tabItem}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={name === 'Chat' && unreadTotal > 0 ? `${TAB_LABELS[name]}، غير مقروء ${unreadTotal}` : TAB_LABELS[name]}
          >
            <View>
              <Ionicons
                name={isFocused ? TAB_ACTIVE_ICONS[name] : TAB_ICONS[name]}
                size={iconSize.lg}
                color={isFocused ? colors.primaryInk : glass.inactive}
              />
              {name === 'Chat' && unreadTotal > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>{unreadTotal > 99 ? '99+' : unreadTotal}</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.label, isFocused && styles.activeLabel]}>
              {TAB_LABELS[name]}
            </Text>
          </TouchableOpacity>
        );
      })}
    </>
  );

  return (
    <View
      style={[
        styles.wrapper,
        { paddingBottom: bottomGap, paddingLeft: insets.left + spacing.lg, paddingRight: insets.right + spacing.lg },
      ]}
      pointerEvents="box-none"
    >
      <Animated.View pointerEvents="none" style={[styles.fade, { height: fadeHeight, opacity: pillAnimatedStyle.opacity }]}>
        <LinearGradient
          colors={[`${colors.background}00`, colors.background, colors.background]}
          locations={[0, (BAR_HEIGHT * 0.6) / fadeHeight, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View pointerEvents={isCollapsed ? 'none' : 'auto'} style={[styles.shadow, pillAnimatedStyle]}>
        {GlassView ? (
          <GlassView glassEffectStyle="regular" style={styles.bar}>
            {barInner}
          </GlassView>
        ) : (
          <BlurView intensity={80} tint={glass.blur} style={styles.bar}>
            {barInner}
          </BlurView>
        )}
      </Animated.View>
      <Animated.View
        pointerEvents={isCollapsed ? 'auto' : 'none'}
        style={[
          styles.floatingShadow,
          { bottom: bottomGap, right: Math.max(insets.right, (width - maxWidth.page) / 2) + spacing.lg },
          floatingAnimatedStyle,
        ]}
      >
        <TouchableOpacity activeOpacity={0.8} onPress={handleCollapsedPress} style={styles.floatingTouchable} accessibilityRole="button" accessibilityLabel="إظهار شريط التنقل">
          {GlassView ? (
            <GlassView glassEffectStyle="regular" style={styles.floatingButton}>
              <Ionicons name={TAB_ACTIVE_ICONS[activeName]} size={iconSize.lg} color={colors.primaryInk} />
            </GlassView>
          ) : (
            <BlurView intensity={80} tint={glass.blur} style={styles.floatingButton}>
              <Ionicons name={TAB_ACTIVE_ICONS[activeName]} size={iconSize.lg} color={colors.primaryInk} />
            </BlurView>
          )}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors: ThemeColors, glass: (typeof GLASS)[keyof typeof GLASS]) => StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  // Fades the page out behind the bar so nothing shows in the gap under it.
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  shadow: {
    width: '100%',
    maxWidth: maxWidth.sheet,
    borderRadius: radius.pill,
    shadowColor: '#0A1426',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 10,
  },
  // Deliberately 'row', not this app's usual RTL 'row-reverse': `state.routes`
  // is declared in RootNavigator.tsx with Home LAST specifically so that,
  // under plain 'row', it lands at the visual right edge (matching
  // yalla-handoff/SPEC.md's BottomNav order read right-to-left, and the
  // layout users are already used to). Switching this to 'row-reverse'
  // without also reversing that declaration order flips Home to the left —
  // already tried and reverted once (3a52486 "Revert bottom tab bar order
  // back to original"). See the comment there before touching either side.
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.xs,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: glass.rim,
  },
  // Android's BlurView doesn't blur without a blur target, so give it a
  // denser frosted fill there; iOS/web keep it light so content shows through.
  tint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: glass.fill,
  },
  activePill: {
    position: 'absolute',
    left: 0,
    top: PILL_INSET + 2,
    bottom: PILL_INSET + 2,
    borderRadius: radius.pill,
    backgroundColor: glass.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.pillRim,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: spacing.sm,
  },
  label: {
    fontSize: fontSize.small,
    fontWeight: '600',
    color: glass.inactive,
  },
  badge: {
    position: 'absolute',
    top: -6,
    left: 14,
    minWidth: 18,
    height: 18,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    // The light mode's red in both modes: white on the dark mode's is hard to read.
    backgroundColor: lightColors.red,
  },
  badgeText: { color: '#fff', fontSize: fontSize.tiny, lineHeight: 16, fontWeight: '700' },
  activeLabel: {
    color: colors.primaryInk,
    fontWeight: '700',
  },
  // The collapsed single-icon button. Absolute children ignore the wrapper's
  // padding, so its right/bottom offsets are set inline from the safe area:
  // at 0/0 it sat in the screen's rounded corner and got cut off.
  floatingShadow: {
    position: 'absolute',
    width: FLOATING_SIZE,
    height: FLOATING_SIZE,
    borderRadius: FLOATING_SIZE / 2,
    shadowColor: '#0A1426',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 10,
  },
  floatingTouchable: {
    flex: 1,
  },
  floatingButton: {
    flex: 1,
    borderRadius: FLOATING_SIZE / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: glass.rim,
    backgroundColor: glass.fill,
  },
});
