import { useEffect, useState } from 'react';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';
import { missingFields } from '../lib/missingFields';
import { lastNDays } from '../lib/riyadhDays';
import { useToast } from '../context/ToastContext';
import Drawer from '../components/Drawer';
import Switch from '../components/Switch';

type Holiday = { id: string; name: string; starts_on: string; ends_on: string | null; enabled: boolean };
type Form = { id: string | null; name: string; starts_on: string; ends_on: string };

const COLUMNS = 'id,name,starts_on,ends_on,enabled';
const EMPTY: Form = { id: null, name: '', starts_on: '', ends_on: '' };
const NAME_LIMIT = 40;

const readHolidays = () =>
  supabase
    .from('school_holidays')
    .select(COLUMNS)
    .order('starts_on')
    .setHeader(HANDLED_READ_HEADER, '1')
    .overrideTypes<Holiday[], { merge: false }>();

const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });

export default function SchoolHolidays() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<Holiday[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [opened, setOpened] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [today] = lastNDays(1);

  // Each change reads the list again.
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    let active = true;
    readHolidays().then(({ data, error }) => {
      if (!active) return;
      setLoadError(error ? friendlyDbError(error) : null);
      if (!error) setRows(data);
    });
    return () => {
      active = false;
    };
  }, [version]);

  /** Returns an error message, or null when saved. */
  const store = async (id: string | null, fields: Partial<Omit<Holiday, 'id'>>, title: string): Promise<string | null> => {
    setSaving(true);
    const change = { ...fields, updated_at: new Date().toISOString() };
    const { data, error } = id
      ? await supabase.from('school_holidays').update(change).eq('id', id).select('id')
      : await supabase.from('school_holidays').insert(change).select('id');
    setSaving(false);
    // No row back means the role may look but not change.
    if (error || !data?.length) return friendlyDbError(error ?? { code: '42501' });
    const before = rows?.find((r) => r.id === id);
    const changed = Object.entries(fields).filter(([key, after]) => before?.[key as keyof Holiday] !== after);
    logAction({
      type: 'content',
      action: id ? 'تعديل إجازة مدارس' : 'إضافة إجازة مدارس',
      target: title,
      diff: Object.fromEntries(changed.map(([key, after]) => [key, { before: before?.[key as keyof Holiday] ?? null, after }])),
    });
    load();
    return null;
  };

  const save = async () => {
    if (!form) return;
    const name = form.name.trim();
    const missing = missingFields({ الاسم: name, 'من يوم': form.starts_on });
    if (missing) return setFormError(missing);
    if (form.ends_on && form.ends_on < form.starts_on) return setFormError('يوم النهاية قبل يوم البداية.');
    const failed = await store(
      form.id,
      { name, starts_on: form.starts_on, ends_on: form.ends_on || null, ...(form.id ? {} : { enabled: true }) },
      name
    );
    if (failed) return setFormError(failed);
    showToast('تم الحفظ');
    setForm(null);
  };

  const toggle = async (row: Holiday, enabled: boolean) => {
    const failed = await store(row.id, { enabled }, row.name);
    showToast(failed ?? `${enabled ? 'تفعيل' : 'إيقاف'} «${row.name}»`);
  };

  const open = (next: Form) => {
    setFormError(null);
    setOpened(next);
    setForm(next);
  };

  return (
    <div className="max-w-3xl">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">إجازات المدارس</h1>
        {rows ? (
          <button
            onClick={() => open(EMPTY)}
            className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            + إجازة جديدة
          </button>
        ) : null}
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        التطبيق يعد الأيام الباقية على أقرب إجازة. اكتب التواريخ مثل ما أعلنتها وزارة التعليم.
      </p>

      {loadError ? (
        <div role="alert" className="surface-card mb-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-destructive">
          {loadError}
          <button
            onClick={load}
            className="rounded-lg whitespace-nowrap border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : null}

      {rows === null ? (
        loadError ? null : <div className="text-sm text-muted-foreground">جاري التحميل...</div>
      ) : (
        <div className="surface-card divide-y divide-border">
          {rows.length === 0 ? <div className="p-4 text-sm text-muted-foreground">ما فيه إجازات بعد.</div> : null}
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-foreground">{row.name}</span>
                  <HolidayStatus row={row} today={today} />
                </div>
                <div className="num mt-1 text-xs text-muted-foreground">
                  من {formatDay(row.starts_on)}
                  {row.ends_on ? ` إلى ${formatDay(row.ends_on)}` : '، بدون يوم نهاية'}
                </div>
              </div>
              <button
                onClick={() => open({ ...row, ends_on: row.ends_on ?? '' })}
                className="shrink-0 rounded-lg whitespace-nowrap border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
              >
                تعديل
              </button>
              <Switch checked={row.enabled} onChange={(enabled) => toggle(row, enabled)} label={`إظهار ${row.name}`} disabled={saving} />
            </div>
          ))}
        </div>
      )}

      <Drawer
        open={form !== null}
        unsaved={form !== null && JSON.stringify(form) !== JSON.stringify(opened)}
        onClose={() => setForm(null)}
        title={form?.id ? 'تعديل الإجازة' : 'إجازة جديدة'}
      >
        {form ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
            className="flex flex-col gap-4"
          >
            <label className="block text-xs font-semibold text-muted-foreground">
              <span className="mb-1 block">الاسم</span>
              <input
                value={form.name}
                maxLength={NAME_LIMIT}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: إجازة عيد الفطر"
                className="input"
              />
            </label>
            <label className="block text-xs font-semibold text-muted-foreground">
              <span className="mb-1 block">من يوم</span>
              <input type="date" value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} className="input" />
            </label>
            <label className="block text-xs font-semibold text-muted-foreground">
              <span className="mb-1 block">إلى يوم (اتركه فاضي إذا ما انعلن)</span>
              <input
                type="date"
                value={form.ends_on}
                min={form.starts_on || undefined}
                onChange={(e) => setForm({ ...form, ends_on: e.target.value })}
                className="input"
              />
            </label>
            {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ'}
              </button>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg whitespace-nowrap border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted"
              >
                إلغاء
              </button>
            </div>
          </form>
        ) : null}
      </Drawer>
    </div>
  );
}

function HolidayStatus({ row, today }: { row: Holiday; today: string }) {
  if (!row.enabled) return <span className="badge bg-muted text-muted-foreground">مخفية</span>;
  if (row.ends_on && row.ends_on < today) return <span className="badge bg-muted text-muted-foreground">خلصت</span>;
  if (row.starts_on <= today) return <span className="badge bg-success-soft text-success-ink">جارية الحين</span>;
  return null;
}
