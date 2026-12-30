import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EditLoadFailed } from '../components/LoadFailed';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';
import { missingFields } from '../lib/missingFields';
import { cleanSteps, isClockTime, planDays, type PlanStep } from '../lib/tripPackages';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import ImageSearchPicker from '../components/ImageSearchPicker';
import Switch from '../components/Switch';

type DraftStep = PlanStep & { key: number };
type Form = { title: string; description: string; image_url: string; is_active: boolean };

// What the database allows.
const TITLE_LIMIT = 150;
const DESCRIPTION_LIMIT = 2000;

let nextKey = 0;
const draft = (step: PlanStep): DraftStep => ({ ...step, key: nextKey++ });

export default function TripPackageEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const [savedActive, setSavedActive] = useState(true);
  const [steps, setSteps] = useState<DraftStep[]>([]);
  // Can be more than the last day with something in it: a day just added is empty.
  const [days, setDays] = useState(0);
  const [cityImage, setCityImage] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [imageNote, setImageNote] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('trip_packages')
        .select('title,description,image_url,itinerary,is_active,destination_id')
        .eq('id', id)
        .single();
      setFailed(!data);
      if (data) {
        const itinerary = (data.itinerary ?? []) as PlanStep[];
        setForm({ title: data.title, description: data.description, image_url: data.image_url, is_active: data.is_active });
        setSavedActive(data.is_active);
        setSteps(itinerary.map(draft));
        setDays(planDays(itinerary));
        const { data: city } = await supabase.from('destinations').select('image_url').eq('id', data.destination_id).maybeSingle();
        setCityImage(city?.image_url ?? '');
      }
      setLoading(false);
    })();
  }, [id, version]);

  const change = (key: number, fields: Partial<PlanStep>) =>
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, ...fields } : s)));

  const addStep = (day: number | null) => setSteps((prev) => [...prev, draft({ title: '', day })]);

  const move = (step: DraftStep, dir: -1 | 1) =>
    setSteps((prev) => {
      const sameDay = prev.filter((s) => (s.day ?? null) === (step.day ?? null));
      const other = sameDay[sameDay.findIndex((s) => s.key === step.key) + dir];
      if (!other) return prev;
      return prev.map((s) => (s.key === step.key ? other : s.key === other.key ? step : s));
    });

  const removeStep = async (step: DraftStep) => {
    if (step.title.trim() && !(await confirm({ title: `إزالة "${step.title}" من الخطة؟`, confirmLabel: 'إزالة', destructive: true }))) return;
    setSteps((prev) => prev.filter((s) => s.key !== step.key));
  };

  /** The days after it move up by one. */
  const removeDay = async (day: number) => {
    const full = steps.some((s) => s.day === day);
    if (full && !(await confirm({ title: `إزالة اليوم ${day} وكل اللي فيه؟`, confirmLabel: 'إزالة', destructive: true }))) return;
    setSteps((prev) => prev.filter((s) => s.day !== day).map((s) => (s.day && s.day > day ? { ...s, day: s.day - 1 } : s)));
    setDays((n) => n - 1);
  };

  const save = async () => {
    if (!form) return;
    const missing = missingFields({ العنوان: form.title, الوصف: form.description });
    if (missing) return setError(missing);
    const itinerary = cleanSteps(steps.map(({ key: _key, ...step }) => step));
    if (itinerary.some((s) => !s.title)) return setError('فيه خطوة بدون عنوان. اكتب عنوانها أو أزلها.');
    setSaving(true);
    setError(null);
    const { data, error: saveError } = await supabase
      .from('trip_packages')
      .update({
        title: form.title.trim(),
        description: form.description.trim(),
        image_url: form.image_url.trim(),
        is_active: form.is_active,
        itinerary,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('id');
    setSaving(false);
    // No row back means the role may look but not change.
    if (saveError || !data?.length) return setError(friendlyDbError(saveError ?? { code: '42501' }));
    logAction({
      type: 'content',
      action: 'تعديل رحلة جاهزة',
      target: form.title.trim(),
      ...(form.is_active === savedActive ? {} : { diff: { is_active: { before: savedActive, after: form.is_active } } }),
    });
    showToast('تم الحفظ');
    navigate('/trip-packages');
  };

  if (loading) return <div className="text-sm text-muted-foreground">جاري التحميل...</div>;
  if (failed) return <EditLoadFailed onRetry={() => setVersion((v) => v + 1)} />;
  if (!form) return <div className="text-sm text-muted-foreground">ما لقينا هذي الرحلة.</div>;

  const noDay = steps.filter((s) => !s.day);
  const dayNumbers = Array.from({ length: days }, (_, i) => i + 1);
  const photo = form.image_url || cityImage;

  const stepList = (list: DraftStep[]) =>
    list.map((step, i) => {
      const time = step.time ?? '';
      return (
        <div key={step.key} className="flex flex-col gap-3 border-t border-border p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_9rem]">
            <Field label="العنوان">
              <input value={step.title} onChange={(e) => change(step.key, { title: e.target.value })} className="input" />
            </Field>
            <Field label="الوقت (اختياري)">
              <input
                value={time}
                onChange={(e) => change(step.key, { time: e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))) })}
                placeholder="مثال: 8:30 م"
                className="input"
              />
            </Field>
          </div>
          {time.trim() && !isClockTime(time.trim()) ? (
            <p className="-mt-1 text-xs text-muted-foreground">هذا الوقت ما يطلع في التطبيق. اكتبه بالساعة، مثل 8:30 م.</p>
          ) : null}
          <Field label="التفاصيل (اختياري)">
            <textarea rows={2} value={step.description ?? ''} onChange={(e) => change(step.key, { description: e.target.value })} className="input" />
          </Field>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              اليوم
              <select value={step.day ?? ''} onChange={(e) => change(step.key, { day: e.target.value ? Number(e.target.value) : null })} className="input w-auto py-1.5">
                <option value="">بدون يوم</option>
                {dayNumbers.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
            <div className="mr-auto flex items-center gap-4">
              <button type="button" onClick={() => move(step, -1)} disabled={i === 0} aria-label="نقل لفوق" className="tap text-muted-foreground disabled:opacity-30">
                ↑
              </button>
              <button type="button" onClick={() => move(step, 1)} disabled={i === list.length - 1} aria-label="نقل لتحت" className="tap text-muted-foreground disabled:opacity-30">
                ↓
              </button>
              <button type="button" onClick={() => removeStep(step)} className="btn-danger-sm">
                إزالة
              </button>
            </div>
          </div>
        </div>
      );
    });

  return (
    <div className="max-w-2xl">
      <h1 className="mb-6 text-xl font-bold text-foreground">{form.title || 'رحلة جاهزة'}</h1>
      <div className="surface-card mb-6 flex flex-col gap-4 p-5">
        <Field label="العنوان">
          <input value={form.title} maxLength={TITLE_LIMIT} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input" />
        </Field>
        <Field label="الوصف">
          <textarea rows={4} value={form.description} maxLength={DESCRIPTION_LIMIT} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input" />
        </Field>
        <Field label="الصورة (بدونها تطلع صورة المدينة)">
          <div className="flex items-center gap-2">
            <input
              value={form.image_url}
              onChange={(e) => {
                setForm({ ...form, image_url: e.target.value });
                setImageNote(null);
              }}
              dir="ltr"
              className="input min-w-0 flex-1"
            />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="shrink-0 rounded-lg whitespace-nowrap border border-border px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted"
            >
              بحث عن صورة مرخّصة
            </button>
          </div>
          {photo ? <img src={photo} alt="" className="mt-2 h-36 w-full rounded-md object-cover" /> : null}
          {imageNote ? <p className="mt-1 text-xs text-muted-foreground">{imageNote}</p> : null}
        </Field>
        <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
          <span className="text-sm font-semibold text-foreground">ظاهرة في التطبيق</span>
          <Switch checked={form.is_active} onChange={(is_active) => setForm({ ...form, is_active })} label="ظاهرة في التطبيق" />
        </div>
      </div>

      <h2 className="mb-3 text-sm font-bold text-foreground">الأيام</h2>
      <div className="flex flex-col gap-4">
        {dayNumbers.map((day) => {
          const list = steps.filter((s) => s.day === day);
          return (
            <section key={day} aria-label={`اليوم ${day}`} className="surface-card overflow-hidden">
              <div className="flex items-center justify-between gap-3 bg-muted/50 px-4 py-3">
                <h3 className="text-sm font-bold text-primary-ink">اليوم {day}</h3>
                <button type="button" onClick={() => removeDay(day)} className="btn-danger-sm">إزالة اليوم</button>
              </div>
              {list.length === 0 ? <p className="border-t border-border p-4 text-sm text-muted-foreground">ما فيه شي في هذا اليوم</p> : stepList(list)}
              <AddStep onClick={() => addStep(day)} />
            </section>
          );
        })}
        {noDay.length > 0 || days === 0 ? (
          <section aria-label="بدون يوم محدد" className="surface-card overflow-hidden">
            <div className="bg-muted/50 px-4 py-3">
              <h3 className="text-sm font-bold text-foreground">بدون يوم محدد</h3>
              {days === 0 ? <p className="mt-1 text-xs text-muted-foreground">إذا الخطة على أيام، أضف يوم واختر لكل خطوة يومها.</p> : null}
            </div>
            {stepList(noDay)}
            <AddStep onClick={() => addStep(null)} />
          </section>
        ) : null}
        <button
          type="button"
          onClick={() => setDays((n) => n + 1)}
          className="self-start rounded-lg whitespace-nowrap border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted"
        >
          + يوم جديد
        </button>
      </div>

      {error ? <p role="alert" className="mt-4 text-sm text-destructive">{error}</p> : null}
      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ'}
        </button>
        <button
          onClick={() => navigate('/trip-packages')}
          className="rounded-lg whitespace-nowrap border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted"
        >
          إلغاء
        </button>
      </div>

      {pickerOpen ? (
        <ImageSearchPicker
          initialQuery=""
          onClose={() => setPickerOpen(false)}
          onSelect={(url, attribution) => {
            setForm((current) => current && { ...current, image_url: url });
            setImageNote(`الصورة من ${attribution}، وتنحفظ لما تضغط «حفظ».`);
          }}
        />
      ) : null}
    </div>
  );
}

function AddStep({ onClick }: { onClick: () => void }) {
  return (
    <div className="border-t border-border p-3">
      <button
        type="button"
        onClick={onClick}
        className="rounded-lg whitespace-nowrap px-3 py-1.5 text-xs font-bold text-primary-ink transition-colors hover:bg-muted"
      >
        + خطوة
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
