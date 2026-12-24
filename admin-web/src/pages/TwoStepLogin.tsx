import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { authenticatorOf, twoStepError } from '../lib/twoStep';
import CodeInput from '../components/CodeInput';
import logo from '../assets/logo.png';

/** Asked after the password, for an account that turned on two-step login. */
export default function TwoStepLogin() {
  const { session, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const factor = authenticatorOf(session);
    if (!factor || code.length !== 6) return;
    setChecking(true);
    setError(null);
    // When the code is right the session changes, and the gate opens the dashboard.
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setChecking(false);
    if (!verifyError) return;
    setError(twoStepError(verifyError));
    setCode('');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <form onSubmit={handleSubmit} className="surface-card flex w-full max-w-sm flex-col gap-4 p-6">
        <div>
          <img src={logo} alt="" className="mb-4 h-12 w-auto dark:brightness-0 dark:invert" />
          <h1 className="mb-1 text-xl font-bold text-foreground">باقي خطوة وحدة</h1>
          <p className="text-sm text-muted-foreground">افتح تطبيق المصادقة في جوالك واكتب الرمز.</p>
        </div>
        <CodeInput value={code} onChange={setCode} />
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <button
          type="submit"
          disabled={checking || code.length !== 6}
          className="w-full rounded-lg bg-primary py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {checking ? 'جاري التحقق...' : 'دخول'}
        </button>
        <button
          type="button"
          onClick={signOut}
          className="w-full rounded-lg border border-border py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted"
        >
          الدخول بحساب ثاني
        </button>
        <p className="border-t border-border pt-4 text-xs leading-5 text-muted-foreground">
          ضاع الجوال؟ لو المفتاح محفوظ عندك، أضفه في تطبيق المصادقة بالجوال الجديد. وإذا ما كان محفوظ، مالك النظام يزيل
          الحساب من الفريق ويرسل دعوة جديدة لبريد ثاني.
        </p>
      </form>
    </div>
  );
}
