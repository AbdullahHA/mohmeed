import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useGuidePortalAuth } from '../context/GuidePortalAuthContext';
import logo from '../assets/logo.png';

export default function GuidePortalLogin() {
  const { session, loading, signIn } = useGuidePortalAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">جاري التحميل...</div>;
  }
  if (session) return <Navigate to="/guide-portal" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    setError(null);
    const { error: signInError } = await signIn(email.trim(), password);
    setSubmitting(false);
    if (signInError) setError('بيانات الدخول غير صحيحة');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <form onSubmit={handleSubmit} className="surface-card w-full max-w-sm p-6">
        <img src={logo} alt="" className="mb-4 h-12 w-auto dark:brightness-0 dark:invert" />
        <h1 className="mb-1 text-xl font-bold text-foreground">بوابة المرشدين السياحيين</h1>
        <p className="mb-6 text-sm text-muted-foreground">سجّل دخولك بالحساب اللي استلمت بريد تفعيله بعد اعتماد طلبك.</p>

        <label className="mb-1 block text-xs font-semibold text-muted-foreground">البريد الإلكتروني</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
          dir="ltr"
        />

        <label className="mb-1 block text-xs font-semibold text-muted-foreground">كلمة المرور</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
          dir="ltr"
        />

        {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-primary py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {submitting ? 'جاري الدخول...' : 'دخول'}
        </button>
      </form>
    </div>
  );
}
