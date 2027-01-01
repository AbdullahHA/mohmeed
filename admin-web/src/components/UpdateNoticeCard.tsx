import { useEffect, useState } from 'react';
import { supabase, HANDLED_READ_HEADER } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';

type Notice = { enabled: boolean; min_version: string; message: string };

const VERSION = /^\d{1,3}(\.\d{1,3}){1,2}$/;

/** «حدّث التطبيق» in the app, for versions older than the one set here. */
export default function UpdateNoticeCard() {
  const { showToast } = useToast();
  const [saved, setSaved] = useState<Notice | null>(null);
  const [version, setVersion] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error: loadError } = await supabase.from('app_update_notice').select('enabled,min_version,message').setHeader(HANDLED_READ_HEADER, '1').maybeSingle();
      if (loadError) {
        setError(friendlyDbError(loadError));
        return;
      }
      if (!data) return;
      setSaved(data);
      setVersion(data.min_version);
      setMessage(data.message);
    })();
  }, []);

  const save = async (change: Partial<Notice>) => {
    if (!saved || saving) return;
    const next = { ...saved, ...change };
    if (!VERSION.test(next.min_version)) return setError('رقم النسخة لازم يكون مثل 1.0.2');
    if (!next.message.trim()) return setError('اكتب نص الرسالة');
    setError(null);
    setSaving(true);
    const { data, error: saveError } = await supabase
      .from('app_update_notice')
      .update({ ...next, message: next.message.trim(), updated_at: new Date().toISOString() })
      .eq('id', true)
      .select('enabled');
    setSaving(false);
    if (saveError || !data?.length) {
      setError(saveError ? friendlyDbError(saveError) : 'ما انحفظت. هذي الصفحة للمالك فقط.');
      return;
    }
    setSaved(next);
    showToast(change.enabled === undefined ? 'انحفظت الرسالة' : next.enabled ? 'الرسالة تظهر الحين' : 'انطفت الرسالة');
    logAction({ type: 'settings', action: 'رسالة التحديث', target: next.enabled ? `مفعّلة للأقدم من ${next.min_version}` : 'مطفية', diff: { before: saved, after: next } });
  };

  const changed = saved !== null && (version.trim() !== saved.min_version || message.trim() !== saved.message);

  return (
    <section className="surface-card mb-6 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">رسالة التحديث</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {saved ? `تظهر للنسخ الأقدم من ${saved.min_version}` : 'تظهر داخل التطبيق للي نسخته قديمة'}
          </p>
        </div>
        {saved ? (
          <button
            type="button"
            role="switch"
            aria-checked={saved.enabled}
            aria-label="رسالة التحديث"
            // The switch would turn it on for the version saved before, and not the one typed.
            disabled={saving || (changed && !saved.enabled)}
            title={changed && !saved.enabled ? 'احفظ التعديل أول' : undefined}
            onClick={() => save({ enabled: !saved.enabled })}
            className={`flex h-7 w-12 shrink-0 items-center rounded-full px-1 transition-colors disabled:opacity-50 ${
              saved.enabled ? 'justify-end bg-primary' : 'justify-start bg-border'
            }`}
          >
            <span className="h-5 w-5 rounded-full bg-white shadow-sm" />
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      {saved ? (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-[10rem_1fr]">
            <label className="block text-xs text-muted-foreground">
              <span className="mb-1 block">تظهر للأقدم من نسخة</span>
              <input dir="ltr" className="input" value={version} onChange={(e) => setVersion(e.target.value)} />
            </label>
            <label className="block text-xs text-muted-foreground">
              <span className="mb-1 block">نص الرسالة</span>
              <input className="input" maxLength={160} value={message} onChange={(e) => setMessage(e.target.value)} />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{changed && !saved.enabled ? 'احفظ التعديل أول، وبعدها شغّلها. ' : ''}شغّلها بعد ما تنزل النسخة الجديدة في الأب ستور. ما تظهر في 1.0.1 وأقدم.</p>
            {changed ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => save({ min_version: version.trim(), message: message.trim() })}
                className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                حفظ
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
