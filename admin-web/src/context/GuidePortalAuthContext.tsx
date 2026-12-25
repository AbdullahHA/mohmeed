import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type GuideProfile = {
  id: string;
  full_name: string;
  bio: string;
  specialties: string[];
  price_label: string;
  photo_url: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  login_email: string | null;
};

type GuideAuthState = {
  session: Session | null;
  guide: GuideProfile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshGuide: () => Promise<void>;
};

const GuidePortalAuthContext = createContext<GuideAuthState | undefined>(undefined);

// "guide reads own profile" (0074_tour_guides.sql) lets a guide select
// their own tour_guides row by auth_user_id regardless of status — the
// portal needs that even for a suspended guide, to show *why* they're
// locked out instead of just failing silently.
async function loadGuide(userId: string): Promise<GuideProfile | null> {
  const { data } = await supabase
    .from('tour_guides')
    .select('id,full_name,bio,specialties,price_label,photo_url,status,login_email')
    .eq('auth_user_id', userId)
    .maybeSingle();
  return data ?? null;
}

export function GuidePortalAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [guide, setGuide] = useState<GuideProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) setGuide(await loadGuide(data.session.user.id));
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      setGuide(newSession ? await loadGuide(newSession.user.id) : null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const signIn: GuideAuthState['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const refreshGuide = async () => {
    if (!session) return;
    setGuide(await loadGuide(session.user.id));
  };

  return (
    <GuidePortalAuthContext.Provider value={{ session, guide, loading, signIn, signOut, refreshGuide }}>
      {children}
    </GuidePortalAuthContext.Provider>
  );
}

export function useGuidePortalAuth() {
  const ctx = useContext(GuidePortalAuthContext);
  if (!ctx) throw new Error('useGuidePortalAuth must be used inside GuidePortalAuthProvider');
  return ctx;
}
