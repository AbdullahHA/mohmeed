import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';
import { normalizeContact, type ContactKey } from '../lib/contactChannels';

const GROUPS: { title: string; fields: { key: ContactKey; label: string; hint: string; rtl?: boolean }[] }[] = [
  {
    title: 'التواصل المباشر',
    fields: [
      { key: 'whatsapp', label: 'واتساب', hint: '0501234567' },
      { key: 'phone', label: 'رقم الاتصال', hint: '0501234567' },
      { key: 'email', label: 'البريد', hint: 'name@example.com' },
      { key: 'hours', label: 'أوقات الرد', hint: 'مثال: كل يوم من 9 صباحًا إلى 9 مساءً', rtl: true },
    ],
  },
  {
    title: 'الحسابات الرسمية',
    fields: [
      { key: 'instagram', label: 'إنستغرام', hint: 'اسم الحساب أو رابطه' },
      { key: 'x', label: 'إكس', hint: 'اسم الحساب أو رابطه' },
      { key: 'tiktok', label: 'تيك توك', hint: 'اسم الحساب أو رابطه' },
      { key: 'snapchat', label: 'سناب شات', hint: 'اسم الحساب أو رابطه' },
      { key: 'youtube', label: 'يوتيوب', hint: 'اسم القناة أو رابطها' },
      { key: 'linkedin', label: 'لينكدإن', hint: 'رابط صفحة الشركة' },
      { key: 'facebook', label: 'فيسبوك', hint: 'اسم الصفحة أو رابطها' },
    ],
  },
];
const FIELDS = GROUPS.flatMap((g) => g.fields);
type Values = Partial<Record<ContactKey, string>>;

export default function Contact() {
  const { showToast } = useToast();
  const [saved, setSaved] = useState<Values | null>(null);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Values>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setError(null);
    const { data, error: loadError } = await supabase.from('contact_channels').select('key,value');
    if (loadError) {
      setError(friendlyDbError(loadError));
      return;
    }
    const loaded = Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as Values;
    setSaved(loaded);
    setValues(loaded);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    if (!saved || saving) return;
    const next: Values = {};
    const problems: Values = {};
    for (const { key } of FIELDS) {
      const result = normalizeContact(key, values[key] ?? '');
      if ('error' in result) problems[key] = result.error;
      else next[key] = result.value;
    }
    setErrors(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;

    const changed = FIELDS.filter(({ key }) => (next[key] ?? '') !== (saved[key] ?? ''));
    if (changed.length === 0) {
      setValues(next);
      showToast('ما فيه تغيير');
      return;
    }
    const filled = changed.filter(({ key }) => next[key]);
    const emptied = changed.filter(({ key }) => !next[key]);
    setSaving(true);
    let failure = null;
    if (filled.length > 0) {
      const now = new Date().toISOString();
      const { error: e } = await supabase
        .from('contact_channels')
        .upsert(filled.map(({ key }) => ({ key, value: next[key]!, updated_at: now })), { onConflict: 'key' });
      failure = e;
    }
    if (!failure && emptied.length > 0) {
      const { error: e } = await supabase.from('contact_channels').delete().in('key', emptied.map(({ key }) => key));
      failure = e;
    }
    setSaving(false);
    if (failure) {
      setError(friendlyDbError(failure));
      return;
    }
    setSaved(next);
    setValues(next);
    showToast('انحفظت، وتظهر الحين بالتطبيق');
    logAction({
      type: 'settings',
      action: 'تعديل بيانات التواصل',
      target: changed.map((f) => f.label).join('، '),
      diff: Object.fromEntries(changed.map(({ key }) => [key, { before: saved[key] ?? null, after: next[key] || null }])),
    });
  };

  return (
    <div className="max-w-2xl">
      <h1 className="mb-1 text-xl font-bold text-foreground">تواصل معنا</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        هذي اللي تظهر للمستخدم في صفحة "تواصل معنا" بالتطبيق. الخانة الفاضية ما تظهر.
      </p>
      {error ? (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 text-sm text-destructive">
          <span>{error}</span>
          {saved === null ? (
            <button type="button" onClick={load} className="font-bold underline">إعادة التحميل</button>
          ) : null}
        </div>
      ) : null}
      {saved === null ? (
        error ? null : <p className="text-sm text-muted-foreground">جاري التحميل...</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {GROUPS.map((group) => (
            <section key={group.title} className="surface-card mb-4 p-4">
              <h2 className="mb-3 text-sm font-bold text-foreground">{group.title}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {group.fields.map((f) => (
                  <label key={f.key} className="block text-sm text-foreground">
                    <span className="mb-1 block">{f.label}</span>
                    <input
                      dir={f.rtl ? 'rtl' : 'ltr'}
                      className="input"
                      placeholder={f.hint}
                      value={values[f.key] ?? ''}
                      onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      aria-invalid={!!errors[f.key]}
                    />
                    {errors[f.key] ? <span className="mt-1 block text-xs text-destructive">{errors[f.key]}</span> : null}
                  </label>
                ))}
              </div>
            </section>
          ))}
          <button
            type="submit"
            disabled={saving}
            className="rounded-full whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ'}
          </button>
        </form>
      )}
    </div>
  );
}
