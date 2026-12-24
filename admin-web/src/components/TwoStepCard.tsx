import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { authenticatorOf, twoStepError } from '../lib/twoStep';
import CodeInput from './CodeInput';

type Setup = { factorId: string; qr: string; secret: string };

const PRIMARY =
  'rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50';
const SECONDARY =
  'rounded-lg whitespace-nowrap border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50';

/** Two-step login for your own account: a code from an authenticator app on top of the password. */
export default function TwoStepCard() {
  const { session, profile } = useAuth();
  const { showToast } = useToast();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const authenticator = authenticatorOf(session);

  const close = () => {
    setSetup(null);
    setTurningOff(false);
    setCode('');
    setError(null);
  };

  const start = async () => {
    setBusy(true);
    setError(null);
    // One left from a setup that was never finished would count against the limit.
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const factor of factors?.all ?? []) {
      if (factor.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Yalla Nsafer' });
    setBusy(false);
    if (enrollError) {
      setError(twoStepError(enrollError));
      return;
    }
    setSetup({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };

  const cancelSetup = () => {
    if (setup) supabase.auth.mfa.unenroll({ factorId: setup.factorId });
    close();
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      showToast('انتسخ المفتاح');
    } catch {
      showToast('ما انتسخ. حدّد المفتاح وانسخه بيدك.');
    }
  };

  const finish = (action: string, message: string) => {
    close();
    showToast(message);
    logAction({ type: 'security', action, target: profile?.name ?? '' });
  };

  const turnOn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setup || code.length !== 6) return;
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.factorId, code });
    setBusy(false);
    if (verifyError) {
      setError(twoStepError(verifyError));
      setCode('');
      return;
    }
    finish('تفعيل الدخول بخطوتين', 'تفعّل الدخول بخطوتين');
  };

  const turnOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authenticator || code.length !== 6) return;
    setBusy(true);
    setError(null);
    const factorId = authenticator.id;
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    const { error: failed } = verifyError ? { error: verifyError } : await supabase.auth.mfa.unenroll({ factorId });
    if (!failed) await supabase.auth.refreshSession();
    setBusy(false);
    if (failed) {
      setError(twoStepError(failed));
      setCode('');
      return;
    }
    finish('إيقاف الدخول بخطوتين', 'توقف الدخول بخطوتين');
  };

  const errorLine = error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null;

  return (
    <section aria-label="الدخول بخطوتين" className="surface-card mb-6 flex flex-col gap-4 p-5">
      <div>
        <div className="mb-1 flex items-center gap-2">
          <h2 className="text-sm font-bold text-foreground">الدخول بخطوتين</h2>
          <span className={`badge ${authenticator ? 'bg-success-soft text-success-ink' : 'bg-muted text-muted-foreground'}`}>
            {authenticator ? 'مفعّل' : 'غير مفعّل'}
          </span>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          رمز من جوالك بعد كلمة المرور أو جوجل، عشان ما يفتح اللوحة أحد غيرك لو تسربت كلمة المرور. اختياري حاليًا.
        </p>
      </div>

      {setup ? (
        <form onSubmit={turnOn} className="flex flex-col gap-4">
          <p className="text-sm text-foreground">1. صوّر المربع من تطبيق مصادقة، مثل Google Authenticator أو «كلمات السر» في الآيفون.</p>
          <img src={setup.qr} alt="مربع الإضافة لتطبيق المصادقة" className="h-48 w-48 self-center rounded-lg bg-white p-2" />
          <div>
            <div className="mb-1 text-xs font-semibold text-muted-foreground">أو اكتب المفتاح بنفسك</div>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3">
              <code dir="ltr" className="min-w-0 text-sm font-bold break-words text-foreground select-all">
                {setup.secret.replace(/(.{4})(?=.)/g, '$1 ')}
              </code>
              <button type="button" onClick={() => copySecret(setup.secret)} className="shrink-0 rounded-lg bg-card px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-secondary">
                نسخ
              </button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              احفظ المفتاح في مكان آمن. لو ضاع الجوال، تضيفه في الجوال الجديد وترجع لك الرموز. ما نقدر نعرضه مرة ثانية.
            </p>
          </div>
          <p className="text-sm text-foreground">2. اكتب الرمز اللي ظهر في التطبيق.</p>
          <CodeInput value={code} onChange={setCode} />
          <p className="text-xs leading-5 text-muted-foreground">
            كل مرة تكتب فيها الرمز، ينتهي دخول نفس الحساب في الأجهزة الثانية، ومنها تطبيق يلا نسافر.
          </p>
          {errorLine}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy || code.length !== 6} className={PRIMARY}>
              {busy ? 'جاري التحقق...' : 'تفعيل'}
            </button>
            <button type="button" onClick={cancelSetup} disabled={busy} className={SECONDARY}>
              إلغاء
            </button>
          </div>
        </form>
      ) : turningOff ? (
        <form onSubmit={turnOff} className="flex flex-col gap-4">
          <p className="text-sm text-foreground">اكتب الرمز الظاهر الحين عشان نتأكد إنه أنت. بعدها يصير الدخول بدون رمز.</p>
          <CodeInput value={code} onChange={setCode} />
          {errorLine}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy || code.length !== 6} className="btn-danger">
              {busy ? 'جاري الإيقاف...' : 'إيقاف الدخول بخطوتين'}
            </button>
            <button type="button" onClick={close} disabled={busy} className={SECONDARY}>
              إلغاء
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-xs leading-5 text-muted-foreground">
            لو ضاع الجوال وما كان المفتاح محفوظ، مالك النظام يزيل الحساب من الفريق ويرسل دعوة جديدة لبريد ثاني. ومالك
            النظام ما يقدر يزيل نفسه، فالأفضل يكون في الفريق مالك ثاني.
          </p>
          {errorLine}
          <div>
            {authenticator ? (
              <button type="button" onClick={() => setTurningOff(true)} className="btn-danger">
                إيقاف
              </button>
            ) : (
              <button type="button" onClick={start} disabled={busy} className={PRIMARY}>
                {busy ? 'لحظة...' : 'تفعيل الدخول بخطوتين'}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
