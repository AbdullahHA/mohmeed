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
  type LinkingOptions,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from './src/navigation/RootNavigator';
import { AppStateProvider } from './src/context/AppState';
import { ContentProvider } from './src/context/ContentContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { RegionProvider } from './src/context/RegionContext';
import AuthGateScreen from './src/screens/AuthGateScreen';
import { hideSplash } from './src/lib/splash';
import BiometricLockGate from './src/components/BiometricLockGate';
import AlertHost from './src/components/AlertHost';
import NotificationTapHandler from './src/components/NotificationTapHandler';
import type { RootStackParamList } from './src/navigation/types';
import { Alert } from './src/lib/alert';
import { hasTripDraft } from './src/lib/tripDraft';
import {
  extractJoinCode,
  storePendingJoinCode,
  consumePendingJoinCode,
  extractProfileUsername,
  storePendingProfileUsername,
  consumePendingProfileId,
  consumePendingProfileUsername,
  resolveUsernameToUserId,
} from './src/lib/pendingDeepLink';

function showInvalidProfileLinkAlert() {
  Alert.alert('الرابط غير صالح', 'هذا الحساب غير موجود، أو الرابط منتهي.');
}

// Two link shapes are wired up: a trip-invite link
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
      JoinTrip: 'join/:code',
      UserProfile: 'user-id/:userId',
      CreateTrip: 'new-trip/:draft',
    },
  },
  // A link tapped while logged out never reaches here live (see Gate()'s
  // capture effect below) — it's replayed from storage the moment this
  // NavigationContainer mounts, instead of being silently lost.
  async getInitialURL() {
    const pendingCode = await consumePendingJoinCode();
    if (pendingCode) return `yallansafer://join/${pendingCode}`;
    const pendingUsername = await consumePendingProfileUsername();
    if (pendingUsername) {
      const userId = await resolveUsernameToUserId(pendingUsername);
      if (userId) return `yallansafer://user-id/${userId}`;
      showInvalidProfileLinkAlert();
    }
    const pendingUserId = await consumePendingProfileId();
    if (pendingUserId) return `yallansafer://user-id/${pendingUserId}`;
    if (await hasTripDraft()) return 'yallansafer://new-trip/1';
    const url = await Linking.getInitialURL();
    if (!url) return undefined;
    const liveUsername = extractProfileUsername(url);
    if (liveUsername) {
      const userId = await resolveUsernameToUserId(liveUsername);
      if (!userId) showInvalidProfileLinkAlert();
      return userId ? `yallansafer://user-id/${userId}` : undefined;
    }
    return url;
  },
  subscribe(listener) {
    const sub = Linking.addEventListener('url', ({ url }) => {
      const username = extractProfileUsername(url);
      if (username) {
        resolveUsernameToUserId(username).then((userId) => {
          if (userId) listener(`yallansafer://user-id/${userId}`);
          else showInvalidProfileLinkAlert();
        });
        return;
      }
      listener(url);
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

// Temporary diagnostic (2026-12-22): the app exits instantly the moment this
// gate swaps the auth screen for the authenticated shell below, with nothing
// surfacing in Sentry/Observe — meaning either it's a native crash JS can't
// catch at all, or something here throws during render and something else is
// swallowing it before Sentry sees it. This boundary rules the second case
// in or out: if it ever fires, the alert shows the real error on-device
// without needing a debugger or logs. Remove once the real cause is found.
class CrashDiagnosticBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    Alert.alert(
      'تشخيص: خطأ أثناء العرض',
      `${error.message}\n\n${(info.componentStack ?? '').slice(0, 500)}`
    );
  }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }} />
      );
    }
    return this.props.children;
  }
}

function Gate() {
  const { session, guestMode, loading } = useAuth();
  const { colors, scheme } = useTheme();
  const [navigationReady, setNavigationReady] = useState(false);

  const loggedOutRef = useRef(!session && !guestMode);
  loggedOutRef.current = !session && !guestMode;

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
        void storePendingJoinCode(code);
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
    if (!loading) void hideSplash();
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
    return <AuthGateScreen />;
  }

  return (
    <CrashDiagnosticBoundary>
      <ContentProvider>
        <AppStateProvider>
          <NavigationContainer
            ref={navigationRef}
            theme={navigationTheme}
            linking={linking}
            onReady={() => setNavigationReady(true)}
          >
            <RootNavigator />
          </NavigationContainer>
          {navigationReady && Platform.OS !== 'web' ? <NotificationTapHandler navigationRef={navigationRef} /> : null}
        </AppStateProvider>
      </ContentProvider>
    </CrashDiagnosticBoundary>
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
