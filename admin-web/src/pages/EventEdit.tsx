import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EditLoadFailed } from '../components/LoadFailed';
import { supabase } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';
import ImageSearchPicker from '../components/ImageSearchPicker';
import { missingFields } from '../lib/missingFields';
import { BAD_LINK, webLink } from '../lib/webLink';
import { fetchCities, findCity, type City } from '../lib/cities';
import { DEFAULT_ZONE, momentOf, wallTime } from '../lib/timeZones';

type Place = { id: string; name: string };

type FormState = {
  name: string;
  /** The destination's name when it is one of ours. */
  city: string;
  category: string;
  /** What the clock in the event's city shows, as is the end. */
  starts_at: string;
  ends_at: string;
  place_id: string;
  official_url: string;
  audience: 'public' | 'internal' | 'kids' | 'women_only';
  is_draft: boolean;
  image_url: string;
  price_from: string;
};

const EMPTY: FormState = {
  name: '',
  city: '',
  category: '',
  starts_at: '',
  ends_at: '',
  place_id: '',
  official_url: '',
  audience: 'public',
  is_draft: true,
  image_url: '',
  price_from: '',
};

const zoneOf = (city: City | undefined) => city?.time_zone ?? DEFAULT_ZONE;

export default function EventEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [places, setPlaces] = useState<Place[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  /** The times as they are in the database. */
  const [saved, setSaved] = useState<{ starts_at: string; ends_at: string } | null>(null);
  /** The event's city when it isn't one of our destinations. It stays in the list. */
  const [otherCity, setOtherCity] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [imageNote, setImageNote] = useState<string | null>(null);

  useEffect(() => {
    fetchAll<Place>((from, to) => supabase.from('places').select('id,name').order('name').order('id').range(from, to)).then(
      setPlaces,
      () => {}
    );
  }, []);

  useEffect(() => {
    const readCities = fetchCities();
    readCities.then(setCities);
    if (isNew) return;
    (async () => {
      // The times can't be shown before the city's time zone is known.
      const [{ data }, allCities] = await Promise.all([supabase.from('events').select('*').eq('id', id).single(), readCities]);
      setFailed(!data);
      if (data) {
        const eventCity = findCity(allCities, data.city);
        const zone = zoneOf(eventCity);
        if (!eventCity) setOtherCity(data.city);
        setSaved({ starts_at: data.starts_at, ends_at: data.ends_at });
        setForm({
          name: data.name,
          city: eventCity?.name ?? data.city,
          category: data.category,
          starts_at: wallTime(data.starts_at, zone),
          ends_at: wallTime(data.ends_at, zone),
          place_id: data.place_id ?? '',
          official_url: data.official_url ?? '',
          audience: data.audience,
          is_draft: data.is_draft,
          image_url: data.image_url ?? '',
          price_from: data.price_from == null ? '' : String(data.price_from),
        });
      }
      setLoading(false);
    })();
  }, [id, isNew, version]);

  const city = findCity(cities, form.city);
  const zone = zoneOf(city);
  const clockName = city?.time_zone ? `بتوقيت ${city.name}` : 'بتوقيت السعودية';

  const handleSave = async () => {
    const missing = missingFields({
      'اسم الفعالية': form.name,
      المدينة: form.city,
      التصنيف: form.category,
      من: form.starts_at,
      إلى: form.ends_at,
    });
    if (missing) return setError(missing);
    // A time nobody touched is sent back exactly as it was.
    const toSave = (key: 'starts_at' | 'ends_at') =>
      saved && wallTime(saved[key], zone) === form[key] ? saved[key] : momentOf(form[key], zone);
    const starts_at = toSave('starts_at');
    const ends_at = toSave('ends_at');
    if (new Date(ends_at) < new Date(starts_at)) {
      setError('تاريخ الانتهاء لازم يكون بعد تاريخ البداية');
      return;
    }
    const price = form.price_from.trim() === '' ? null : Number(form.price_from);
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      setError('السعر لازم يكون رقم، أو اتركه فاضي');
      return;
    }
    const official_url = webLink(form.official_url);
    if (official_url === undefined) return setError(BAD_LINK);
    setSaving(true);
    setError(null);
    const payload = {
      name: form.name.trim(),
      city: form.city.trim(),
      category: form.category.trim(),
      starts_at,
      ends_at,
      place_id: form.place_id || null,
      official_url,
      audience: form.audience,
      is_draft: form.is_draft,
      image_url: form.image_url.trim() || null,
      price_from: price,
    };
    if (isNew) {
      const { data: auth } = await supabase.auth.getUser();
      const { error: saveError } = await supabase.from('events').insert({ ...payload, created_by: auth.user?.id ?? null });
      setSaving(false);
      if (saveError) {
        setError(friendlyDbError(saveError));
        return;
      }
      logAction({ type: 'content', action: 'إضافة فعالية', target: payload.name });
    } else {
      const { error: saveError } = await supabase.from('events').update(payload).eq('id', id);
      setSaving(false);
      if (saveError) {
        setError(friendlyDbError(saveError));
        return;
      }
      logAction({ type: 'content', action: 'تعديل فعالية', target: payload.name });
    }
    navigate('/events');
  };

  if (loading) return <div className="text-sm text-muted-foreground">جاري التحميل...</div>;
  if (failed) return <EditLoadFailed onRetry={() => setVersion((v) => v + 1)} />;

  return (
    <div className="max-w-xl">
      <h1 className="mb-6 text-xl font-bold text-foreground">{isNew ? 'فعالية جديدة' : form.name}</h1>
      <div className="surface-card flex flex-col gap-4 p-5">
        <Field label="اسم الفعالية">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input" />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="المدينة">
            <select aria-label="المدينة" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="input">
              <option value="">اختر المدينة</option>
              {otherCity ? <option value={otherCity}>{otherCity}</option> : null}
              {cities.map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              ما لقيت المدينة؟ أضفها من{' '}
              <Link to="/destinations" className="font-bold text-primary-ink underline underline-offset-2">
                الوجهات
              </Link>
              .
            </p>
          </Field>
          <Field label="التصنيف">
            <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input" />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="من" note={clockName}>
            <input
              type="datetime-local"
              value={form.starts_at}
              onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
              dir="ltr"
              className="input"
            />
          </Field>
          <Field label="إلى" note={clockName}>
            <input
              type="datetime-local"
              value={form.ends_at}
              onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
              dir="ltr"
              className="input"
            />
          </Field>
        </div>
        {city && !city.time_zone ? (
          <p className="-mt-2 text-xs text-muted-foreground">
            ما تحددت المنطقة الزمنية لهذي المدينة.{' '}
            <Link to={`/destinations/${city.id}`} className="font-bold text-primary-ink underline underline-offset-2">
              حددها من صفحتها
            </Link>
          </p>
        ) : null}
        <Field label="صورة الفعالية (اختياري)">
          <div className="flex items-center gap-2">
            <input
              value={form.image_url}
              onChange={(e) => {
                setForm({ ...form, image_url: e.target.value });
                setImageNote(null);
              }}
              dir="ltr"
              placeholder="https://..."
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
          {form.image_url ? <img src={form.image_url} alt="" className="mt-2 h-28 w-full rounded-md object-cover" /> : null}
          {imageNote ? <p className="mt-1 text-xs text-muted-foreground">{imageNote}</p> : null}
        </Field>
        {pickerOpen ? (
          <ImageSearchPicker
            initialQuery={form.name || form.city}
            onClose={() => setPickerOpen(false)}
            onSelect={(url, attribution) => {
              setForm({ ...form, image_url: url });
              setImageNote(`الصورة من ${attribution}، وتنحفظ لما تضغط «حفظ».`);
            }}
          />
        ) : null}
        <Field label="السعر يبدأ من (ريال)">
          <input
            type="number"
            min="0"
            step="any"
            value={form.price_from}
            onChange={(e) => setForm({ ...form, price_from: e.target.value })}
            dir="ltr"
            className="input"
          />
          <p className="mt-1 text-xs text-muted-foreground">اكتب 0 إذا مجانية. اتركه فاضي إذا ما تعرف السعر، وما يظهر شي في التطبيق.</p>
        </Field>
        <Field label="ربط بمكان (اختياري)">
          <select value={form.place_id} onChange={(e) => setForm({ ...form, place_id: e.target.value })} className="input">
            <option value="">بدون ربط</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </Field>
        <Field label="الرابط الرسمي">
          <input
            value={form.official_url}
            onChange={(e) => setForm({ ...form, official_url: e.target.value })}
            dir="ltr"
            placeholder="https://..."
            className="input"
          />
        </Field>
        <Field label="منسّبة لـ">
          <select
            value={form.audience}
            onChange={(e) => setForm({ ...form, audience: e.target.value as FormState['audience'] })}
            className="input"
          >
            <option value="public">عام</option>
            <option value="internal">داخلي (لا تظهر في التطبيق)</option>
            <option value="kids">للأطفال</option>
            <option value="women_only">نساء فقط</option>
          </select>
          {form.audience === 'kids' || form.audience === 'women_only' ? (
            <p className="mt-1 text-xs text-muted-foreground">
              شارة توضيحية فقط — ما عندنا بيانات عمر أو جنس للمستخدمين، فما فيه تصفية فعلية حسبها.
            </p>
          ) : null}
        </Field>
        <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <input type="checkbox" checked={form.is_draft} onChange={(e) => setForm({ ...form, is_draft: e.target.checked })} />
          مسودة (ما تظهر في التطبيق لين تُنشر)
        </label>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <div className="flex items-center justify-between pt-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted-foreground">
        {label}
        {note ? <span className="font-normal"> {note}</span> : null}
      </label>
      {children}
    </div>
  );
}
