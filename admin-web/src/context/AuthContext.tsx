import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { isWaitingForCode } from '../lib/twoStep';

export type AdminProfile = {
  id: string;
  name: string;
  username: string;
  isAdmin: boolean;
  adminRole: string | null;
};

type AuthState = {
  session: Session | null;
  profile: AdminProfile | null;
  loading: boolean;
  /** Signed in with two-step login on, and the code is not entered yet. */
  needsCode: boolean;
  /** Signed in, but the account's role could not be loaded. */
  profileError: boolean;
  retryProfile: () => void;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

// profiles' RLS/column grants only let a user read their own is_admin/
// admin_role directly; get_my_profile() (security definer, scoped to
// auth.uid()) is the one shared way to read your own full row — same RPC
// the main app uses for the same reason.
async function loadProfile(): Promise<AdminProfile | null> {
  const { data, error } = await supabase.rpc('get_my_profile');
  if (error) throw new Error(error.message);
  if (!data) return null;
  return { id: data.id, name: data.name, username: data.username, isAdmin: data.is_admin, adminRole: data.admin_role };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [loaded, setLoaded] = useState<{ userId: string; profile: AdminProfile | null } | null>(null);
  const [profileError, setProfileError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const userId = session?.user.id ?? null;
  const needsCode = isWaitingForCode(session);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => setSession(newSession));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Keyed on the user, not the session: the library signals a sign-in every
  // time the tab regains focus, and reloading then would drop open forms.
  useEffect(() => {
    if (!userId || needsCode) return;
    let active = true;
    setProfileError(false);
    loadProfile().then(
      (profile) => active && setLoaded({ userId, profile }),
      () => active && setProfileError(true)
    );
    return () => {
      active = false;
    };
  }, [userId, needsCode, attempt]);

  const profileReady = userId !== null && loaded?.userId === userId;
  const profile = profileReady ? loaded.profile : null;
  const loading = sessionLoading || (userId !== null && !needsCode && !profileReady && !profileError);
  const retryProfile = () => setAttempt((n) => n + 1);

  const signIn: AuthState['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    return { error: null };
  };

  const signInWithGoogle: AuthState['signInWithGoogle'] = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Always asks which account, or Google goes straight back into the last one.
      options: { redirectTo: window.location.origin + window.location.pathname, queryParams: { prompt: 'select_account' } },
    });
    if (error) return { error: error.message };
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, profile, loading, needsCode, profileError, retryProfile, signIn, signInWithGoogle, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
