import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { currentAccount, forgetOtherAccounts, saveForAccount, setCurrentAccount } from '../lib/accountData';
import { cancelAllTripReminders } from '../lib/smartReminders';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { hasStoredSession, readStoredSession, removeStoredSession, supabase } from '../lib/supabase';
import { removeOtherPushTokens, removePushToken } from '../lib/pushNotifications';
import { setBiometricLockEnabled } from '../lib/biometric';
import { logEvent } from '../lib/analytics';
import { stopSharing } from '../lib/liveLocation';
import { Alert } from '../lib/alert';

// Lets the web auth tab/window close itself and hand control back to the app
// once Google redirects back with a session — a no-op on native.
WebBrowser.maybeCompleteAuthSession();

export type Profile = {
  id: string;
  name: string;
  username: string;
  emoji: string;
  color: string;
  interests: string[];
  email: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  phone: string | null;
  title: string | null;
  firstName: string | null;
  lastName: string | null;
  gender: string | null;
  birthDate: string | null;
  nationality: string | null;
  countryOfResidence: string | null;
  maritalStatus: string | null;
  bio: string | null;
  /** Null on a database without migration 0095: then there is nothing to choose. */
  visitedVisibility: VisitedVisibility | null;
  /** Whether a visitor without an account can open their page. */
  guestVisible: boolean;
  /** Message notifications only say who wrote. */
  hideMessageText: boolean;
};

/** Who may see the cities someone has been to. */
export type VisitedVisibility = 'everyone' | 'friends' | 'me';

export type ProfileUpdateFields = {
  name?: string;
  username?: string;
  emoji?: string;
  color?: string;
  avatar_url?: string | null;
  cover_url?: string | null;
  phone?: string | null;
  title?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  gender?: string | null;
  birth_date?: string | null;
  nationality?: string | null;
  country_of_residence?: string | null;
  marital_status?: string | null;
  bio?: string | null;
  visited_visibility?: VisitedVisibility;
  guest_visible?: boolean;
  hide_message_text?: boolean;
};

const GUEST_MODE_KEY = 'yalla-nsafer:guest-mode';
const profileCacheKey = (userId: string) => `yalla-nsafer:profile-cache:${userId}`;

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  guestMode: boolean;
  /** Accepts either an email or a username. */
  signIn: (identifier: string, password: string) => Promise<AuthResult>;
  /** The database gives them a username, and it can be changed later. */
  signUp: (email: string, password: string, name: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signInWithApple: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateInterests: (interests: string[]) => Promise<AuthResult>;
  updateProfile: (fields: ProfileUpdateFields) => Promise<AuthResult>;
  deleteAccount: () => Promise<AuthResult>;
  continueAsGuest: () => void;
  exitGuestMode: () => void;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  confirmPasswordReset: (email: string, code: string, newPassword: string) => Promise<AuthResult>;
  /** Emails a code to sign in with. An email without an account gets one too,
   * so the answer never says which it was. */
  requestEmailCode: (email: string) => Promise<AuthResult>;
  verifyEmailCode: (email: string, code: string) => Promise<AuthResult>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthResult>;
};

/** No status, or a server error, isn't a wrong password or a wrong code. */
function authFailure(error: { message: string; status?: number; code?: string }): AuthResult {
  if (error.status === 0) return { error: error.message, errorKind: 'network' };
  return { error: error.message, errorKind: 'auth', code: (error.status ?? 0) >= 500 ? 'server' : error.code };
}

export type AuthResult = {
  error: string | null;
  errorKind?: 'network' | 'auth';
  /** What the sign-in server calls the error, such as weak_password. */
  code?: string;
  /** The field that holds a name kept for the team. */
  reserved?: 'name' | 'username';
};

const AuthContext = createContext<AuthState | undefined>(undefined);

function mapProfileRow(row: any, email: string | null): Profile {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    emoji: row.emoji,
    color: row.color,
    interests: row.interests ?? [],
    email,
    avatarUrl: row.avatar_url ?? null,
    coverUrl: row.cover_url ?? null,
    phone: row.phone ?? null,
    title: row.title ?? null,
    firstName: row.first_name ?? null,
    lastName: row.last_name ?? null,
    gender: row.gender ?? null,
    birthDate: row.birth_date ?? null,
    nationality: row.nationality ?? null,
    countryOfResidence: row.country_of_residence ?? null,
    maritalStatus: row.marital_status ?? null,
    bio: row.bio ?? null,
    visitedVisibility: row.visited_visibility ?? null,
    guestVisible: row.guest_visible ?? false,
    hideMessageText: !!row.hide_message_text,
  };
}

/** The refusal when one of these is a name kept for the team, else null. A
 * database without migration 0095 has no such names. */
async function reservedName(names: { name?: string; username?: string }): Promise<AuthResult | null> {
  for (const field of ['name', 'username'] as const) {
    if (!names[field]) continue;
    const { data } = await supabase.rpc('reserved_name', { _text: names[field] });
    if (data === true) return { error: 'reserved name', errorKind: 'auth', reserved: field };
  }
  return null;
}

async function readCachedProfile(userId: string): Promise<Profile | null> {
  try {
    const raw = await AsyncStorage.getItem(profileCacheKey(userId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [guestMode, setGuestMode] = useState(false);

  const loadProfile = async (userId: string, email: string | null, attempt = 0) => {
    try {
      const { data, error } = await supabase.rpc('get_my_profile');
      if (error) throw error;
      if (currentAccount() !== userId) return;
      if (data) {
        const mapped = mapProfileRow(data, email);
        setProfile(mapped);
        saveForAccount(userId, profileCacheKey(userId), JSON.stringify(mapped)).catch(() => {});
      }
    } catch {
      // Network/Supabase unavailable — fall back to the last cached profile so
      // the session doesn't vanish and the rest of the app (trips cache included)
      // stays reachable without internet (SPEC §22.2).
      const cached = await readCachedProfile(userId);
      if (currentAccount() !== userId) return;
      if (cached) setProfile(cached);
      // A first sign-in has nothing saved, and the app would stay without a name.
      else if (attempt < 6) setTimeout(() => currentAccount() === userId && loadProfile(userId, email, attempt + 1), 1500 * 2 ** attempt);
    }
  };

  const showSession = (next: Session | null) => {
    setCurrentAccount(next?.user.id ?? null);
    setSession(next);
  };

  // Signed out for real, by the person or by the server: someone else may use
  // this phone next.
  const leaveAccount = async (deletedUserId?: string) => {
    stopSharing();
    // Message previews still in the notification center.
    if (currentAccount() && Platform.OS !== 'web') Notifications.dismissAllNotificationsAsync().catch(() => {});
    showSession(null);
    setProfile(null);
    await cancelAllTripReminders().catch(() => {});
    // The lock was theirs. It would ask the next person for a face it doesn't know.
    await setBiometricLockEnabled(false).catch(() => {});
    await forgetOtherAccounts(deletedUserId);
  };

  useEffect(() => {
    (async () => {
      const [stored, storedGuestMode] = await Promise.all([readStoredSession(), AsyncStorage.getItem(GUEST_MODE_KEY)]);
      if (stored) {
        // Opens straight away with what's on the phone. Renewing an expired
        // token without a connection takes about half a minute to give up.
        showSession(stored);
        forgetOtherAccounts();
        const cached = await readCachedProfile(stored.user.id);
        if (cached && currentAccount() === stored.user.id) setProfile((current) => current ?? cached);
        setLoading(false);
        return;
      }
      const { data } = await supabase.auth.getSession();
      showSession(data.session);
      if (data.session) loadProfile(data.session.user.id, data.session.user.email ?? null);
      else if (storedGuestMode === '1') setGuestMode(true);
      setLoading(false);
    })();

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      // No connection to renew the token isn't signing out.
      if (!newSession && event !== 'SIGNED_OUT' && (await readStoredSession())) return;
      if (newSession) {
        const switched = currentAccount() !== newSession.user.id;
        showSession(newSession);
        if (switched) forgetOtherAccounts();
        setGuestMode(false);
        AsyncStorage.removeItem(GUEST_MODE_KEY).catch(() => {});
        loadProfile(newSession.user.id, newSession.user.email ?? null);
      } else {
        // Also when opening signed out, for what a sign-out before 1.0.3 left.
        // A session that can't be read isn't a sign-out: nothing is removed.
        if (event === 'SIGNED_OUT' || !(await hasStoredSession())) return leaveAccount();
        showSession(null);
        setProfile(null);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const signIn: AuthState['signIn'] = async (typed, password) => {
    // Usernames are shown as @name, so that is how some people type theirs.
    const identifier = typed.replace(/^@/, '');
    try {
      if (!identifier.includes('@')) {
        const { data, error: invokeError } = await supabase.functions.invoke('username-sign-in', {
          body: { username: identifier, password },
        });
        if (invokeError) {
          const status = invokeError.context?.status;
          if (status === 429) return { error: 'rate limit', errorKind: 'auth', code: 'username_wait' };
          if (status === 400) return { error: 'invalid credentials', errorKind: 'auth' };
          return { error: invokeError.message, errorKind: 'network' };
        }
        const { error } = await supabase.auth.setSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token,
        });
        return { error: error?.message ?? null, errorKind: 'auth' };
      }
      const { error } = await supabase.auth.signInWithPassword({ email: identifier, password });
      return error ? authFailure(error) : { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const signInWithGoogle: AuthState['signInWithGoogle'] = async () => {
    try {
      const redirectTo = makeRedirectUri();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: Platform.OS !== 'web' },
      });
      if (error) return { error: error.message, errorKind: 'auth' };
      if (Platform.OS === 'web') {
        // supabase-js already navigated the browser to Google; this resolves
        // only after the user comes back, so there's nothing left to do here.
        return { error: null };
      }
      if (!data?.url) return { error: 'تعذّر بدء تسجيل الدخول', errorKind: 'auth' };

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success' || !result.url) {
        if (result.type === 'cancel' || result.type === 'dismiss') {
          return { error: null }; // user backed out — not an error to surface
        }
        return { error: 'تعذّر تسجيل الدخول بجوجل، حاول مرة ثانية', errorKind: 'auth' };
      }

      const callbackUrl = new URL(result.url.replace('#', '?'));
      const code = callbackUrl.searchParams.get('code');
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        return { error: exchangeError?.message ?? null, errorKind: 'auth' };
      }
      const accessToken = callbackUrl.searchParams.get('access_token');
      const refreshToken = callbackUrl.searchParams.get('refresh_token');
      if (accessToken && refreshToken) {
        const { error: setError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        return { error: setError?.message ?? null, errorKind: 'auth' };
      }
      return { error: 'تعذّر إكمال تسجيل الدخول بجوجل', errorKind: 'auth' };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  // Native "Sign in with Apple" — required by App Store Review Guideline 4.8
  // because the app already offers Google as a third-party sign-in option.
  // Uses the device-native prompt (no browser redirect) and hands Apple's
  // identity token straight to Supabase, with a hashed nonce round-trip to
  // prevent replay, per Supabase's documented Apple Sign-In flow.
  const signInWithApple: AuthState['signInWithApple'] = async () => {
    try {
      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });

      if (!credential.identityToken) {
        return { error: 'تعذّر تسجيل الدخول بآبل', errorKind: 'auth' };
      }

      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        nonce: rawNonce,
      });
      if (error) return { error: error.message, errorKind: 'auth' };

      // Apple only ever sends the real name on the very first authorization
      // (it's not in the identity token, so signInWithIdToken can't carry it)
      // — patch it onto the freshly-created profile row here instead of
      // leaving the trigger's email-prefix fallback as the permanent name.
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(' ')
        .trim();
      if (fullName && data.user) {
        await supabase.from('profiles').update({ name: fullName }).eq('id', data.user.id);
        // The sign-in above already loaded the profile with the fallback name.
        await loadProfile(data.user.id, data.user.email ?? null);
      }
      return { error: null };
    } catch (e: any) {
      if (e?.code === 'ERR_REQUEST_CANCELED') {
        return { error: null }; // user backed out — not an error to surface
      }
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const signUp: AuthState['signUp'] = async (email, password, name) => {
    try {
      // The database would sign them up under another name without a word.
      const reserved = await reservedName({ name });
      if (reserved) return reserved;

      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name } },
      });
      if (error) return authFailure(error);
      logEvent('sign_up', { method: 'password' });
      return { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const signOut = async () => {
    // While there is still a session to tell the friend with.
    stopSharing();
    // Offline, the sign-out must still go through.
    await Promise.race([
      removePushToken().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
    // With an expired token and no connection the library keeps trying to renew
    // it for half a minute, then gives up without signing out.
    await Promise.race([
      supabase.auth.signOut().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    if (await hasStoredSession()) await removeStoredSession();
    await leaveAccount();
    setGuestMode(false);
    AsyncStorage.removeItem(GUEST_MODE_KEY).catch(() => {});
  };

  const deleteAccount: AuthState['deleteAccount'] = async () => {
    if (!session) return { error: 'no session', errorKind: 'auth' };
    try {
      const { data, error } = await supabase.functions.invoke('delete-account');
      if (error) return { error: error.message ?? 'network error', errorKind: 'network' };
      if (data?.error) return { error: data.error, errorKind: 'auth' };
      const deletedUserId = session.user.id;
      await supabase.auth.signOut();
      await leaveAccount(deletedUserId);
      setGuestMode(false);
      AsyncStorage.removeItem(GUEST_MODE_KEY).catch(() => {});
      return { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const refreshProfile = async () => {
    if (session) await loadProfile(session.user.id, session.user.email ?? null);
  };

  const updateInterests: AuthState['updateInterests'] = async (interests) => {
    if (!session) return { error: 'no session', errorKind: 'auth' };
    try {
      const { error } = await supabase.from('profiles').update({ interests }).eq('id', session.user.id);
      if (!error) await loadProfile(session.user.id, session.user.email ?? null);
      return { error: error?.message ?? null, errorKind: 'network' };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const updateProfile: AuthState['updateProfile'] = async (fields) => {
    if (!session) return { error: 'no session', errorKind: 'auth' };
    try {
      if (fields.username) {
        const { data: isAvailable, error: lookupError } = await supabase.rpc('username_available', {
          check_username: fields.username,
        });
        if (lookupError) return { error: lookupError.message, errorKind: 'network' };
        if (isAvailable === false && fields.username !== profile?.username) {
          return (await reservedName({ username: fields.username })) ?? { error: 'username taken', errorKind: 'auth' };
        }
      }
      const { error } = await supabase.from('profiles').update(fields).eq('id', session.user.id);
      if (error?.message.includes('محجوز')) {
        return (await reservedName(fields)) ?? { error: 'reserved name', errorKind: 'auth', reserved: 'name' };
      }
      if (!error) await loadProfile(session.user.id, session.user.email ?? null);
      return { error: error?.message ?? null, errorKind: 'network' };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const continueAsGuest = () => {
    setGuestMode(true);
    AsyncStorage.setItem(GUEST_MODE_KEY, '1').catch(() => {});
  };

  const exitGuestMode = () => {
    setGuestMode(false);
    AsyncStorage.removeItem(GUEST_MODE_KEY).catch(() => {});
  };

  const requestPasswordReset: AuthState['requestPasswordReset'] = async (email) => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      return error ? authFailure(error) : { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const confirmPasswordReset: AuthState['confirmPasswordReset'] = async (email, code, newPassword) => {
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'recovery',
      });
      if (verifyError) return authFailure(verifyError);
      // The code already signed them in, so this screen is gone by now and an
      // error returned from here would never be seen.
      const { error: updateError } = await supabase.auth
        .updateUser({ password: newPassword })
        .catch((e) => ({ error: e as { message?: string; code?: string } }));
      if (updateError && updateError.code !== 'same_password') {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        Alert.alert(
          'ما انحفظت كلمة المرور الجديدة',
          updateError.code === 'weak_password'
            ? 'الكلمة سهلة التخمين. اختر كلمة أقوى، واطلب رمز جديد من «نسيت كلمة المرور؟».'
            : 'تأكد من اتصالك بالإنترنت، واطلب رمز جديد من «نسيت كلمة المرور؟».'
        );
      } else {
        await signOutElsewhere();
      }
      return { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  // Whoever knew the old password shouldn't stay signed in on another phone,
  // or keep getting the account's messages there.
  const signOutElsewhere = async () => {
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    const userId = currentAccount();
    if (userId) await removeOtherPushTokens(userId).catch(() => {});
  };

  const codeResult = (error: { name: string; message: string } | null): AuthResult => ({
    error: error?.message ?? null,
    errorKind: error?.name === 'AuthRetryableFetchError' ? 'network' : 'auth',
  });

  const requestEmailCode: AuthState['requestEmailCode'] = async (email) => {
    try {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      return codeResult(error);
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const verifyEmailCode: AuthState['verifyEmailCode'] = async (email, code) => {
    try {
      const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
      return codeResult(error);
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  const changePassword: AuthState['changePassword'] = async (currentPassword, newPassword) => {
    try {
      const email = session?.user?.email;
      if (!email) return { error: 'لا يوجد بريد إلكتروني مرتبط بهذا الحساب.', errorKind: 'auth' };
      // Re-verify identity with the current password before changing it —
      // updateUser() would otherwise accept the change from anyone holding
      // the active session alone, with no proof they know the old password.
      const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
      if (verifyError) {
        // Only a rejected login means a wrong password; a dropped connection or
        // rate limit comes back here too.
        const wrongPassword = verifyError.code === 'invalid_credentials' || verifyError.status === 400;
        return { error: verifyError.message, code: wrongPassword ? 'wrong_password' : verifyError.code, errorKind: wrongPassword || verifyError.status ? 'auth' : 'network' };
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) {
        return { error: updateError.message, code: updateError.code, errorKind: updateError.name === 'AuthRetryableFetchError' ? 'network' : 'auth' };
      }
      await signOutElsewhere();
      return { error: null };
    } catch (e: any) {
      return { error: e?.message ?? 'network error', errorKind: 'network' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        guestMode,
        signIn,
        signUp,
        signInWithGoogle,
        signInWithApple,
        signOut,
        refreshProfile,
        updateInterests,
        updateProfile,
        deleteAccount,
        continueAsGuest,
        exitGuestMode,
        requestPasswordReset,
        confirmPasswordReset,
        requestEmailCode,
        verifyEmailCode,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
