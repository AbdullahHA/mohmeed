import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, I18nManager, Linking, Platform, View } from 'react-native';
import * as Sentry from '@sentry/react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
  useFonts,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  createNavigationContainerRef,
  getStateFromPath,
  type LinkingOptions,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from './src/navigation/RootNavigator';
import { AppStateProvider } from './src/context/AppState';
import { ChatsProvider } from './src/context/ChatsContext';
import { ContentProvider } from './src/context/ContentContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { RegionProvider } from './src/context/RegionContext';
import AuthGateScreen from './src/screens/AuthGateScreen';
import { hideSplash } from './src/lib/splash';
import { countGuest } from './src/lib/analytics';
import BiometricLockGate from './src/components/BiometricLockGate';
import AlertHost from './src/components/AlertHost';
import { LocationShareGuard } from './src/components/LocationShareBar';
import PendingHeart from './src/components/PendingHeart';
import UpdateNotice from './src/components/UpdateNotice';
import EmptyState from './src/components/EmptyState';
import NotificationTapHandler from './src/components/NotificationTapHandler';
import type { RootStackParamList } from './src/navigation/types';
import { Alert } from './src/lib/alert';
import { whenUnlocked } from './src/lib/appLock';
import { hasTripDraft } from './src/lib/tripDraft';
import { logEvent } from './src/lib/analytics';
import {
  extractJoinCode,
  storePendingJoinCode,
  consumePendingJoinCode,
  extractProfileUsername,
  storePendingProfileUsername,
  consumePendingProfileId,
  consumePendingCommunityId,
  extractCommunityId,
  storePendingCommunityId,
  consumePendingProfileUsername,
  resolveUsernameToUserId,
  consumePendingInvitePage,
  consumePendingPlaceId,
  extractPlaceId,
  storePendingPlaceId,
  consumeReturnPages,
  type SavedPages,
} from './src/lib/pendingDeepLink';

/** Whose link this is. Null once the person was told why it doesn't open;
 * trying again from there opens the page itself. */
async function ownerOfProfileLink(username: string): Promise<string | null> {
  try {
    const userId = await resolveUsernameToUserId(username);
    if (!userId) Alert.alert('هذا الحساب غير متاح', 'ممكن انحذف، أو الرابط قديم.');
    return userId;
  } catch {
    Alert.alert('ما قدرنا نفتحه، تأكد من النت', undefined, [
      { text: 'مو الحين', style: 'cancel' },
      {
        text: 'حاول مرة ثانية',
        onPress: async () => {
          const userId = await ownerOfProfileLink(username);
          if (userId) navigationRef.navigate('UserProfile', { userId });
        },
      },
    ]);
    return null;
  }
}

/** Opens the pages a guest was on when they went to sign up. */
const RETURN_PATH = 'return';
let returnPages: SavedPages | null = null;

// The link shapes wired up: a place link (yallansafer://place/<id>), a
// community link
// (yallansafer://community/<id>) opens that group, a trip-invite link
// (yallansafer://join/<code>) jumps straight to JoinTrip with the code
// pre-filled, and a shared profile link (yallansafer://user/<username>)
// opens that person's profile. UserProfile's route only knows a userId, so
// a username link is never handed to React Navigation directly — it's
// resolved to an id first (both on cold start below, and live via
// `subscribe`) and rewritten to the internal yallansafer://user-id/<id>
// shape that the declarative config below actually matches.
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['yallansafer://'],
  config: {
    // Home stays underneath, so the back button has somewhere to go when a link
    // is what opened the app.
    initialRouteName: 'MainTabs',
    screens: {
      JoinTrip: 'join/:code?',
      PlaceDetail: 'place/:placeId',
      UserProfile: 'user-id/:userId',
      CreateTrip: 'new-trip/:draft',
      CommunityChat: 'community/:communityId',
    },
  },
  // A link tapped while logged out never reaches here live (see Gate()'s
  // capture effect below) — it's replayed from storage the moment this
  // NavigationContainer mounts, instead of being silently lost.
  async getInitialURL() {
    // Read every time, so one that something below comes before isn't left for another day.
    returnPages = await consumeReturnPages();
    const pendingCode = await consumePendingJoinCode();
    if (pendingCode) return `yallansafer://join/${pendingCode}`;
    const pendingUsername = await consumePendingProfileUsername();
    if (pendingUsername) {
      const userId = await ownerOfProfileLink(pendingUsername);
      if (userId) {
        logEvent('profile_link_after_sign_in');
        return `yallansafer://user-id/${userId}`;
      }
    }
    const pendingUserId = await consumePendingProfileId();
    if (pendingUserId) {
      logEvent('profile_link_after_sign_in');
      return `yallansafer://user-id/${pendingUserId}`;
    }
    const pendingCommunityId = await consumePendingCommunityId();
    if (pendingCommunityId) return `yallansafer://community/${encodeURIComponent(pendingCommunityId)}`;
    const pendingPlaceId = await consumePendingPlaceId();
    if (pendingPlaceId) return `yallansafer://place/${pendingPlaceId}`;
    if (await consumePendingInvitePage()) return 'yallansafer://join';
    if (await hasTripDraft()) return 'yallansafer://new-trip/1';
    if (returnPages) return `yallansafer://${RETURN_PATH}`;
    const url = await Linking.getInitialURL();
    if (!url) return undefined;
    const liveUsername = extractProfileUsername(url);
    if (liveUsername) {
      const userId = await ownerOfProfileLink(liveUsername);
      return userId ? `yallansafer://user-id/${userId}` : undefined;
    }
    return url;
  },
  getStateFromPath: (path, options) =>
    path === RETURN_PATH ? returnPages ?? undefined : getStateFromPath(path, options),
  subscribe(listener) {
    const sub = Linking.addEventListener('url', ({ url }) => {
      const username = extractProfileUsername(url);
      if (username) {
        void ownerOfProfileLink(username).then((userId) => {
          if (userId) whenUnlocked(() => listener(`yallansafer://user-id/${userId}`));
        });
        return;
      }
      whenUnlocked(() => listener(url));
    });
    return () => sub.remove();
  },
};

const navigationRef = createNavigationContainerRef<RootStackParamList>();

const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    tracesSampleRate: 0.2,
    enableAutoSessionTracking: true,
  });
}

// The whole app is laid out by hand for RTL (row-reverse + right-aligned
// text in every screen), not by native RTL. React Native auto-flips to
// native RTL on its own when the device's language is Arabic unless this
// is locked out explicitly — when it does, every manual row-reverse gets
// flipped back to LTR, which is exactly what "التطبيق صاير معكوس" was.
I18nManager.allowRTL(false);
I18nManager.forceRTL(false);

void SplashScreen.preventAutoHideAsync();

// Anything that throws while drawing the signed-in app lands here instead of
// on a blank page, and is sent to Sentry.
class CrashBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    Sentry.captureException(error, { contexts: { react: { componentStack: info.componentStack ?? '' } } });
  }
  render() {
    if (this.state.failed) return <CrashScreen onRetry={() => this.setState({ failed: false })} />;
    return this.props.children;
  }
}

function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <EmptyState
        icon="refresh-outline"
        title="صار خطأ غير متوقع"
        subtitle="وصلنا الخطأ وبنصلحه. اضغط إعادة المحاولة عشان ترجع للتطبيق"
        actionLabel="إعادة المحاولة"
        onAction={onRetry}
      />
    </View>
  );
}

function Gate() {
  const { session, guestMode, loading, continueAsGuest } = useAuth();
  const { colors, scheme } = useTheme();
  const [navigationReady, setNavigationReady] = useState(false);

  const loggedOutRef = useRef(!session && !guestMode);
  loggedOutRef.current = !session && !guestMode;

  // A guest who taps "sign up" already chose to: no welcome photo in between.
  const [wasGuest, setWasGuest] = useState(guestMode);
  if (guestMode && !wasGuest) setWasGuest(true);
  if (session && wasGuest) setWasGuest(false);

  // An invite shows its trip right away; only joining it needs an account.
  const [invited, setInvited] = useState(false);
  useEffect(() => {
    if (!invited || loading) return;
    setInvited(false);
    if (!session && !guestMode) continueAsGuest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invited, loading]);

  // The navigator is gone while the auth screen shows; the next one reports
  // ready again on its own.
  useEffect(() => {
    if (!session && !guestMode) setNavigationReady(false);
  }, [session, guestMode]);

  useEffect(() => {
    // Only persist while the auth gate is actually showing — once a
    // NavigationContainer is mounted, its own linking config already
    // handles a live incoming link, so storing it too would just risk
    // replaying a stale code on some unrelated future cold start.
    const handleUrl = (url: string) => {
      if (!loggedOutRef.current) return;
      const code = extractJoinCode(url);
      if (code) {
        storePendingJoinCode(code).then(() => setInvited(true)).catch(() => {});
        return;
      }
      const communityId = extractCommunityId(url);
      if (communityId) {
        void storePendingCommunityId(communityId);
        return;
      }
      const placeId = extractPlaceId(url);
      if (placeId) {
        void storePendingPlaceId(placeId);
        return;
      }
      const username = extractProfileUsername(url);
      if (username) void storePendingProfileUsername(username);
    };
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    Linking.getInitialURL().then((url) => {
      if (url) handleUrl(url);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (loading) return;
    void hideSplash();
    void countGuest('opened');
  }, [loading]);

  const navigationTheme = {
    ...(scheme === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.primary,
    },
  };

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!session && !guestMode) {
    return <AuthGateScreen startAtEntry={wasGuest} />;
  }

  return (
    <CrashBoundary>
      <ContentProvider>
        <AppStateProvider>
          <ChatsProvider>
            <NavigationContainer
              ref={navigationRef}
              theme={navigationTheme}
              linking={linking}
              onReady={() => setNavigationReady(true)}
            >
              <RootNavigator />
            </NavigationContainer>
            {navigationReady && Platform.OS !== 'web' ? <NotificationTapHandler navigationRef={navigationRef} /> : null}
            {navigationReady ? <UpdateNotice /> : null}
            <PendingHeart />
            <LocationShareGuard />
          </ChatsProvider>
        </AppStateProvider>
      </ContentProvider>
    </CrashBoundary>
  );
}

function AppShell() {
  const { scheme, colors } = useTheme();

  useEffect(() => {
    // Matches the native background to the current theme so there's no
    // white flash on launch or screen transitions (Android especially).
    void SystemUI.setBackgroundColorAsync(colors.background);
  }, [colors.background]);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <BiometricLockGate>
          <Gate />
        </BiometricLockGate>
      </AuthProvider>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <AlertHost />
    </SafeAreaProvider>
  );
}

function App() {
  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  // The first screen hides the splash itself. This is for a start that never gets there.
  useEffect(() => {
    const timer = setTimeout(() => void hideSplash(), 5000);
    return () => clearTimeout(timer);
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <ThemeProvider>
      <RegionProvider>
        <AppShell />
      </RegionProvider>
    </ThemeProvider>
  );
}

export default sentryDsn ? Sentry.wrap(App) : App;
