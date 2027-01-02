import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { friendlyDbError, saveFailure } from '../lib/friendlyError';
import { missingFields } from '../lib/missingFields';
import { MONTHS } from '../lib/months';
import { storePhoto } from '../lib/dashboardPhotos';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import Drawer from '../components/Drawer';
import ImageSearchPicker from '../components/ImageSearchPicker';

type Row = {
  id: string;
  label: string;
  image_url: string | null;
  destination_id: string;
  months: number[];
  is_active: boolean;
  sort_order: number;
};
type Destination = { id: string; name: string; image_url: string };
type Form = Omit<Row, 'id' | 'sort_order'> & { id: string | null };

const EMPTY: Form = { id: null, label: '', image_url: null, destination_id: '', months: [], is_active: true };
const LABEL_LIMIT = 40;
// Shown at 80pt in the app, up to 3x on an iPhone.
const PHOTO_SIZE = 600;

function shownNow(row: Row): boolean {
  return row.is_active && (row.months.length === 0 || row.months.includes(new Date().getMonth() + 1));
}

export default function SeasonHighlights() {
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [opened, setOpened] = useState<Form | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('seasonal_highlights')
      .select('id,label,image_url,destination_id,months,is_active,sort_order')
      .order('sort_order');
    setLoadError(error ? friendlyDbError(error) : null);
    if (!error) setRows(data as Row[]);
  }, []);

  useEffect(() => {
    load();
    supabase
      .from('destinations')
      .select('id,name,image_url')
      .order('sort_order')
      .then(({ data }) => setDestinations((data ?? []) as Destination[]));
  }, [load]);

  const photoOf = (item: { image_url: string | null; destination_id: string }) =>
    item.image_url || destinations.find((d) => d.id === item.destination_id)?.image_url || '';

  const closeSearch = useCallback(() => setSearchOpen(false), []);

  const open = (next: Form) => {
    setFormError(null);
    setOpened(next);
    setForm(next);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setUploading(true);
    try {
      const url = await storePhoto(file, PHOTO_SIZE);
      setForm((current) => current && { ...current, image_url: url });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'تعذّر رفع الصورة.');
    }
    setUploading(false);
  };

  const save = async () => {
    if (!form) return;
    const missing = missingFields({ العنوان: form.label, الوجهة: form.destination_id });
    if (missing) return setFormError(missing);
    setSaving(true);
    const { id, ...fields } = form;
    const payload = { ...fields, label: form.label.trim() };
    const saved = id
      ? await supabase.from('seasonal_highlights').update(payload).eq('id', id).select('id')
      : await supabase
          .from('seasonal_highlights')
          .insert({ ...payload, sort_order: Math.max(0, ...(rows ?? []).map((r) => r.sort_order)) + 1 });
    setSaving(false);
    const saveError = saveFailure(saved);
    if (saveError) return setFormError(saveError);
    logAction({ type: 'content', action: id ? 'تعديل لفتة موسم' : 'إضافة لفتة موسم', target: payload.label });
    showToast('تم الحفظ');
    setForm(null);
    load();
  };

  const remove = async () => {
    if (!form?.id) return;
    if (!(await confirm({ title: `حذف "${form.label}" نهائيًا؟`, confirmLabel: 'حذف', destructive: true }))) return;
    const { error } = await supabase.from('seasonal_highlights').delete().eq('id', form.id);
    if (error) return setFormError(friendlyDbError(error));
    logAction({ type: 'content', action: 'حذف لفتة موسم', target: form.label });
    setForm(null);
    load();
  };

  const move = async (index: number, dir: -1 | 1) => {
    if (!rows) return;
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(index + dir, 0, item);
    setRows(next);
    const results = await Promise.all(
      next.flatMap((row, i) =>
        row.sort_order === i + 1 ? [] : [supabase.from('seasonal_highlights').update({ sort_order: i + 1 }).eq('id', row.id)]
      )
    );
    const failed = results.find((r) => r.error);
    if (failed) setLoadError(friendlyDbError(failed.error));
    load();
  };

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground">لفتات الموسم</h1>
        <button
          onClick={() => open(EMPTY)}
          className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          + لفتة جديدة
        </button>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        الدوائر اللي تظهر في الصفحة الرئيسية بالتطبيق. كل وحدة لها صورة وأشهر تظهر فيها، والضغط عليها يفتح الوجهة. تواريخ الإجازات من صفحة{' '}
        <Link to="/school-holidays" className="font-bold text-primary-ink underline underline-offset-2">
          إجازات المدارس
        </Link>
        .
      </p>

      {loadError ? (
        <div className="surface-card mb-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-destructive">
          {loadError}
          <button onClick={load} className="font-bold text-primary-ink">إعادة المحاولة</button>
        </div>
      ) : null}

      {rows === null ? (
        loadError ? null : <div className="text-sm text-muted-foreground">جاري التحميل...</div>
      ) : (
        <div className="surface-card divide-y divide-border">
          {rows.length === 0 ? <div className="p-4 text-sm text-muted-foreground">ما فيه لفتات بعد، والقسم مخفي في التطبيق.</div> : null}
          {rows.map((row, i) => (
            <div key={row.id} className="flex items-center gap-3 p-3">
              <button onClick={() => open(row)} className="flex min-w-0 flex-1 items-center gap-3 text-right">
                <img src={photoOf(row)} alt="" className="h-14 w-14 shrink-0 rounded-full bg-muted object-cover" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-foreground">{row.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {destinations.find((d) => d.id === row.destination_id)?.name ?? row.destination_id}
                    {' · '}
                    {row.months.length === 0 ? 'طول السنة' : row.months.map((m) => MONTHS[m - 1]).join('، ')}
                  </span>
                </span>
              </button>
              {shownNow(row) ? (
                <span className="badge bg-success-soft text-success-ink">تظهر الآن</span>
              ) : (
                <span className="badge bg-muted text-muted-foreground">{row.is_active ? 'خارج موسمها' : 'مخفية'}</span>
              )}
              <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="نقل لفوق" className="tap text-muted-foreground disabled:opacity-30">
                ↑
              </button>
              <button
                onClick={() => move(i, 1)}
                disabled={i === rows.length - 1}
                aria-label="نقل لتحت"
                className="tap text-muted-foreground disabled:opacity-30"
              >
                ↓
              </button>
            </div>
          ))}
        </div>
      )}

      <Drawer
        open={form !== null}
        unsaved={!searchOpen && form !== null && JSON.stringify(form) !== JSON.stringify(opened)}
        onClose={() => !searchOpen && setForm(null)}
        title={form?.id ? 'تعديل اللفتة' : 'لفتة جديدة'}
      >
        {form ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-4">
              {photoOf(form) ? (
                <img src={photoOf(form)} alt="معاينة الصورة" className="h-24 w-24 shrink-0 rounded-full bg-muted object-cover" />
              ) : (
                <div className="h-24 w-24 shrink-0 rounded-full bg-muted" />
              )}
              <div className="flex flex-col items-start gap-2">
                <button
                  onClick={() => setSearchOpen(true)}
                  className="rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  بحث عن صورة مرخّصة
                </button>
                <label className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm font-bold text-foreground focus-within:border-primary hover:bg-muted">
                  {uploading ? 'جاري الرفع...' : 'رفع صورة من جهازك'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {form.image_url ? (
                  <button onClick={() => setForm({ ...form, image_url: null })} className="btn-danger">
                    إزالة الصورة
                  </button>
                ) : null}
              </div>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">
              بدون صورة تظهر صورة الوجهة. الأفضل صورة عنصرها في النص. واللي ترفعها من جهازك تكون تصويرك أو عندك حق استخدامها.
            </p>

            <div>
              <label htmlFor="highlight-label" className="mb-1 block text-xs font-semibold text-muted-foreground">العنوان</label>
              <input
                id="highlight-label"
                value={form.label}
                maxLength={LABEL_LIMIT}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="مثال: نافورة جدة"
                className="input"
              />
            </div>
            <div>
              <label htmlFor="highlight-destination" className="mb-1 block text-xs font-semibold text-muted-foreground">
                الوجهة اللي تفتح عند الضغط
              </label>
              <select
                id="highlight-destination"
                value={form.destination_id}
                onChange={(e) => setForm({ ...form, destination_id: e.target.value })}
                className="input"
              >
                <option value="">اختر الوجهة</option>
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <fieldset>
              <legend className="mb-2 text-xs font-semibold text-muted-foreground">الأشهر (بدون اختيار تظهر طول السنة)</legend>
              <div className="grid grid-cols-4 gap-2">
                {MONTHS.map((name, i) => {
                  const on = form.months.includes(i + 1);
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setForm({ ...form, months: on ? form.months.filter((m) => m !== i + 1) : [...form.months, i + 1] })
                      }
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold ${
                        on ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground'
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              تظهر في التطبيق
            </label>

            {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
            <div className="flex items-center justify-between">
              <button
                onClick={save}
                disabled={saving || uploading}
                className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ'}
              </button>
              {form.id ? (
                <button onClick={remove} className="btn-danger">حذف</button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Drawer>
      {searchOpen ? (
        <ImageSearchPicker
          initialQuery=""
          maxSize={PHOTO_SIZE}
          onClose={closeSearch}
          onSelect={(url) => setForm((current) => current && { ...current, image_url: url })}
        />
      ) : null}
    </div>
  );
}
