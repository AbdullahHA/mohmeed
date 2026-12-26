import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { parseNumber } from '../lib/parseNumber';
import { logAction } from '../lib/auditLog';
import { useConfirm } from '../context/ConfirmContext';
import ImageSearchPicker from '../components/ImageSearchPicker';
import StatusFlagEditor from '../components/StatusFlagEditor';
import Switch from '../components/Switch';
import { countOf, PLACES, STAMPS } from '../lib/arabicCount';
import { friendlyDbError } from '../lib/friendlyError';
import { missingFields } from '../lib/missingFields';
import { MONTHS } from '../lib/months';
import { TIME_ZONES } from '../lib/timeZones';

type FormState = {
  id: string;
  name: string;
  country: string;
  tagline: string;
  image_url: string;
  why_visit: string;
  /** 1 to 12. */
  best_months: number[];
  interests: string[];
  latitude: string;
  longitude: string;
  /** IANA name, empty when not set. */
  time_zone: string;
};

const COLUMNS = 'id,name,country,tagline,image_url,why_visit,best_months,interests,latitude,longitude,time_zone';
// Same words as INTEREST_TAGS in the app's src/data/destinations.ts: a city suits a person when the words match.
const INTERESTS = ['مغامرة', 'شواطئ', 'ثقافة', 'عائلي', 'رومانسي', 'طبيعة'];
// What fits on the city's card in the app.
const TAGLINE_LIMIT = 25;

/** Rows of `table` that belong to this city, or null when they can't be counted. */
async function countIn(table: 'places' | 'visited_stamps', destinationId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from(table)
    .select('destination_id', { count: 'exact', head: true })
    .eq('destination_id', destinationId)
    .setHeader(HANDLED_READ_HEADER, '1')
    .abortSignal(AbortSignal.timeout(8000));
  return error ? null : count;
}

/** Every traveler's stamps. Before 0095_release_104.sql is run, the rows themselves are counted. */
async function countStamps(destinationId: string): Promise<number | null> {
  const { data, error } = await supabase
    .rpc('admin_stamp_count', { _destination_id: destinationId })
    .abortSignal(AbortSignal.timeout(8000));
  if (error) return ['PGRST202', '42883'].includes(error.code) ? countIn('visited_stamps', destinationId) : null;
  return data;
}

const EMPTY: FormState = {
  id: '',
  name: '',
  country: '',
  tagline: '',
  image_url: '',
  why_visit: '',
  best_months: [],
  interests: [],
  latitude: '',
  longitude: '',
  time_zone: '',
};

export default function DestinationEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [form, setForm] = useState<FormState>(EMPTY);
  // As saved in the database. Null until 0093_release_103b.sql is run, and the switch is not shown.
  const [savedHidden, setSavedHidden] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [counting, setCounting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [imageNote, setImageNote] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const withHidden = await supabase
        .from('destinations')
        .select(`${COLUMNS},is_hidden`)
        .eq('id', id)
        .setHeader(HANDLED_READ_HEADER, '1')
        .single();
      if (withHidden.data) {
        setSavedHidden(withHidden.data.is_hidden);
        setHidden(withHidden.data.is_hidden);
      }
      const { data } = withHidden.error
        ? await supabase.from('destinations').select(COLUMNS).eq('id', id).single()
        : withHidden;
      if (data) {
        setForm({
          ...(data as any),
          best_months: data.best_months ?? [],
          interests: data.interests ?? [],
          latitude: data.latitude != null ? String(data.latitude) : '',
          longitude: data.longitude != null ? String(data.longitude) : '',
          time_zone: data.time_zone ?? '',
        });
      }
      setLoading(false);
    })();
  }, [id, isNew]);

  const taglineLength = [...form.tagline.trim()].length;

  const handleSave = async () => {
    const missing = missingFields({ المعرّف: form.id, الاسم: form.name });
    if (missing) return setError(missing);
    if (taglineLength > TAGLINE_LIMIT) return setError(`الوصف القصير طويل: ${taglineLength} حرف، والحد ${TAGLINE_LIMIT}. اختصره واحفظ.`);
    setError(null);
    const latitude = parseNumber(form.latitude);
    const longitude = parseNumber(form.longitude);
    if (form.latitude.trim() && (latitude === null || Math.abs(latitude) > 90))
      return setError('خط العرض غير صحيح. اكتب رقم مثل 24.7136');
    if (form.longitude.trim() && (longitude === null || Math.abs(longitude) > 180))
      return setError('خط الطول غير صحيح. اكتب رقم مثل 46.6753');
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      country: form.country.trim(),
      tagline: form.tagline.trim(),
      image_url: form.image_url.trim(),
      why_visit: form.why_visit.trim(),
      best_months: form.best_months,
      interests: form.interests,
      latitude,
      longitude,
      time_zone: form.time_zone || null,
      ...(savedHidden === null ? {} : { is_hidden: hidden }),
    };
    const { error: saveError } = isNew
      ? await supabase.from('destinations').insert({ id: form.id.trim(), ...payload })
      : await supabase.from('destinations').update(payload).eq('id', id);
    setSaving(false);
    if (saveError) {
      setError(friendlyDbError(saveError));
      return;
    }
    logAction({
      type: 'content',
      action: isNew ? 'إضافة وجهة' : 'تحديث وجهة',
      target: payload.name,
      ...(hidden === (savedHidden ?? false) ? {} : { diff: { is_hidden: { before: savedHidden, after: hidden } } }),
    });
    navigate('/destinations');
  };

  const handleDelete = async () => {
    if (!id) return;
    setCounting(true);
    const [places, stamps] = await Promise.all([countIn('places', id), countStamps(id)]);
    setCounting(false);
    const description = [
      savedHidden === false ? 'الأفضل تخفيها: أطفئ «ظاهرة في التطبيق» واحفظ، وترجعها متى ما بغيت.\n' : null,
      savedHidden === true ? 'المدينة مخفية عن الناس الحين، وتقدر تتركها كذا بدون حذف.\n' : null,
      'لو حذفتها، ينحذف معها كل المرتبط فيها وما يرجع:',
      `• الأماكن: ${places === null ? 'ما قدرنا نعرف العدد' : places === 0 ? 'ما فيها أماكن' : countOf(places, PLACES)}`,
      `• أختام المسافرين: ${stamps === null ? 'ما قدرنا نعرف العدد' : stamps === 0 ? 'ما فيها أختام' : countOf(stamps, STAMPS)}`,
    ]
      .filter((line) => line !== null)
      .join('\n');
    if (!(await confirm({ title: `حذف "${form.name}" نهائيًا؟`, description, confirmLabel: 'حذف نهائي', destructive: true }))) return;
    const { error: deleteError } = await supabase.from('destinations').delete().eq('id', id);
    if (deleteError) {
      setError(friendlyDbError(deleteError));
      return;
    }
    logAction({ type: 'content', action: 'حذف وجهة', target: form.name });
    navigate('/destinations');
  };

  if (loading) return <div className="text-sm text-muted-foreground">جاري التحميل...</div>;

  return (
    <div className="max-w-xl">
      <h1 className="mb-6 text-xl font-bold text-foreground">{isNew ? 'وجهة جديدة' : form.name}</h1>
      <div className="surface-card flex flex-col gap-4 p-5">
        {isNew ? (
          <Field label="المعرّف (بالإنجليزي، فريد)">
            <input
              value={form.id}
              onChange={(e) => setForm({ ...form, id: e.target.value.trim().toLowerCase().replace(/\s+/g, '-') })}
              dir="ltr"
              className="input"
            />
          </Field>
        ) : null}
        <Field label="الاسم">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
        </Field>
        <Field label="الدولة">
          <input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className="input" />
        </Field>
        <Field label="الوصف القصير">
          <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} aria-describedby="tagline-count" className="input" />
          <p id="tagline-count" className={`mt-1 text-xs ${taglineLength > TAGLINE_LIMIT ? 'font-bold text-destructive-ink' : 'text-muted-foreground'}`}>
            {taglineLength} من {TAGLINE_LIMIT} حرف{taglineLength > TAGLINE_LIMIT ? '، ينقطع في التطبيق. اختصره.' : ''}
          </p>
        </Field>
        <Field label="رابط الصورة">
          <div className="flex items-center gap-2">
            <input
              value={form.image_url}
              onChange={(e) => {
                setForm({ ...form, image_url: e.target.value });
                setImageNote(null);
              }}
              dir="ltr"
              className="input flex-1"
            />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="shrink-0 rounded-lg whitespace-nowrap border border-border px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted"
            >
              بحث عن صورة مرخّصة
            </button>
          </div>
          {form.image_url ? (
            <img src={form.image_url} alt="" className="mt-2 h-28 w-full rounded-md object-cover" />
          ) : null}
          {imageNote ? <p className="mt-1 text-xs text-muted-foreground">{imageNote}</p> : null}
        </Field>
        {pickerOpen ? (
          <ImageSearchPicker
            initialQuery={form.name || form.country}
            onClose={() => setPickerOpen(false)}
            onSelect={(url, attribution) => {
              setForm({ ...form, image_url: url });
              setImageNote(`الصورة من ${attribution}، وتنحفظ لما تضغط «حفظ».`);
            }}
          />
        ) : null}
        <Field label="ليش تزورها">
          <textarea
            value={form.why_visit}
            onChange={(e) => setForm({ ...form, why_visit: e.target.value })}
            rows={3}
            className="input"
          />
        </Field>
        <Choices
          label="أحسن الأشهر"
          options={MONTHS.map((name, i) => ({ value: i + 1, name }))}
          chosen={form.best_months}
          onChange={(best_months) => setForm({ ...form, best_months })}
          emptyNote="ما اخترت ولا شهر، فالمدينة ما تطلع لحالها في صفحة الشهر بالتطبيق."
        />
        <Choices
          label="الاهتمامات"
          // A word saved before that isn't in the list stays, and can be taken off.
          options={[...new Set([...INTERESTS, ...form.interests])].map((name) => ({ value: name, name }))}
          chosen={form.interests}
          onChange={(interests) => setForm({ ...form, interests })}
          emptyNote="ما اخترت ولا اهتمام، فالمدينة تنزل آخر الترشيحات."
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="خط العرض (latitude)">
            <input
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: e.target.value })}
              dir="ltr"
              inputMode="decimal"
              placeholder="مثال: 24.7136"
              className="input"
            />
          </Field>
          <Field label="خط الطول (longitude)">
            <input
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: e.target.value })}
              dir="ltr"
              inputMode="decimal"
              placeholder="مثال: 46.6753"
              className="input"
            />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">
          تحديد الإحداثيات يفعّل بطاقة مواقيت الصلاة واتجاه القبلة في صفحة المدينة بالتطبيق.
        </p>
        <Field label="المنطقة الزمنية (تطلع مواقيت الصلاة بتوقيت المدينة)">
          <select value={form.time_zone} onChange={(e) => setForm({ ...form, time_zone: e.target.value })} className="input">
            <option value="">ما تحددت</option>
            {form.time_zone && !TIME_ZONES.some(([zone]) => zone === form.time_zone) ? <option value={form.time_zone}>{form.time_zone}</option> : null}
            {TIME_ZONES.map(([zone, label]) => (
              <option key={zone} value={zone}>{label}</option>
            ))}
          </select>
        </Field>
        {savedHidden !== null ? (
          <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
            <div>
              <div className="text-sm font-semibold text-foreground">ظاهرة في التطبيق</div>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {hidden !== savedHidden
                  ? `بعد الحفظ ${hidden ? 'تختفي المدينة وأماكنها عن الناس، وما ينحذف شي' : 'ترجع المدينة وأماكنها للناس'}.`
                  : hidden
                    ? 'المدينة وأماكنها مخفية عن الناس الحين، وما انحذف منها شي.'
                    : 'أطفئها وتختفي المدينة وأماكنها عن الناس، وما ينحذف شي. ترجعها متى ما بغيت.'}
              </p>
            </div>
            <Switch checked={!hidden} onChange={(shown) => setHidden(!shown)} label="ظاهرة في التطبيق" />
          </div>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <div className="flex items-center justify-between pt-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ'}
          </button>
          {!isNew ? (
            <button onClick={handleDelete} disabled={counting} className="btn-danger">
              {counting ? 'لحظة...' : 'حذف الوجهة'}
            </button>
          ) : null}
        </div>
      </div>

      {!isNew ? (
        <div className="mt-4">
          <StatusFlagEditor destinationId={id} targetLabel={form.name} />
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function Choices<T extends string | number>({
  label,
  options,
  chosen,
  onChange,
  emptyNote,
}: {
  label: string;
  options: { value: T; name: string }[];
  chosen: T[];
  onChange: (chosen: T[]) => void;
  /** What leaving it empty does in the app. */
  emptyNote: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-semibold text-muted-foreground">{label}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {options.map(({ value, name }) => {
          const on = chosen.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? chosen.filter((v) => v !== value) : [...chosen, value])}
              className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                on ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
              }`}
            >
              {name}
            </button>
          );
        })}
      </div>
      {chosen.length === 0 ? <p className="mt-2 rounded-md bg-gold-soft px-3 py-2 text-xs font-semibold leading-5 text-gold-ink">{emptyNote}</p> : null}
    </fieldset>
  );
}
