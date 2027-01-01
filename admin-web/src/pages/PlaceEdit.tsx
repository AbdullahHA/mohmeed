import { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { EditLoadFailed } from '../components/LoadFailed';
import { supabase } from '../lib/supabase';
import { parseNumber } from '../lib/parseNumber';
import { logAction } from '../lib/auditLog';
import { useConfirm } from '../context/ConfirmContext';
import ImageSearchPicker from '../components/ImageSearchPicker';
import StatusFlagEditor from '../components/StatusFlagEditor';
import { friendlyDbError, saveFailure } from '../lib/friendlyError';
import { missingFields } from '../lib/missingFields';
import { BAD_LINK, webLink } from '../lib/webLink';
import { PLACE_DELETE_NOTE } from '../lib/deleteNotes';
import { answerSuggestion, type SuggestionState } from '../lib/placeSuggestions';
import { useToast } from '../context/ToastContext';

type Destination = { id: string; name: string };

/** What another page fills the form with: Google Places, a traveler's suggestion, or words people searched for. */
type Prefill = Partial<FormState> & { suggestion?: SuggestionState; searchedFor?: string };

type FormState = {
  id: string;
  destination_id: string;
  name: string;
  description: string;
  image_url: string;
  type: 'food' | 'cafe' | 'events' | 'experiences' | 'shopping' | 'nature' | 'landmarks' | 'hotels';
  category: string;
  rating: string;
  price_level: '1' | '2' | '3';
  website: string;
  latitude: string;
  longitude: string;
  /** Null when the database doesn't have the column yet (0090_release_102.sql). */
  visible_to_all: boolean | null;
};

const EMPTY: FormState = {
  id: '',
  destination_id: '',
  name: '',
  description: '',
  image_url: '',
  type: 'experiences',
  category: 'الافتراضي',
  rating: '0',
  price_level: '2',
  website: '',
  latitude: '',
  longitude: '',
  visible_to_all: null,
};

export default function PlaceEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const confirm = useConfirm();
  const location = useLocation();
  const { suggestion, searchedFor, ...prefill } = (isNew ? (location.state as Prefill | null) : null) ?? {};
  const { showToast } = useToast();
  const [form, setForm] = useState<FormState>({ ...EMPTY, ...prefill });
  // The new place was saved but its suggestion wasn't marked, so saving again must not add it twice.
  const [inserted, setInserted] = useState(false);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [imageNote, setImageNote] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('destinations')
      .select('id,name')
      .order('sort_order')
      .then(({ data }) => setDestinations(data ?? []));
  }, []);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const { data } = await supabase
        .from('places')
        .select('*')
        .eq('id', id)
        .single();
      setFailed(!data);
      if (data) {
        setForm({
          id: data.id,
          destination_id: data.destination_id,
          name: data.name,
          description: data.description,
          image_url: data.image_url,
          type: data.type,
          category: data.category,
          rating: String(data.rating),
          price_level: String(data.price_level) as '1' | '2' | '3',
          website: data.website ?? '',
          latitude: String(data.latitude),
          longitude: String(data.longitude),
          visible_to_all: data.visible_to_all ?? null,
        });
      }
      setLoading(false);
    })();
  }, [id, isNew, version]);

  const handleSave = async () => {
    const missing = missingFields({ المعرّف: form.id, الوجهة: form.destination_id, الاسم: form.name });
    if (missing) return setError(missing);
    setError(null);
    const rating = parseNumber(form.rating);
    const latitude = parseNumber(form.latitude);
    const longitude = parseNumber(form.longitude);
    if (rating === null || rating < 0 || rating > 5) return setError('التقييم لازم يكون رقم من 0 إلى 5');
    if (latitude === null || Math.abs(latitude) > 90) return setError('خط العرض غير صحيح. اكتب رقم مثل 24.7136');
    if (longitude === null || Math.abs(longitude) > 180) return setError('خط الطول غير صحيح. اكتب رقم مثل 46.6753');
    const website = webLink(form.website);
    if (website === undefined) return setError(BAD_LINK);
    setSaving(true);
    const payload = {
      destination_id: form.destination_id,
      name: form.name.trim(),
      description: form.description.trim(),
      image_url: form.image_url.trim(),
      type: form.type,
      category: form.category.trim(),
      rating,
      price_level: Number(form.price_level),
      website,
      latitude,
      longitude,
      ...(form.visible_to_all === null ? {} : { visible_to_all: form.visible_to_all }),
      updated_at: new Date().toISOString(),
    };
    const adding = isNew && !inserted;
    const saved = adding
      ? await supabase.from('places').insert({ id: form.id.trim(), ...payload })
      : await supabase.from('places').update(payload).eq('id', isNew ? form.id.trim() : id).select('id');
    const saveError = saveFailure(saved);
    if (saveError) {
      setSaving(false);
      setError(saveError);
      return;
    }
    logAction({ type: 'content', action: adding ? 'إضافة مكان' : 'تحديث مكان', target: payload.name });
    if (!suggestion) {
      setSaving(false);
      navigate(searchedFor ? '/place-suggestions' : '/places');
      return;
    }
    setInserted(true);
    const answered = await answerSuggestion(suggestion.id, 'accepted');
    setSaving(false);
    if (typeof answered === 'object') {
      setError(`انحفظ المكان، لكن الاقتراح باقي ينتظر: ${answered.error} اضغط حفظ مرة ثانية.`);
      return;
    }
    if (answered === 'saved') logAction({ type: 'content', action: 'قبول اقتراح مكان', target: `${suggestion.name} — ${suggestion.city}` });
    showToast('انضاف المكان وانقبل الاقتراح');
    navigate('/place-suggestions');
  };

  const handleDelete = async () => {
    if (!(await confirm({ title: `حذف "${form.name}" نهائيًا؟`, description: PLACE_DELETE_NOTE, confirmLabel: 'حذف', destructive: true }))) return;
    const { error: deleteError } = await supabase.from('places').delete().eq('id', id);
    if (deleteError) {
      setError(friendlyDbError(deleteError));
      return;
    }
    logAction({ type: 'content', action: 'حذف مكان', target: form.name });
    navigate('/places');
  };

  if (loading) return <div className="text-sm text-muted-foreground">جاري التحميل...</div>;
  if (failed) return <EditLoadFailed onRetry={() => setVersion((v) => v + 1)} />;

  return (
    <div className="max-w-xl">
      <h1 className="mb-2 text-xl font-bold text-foreground">{isNew ? 'مكان جديد' : form.name}</h1>
      {suggestion ? (
        <div className="mb-4 rounded-md bg-secondary p-3 text-xs leading-5 text-foreground">
          <strong>اقتراح من التطبيق.</strong> المدينة اللي كتبها: {suggestion.city}.
          {prefill.destination_id ? '' : ' ما لقيناها في الوجهات، فأضفها وجهة أول أو اختر أقرب وحدة.'}
          {suggestion.why ? <span className="block break-words">ليش يستاهل: {suggestion.why}</span> : null}
          <span className="block text-muted-foreground">كمّل الباقي واحفظ. المكان يطلع للناس بعد الحفظ.</span>
        </div>
      ) : searchedFor ? (
        <p className="mb-4 text-xs text-muted-foreground">الاسم مثل ما كتبه الناس في البحث. عدّله وكمّل الباقي.</p>
      ) : prefill.name ? (
        <p className="mb-4 text-xs text-muted-foreground">
          الاسم والموقع والنوع مُعبّاة تلقائيًا من Google Places — راجعها، وأضف الصورة والوصف والسعر يدويًا.
        </p>
      ) : null}
      <div className="surface-card flex flex-col gap-4 p-5">
        {isNew ? (
          <Field label="المعرّف (بالإنجليزي، فريد)">
            <input
              value={form.id}
              disabled={inserted}
              onChange={(e) => setForm({ ...form, id: e.target.value.trim().toLowerCase().replace(/\s+/g, '-') })}
              dir="ltr"
              className="input"
            />
          </Field>
        ) : null}
        <Field label="الوجهة">
          <select value={form.destination_id} onChange={(e) => setForm({ ...form, destination_id: e.target.value })} className="input">
            <option value="">اختر وجهة</option>
            {destinations.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </Field>
        <Field label="الاسم">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} dir="auto" className="input" />
        </Field>
        <Field label="الوصف">
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="input" />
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
            initialQuery={form.name || form.category}
            onClose={() => setPickerOpen(false)}
            onSelect={(url, attribution) => {
              setForm({ ...form, image_url: url });
              setImageNote(`الصورة من ${attribution}، وتنحفظ لما تضغط «حفظ».`);
            }}
          />
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="النوع">
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as FormState['type'] })} className="input">
              <option value="experiences">تجارب</option>
              <option value="events">فعاليات</option>
              <option value="cafe">كافيهات</option>
              <option value="food">مطاعم</option>
              <option value="shopping">تسوّق</option>
              <option value="nature">طبيعة</option>
              <option value="landmarks">معالم</option>
              <option value="hotels">فنادق</option>
            </select>
          </Field>
          <Field label="مستوى السعر (ما يظهر في التطبيق)">
            <select value={form.price_level} onChange={(e) => setForm({ ...form, price_level: e.target.value as FormState['price_level'] })} className="input">
              <option value="1">﷼</option>
              <option value="2">﷼﷼</option>
              <option value="3">﷼﷼﷼</option>
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="التقييم (من 5، و0 يعني بدون تقييم)">
            <input value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} dir="ltr" className="input" />
          </Field>
          <Field label="التصنيف">
            <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input" />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="خط العرض (latitude)">
            <input value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} dir="ltr" className="input" />
          </Field>
          <Field label="خط الطول (longitude)">
            <input value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} dir="ltr" className="input" />
          </Field>
        </div>
        <Field label="الموقع الإلكتروني (اختياري)">
          <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} dir="ltr" className="input" />
        </Field>

        {form.visible_to_all !== null ? (
          <label className="flex items-start gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={form.visible_to_all}
              onChange={(e) => setForm({ ...form, visible_to_all: e.target.checked })}
              className="mt-1 h-4 w-4 accent-primary-ink"
            />
            <span>
              يظهر لكل المستخدمين
              <span className="block text-xs text-muted-foreground">الأماكن اللي فتحها الناس من بحث Google تظهر لهم وحدهم إلى أن تعتمدها هنا.</span>
            </span>
          </label>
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
            <button onClick={handleDelete} className="btn-danger">
              حذف المكان
            </button>
          ) : null}
        </div>
      </div>

      {!isNew ? (
        <div className="mt-4">
          <StatusFlagEditor placeId={id} targetLabel={form.name} />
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
