import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { friendlyDbError } from '../lib/friendlyError';

// Public, unauthenticated "تجربة المرشدين السياحيين" application form.
// No AuthProvider/Gate wraps this route (see App.tsx) — a prospective guide
// has no account at all yet. The insert always lands as status='pending'
// regardless of what this form sends (guard_tour_guide_write trigger,
// 0074_tour_guides.sql) — the payload below deliberately never mentions
// status/auth_user_id/etc. so there's nothing misleading to "disable".

type Destination = { id: string; name: string };

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export default function GuideRegister() {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [languages, setLanguages] = useState('');
  const [specialties, setSpecialties] = useState('');
  const [priceLabel, setPriceLabel] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    // "destinations are public" (0001_init.sql) — readable with no auth,
    // same ids the rest of admin-web's destination pickers use.
    supabase
      .from('destinations')
      .select('id,name')
      .order('sort_order')
      .then(({ data }) => setDestinations(data ?? []));
  }, []);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError('الملف المختار ليس صورة');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('حجم الصورة أكبر من 10 ميجابايت');
      return;
    }
    setPhotoUploading(true);
    const ext = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
    // No tour_guides.id exists yet at registration time, so this upload
    // can't follow the guide-portal's own `<tour_guide_id>/<filename>`
    // convention — anon insert into this bucket is allowed for any path.
    const path = `registrations/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('tour-guide-photos')
      .upload(path, file, { contentType: file.type });
    setPhotoUploading(false);
    if (uploadError) {
      setPhotoError(`تعذّر رفع الصورة: ${uploadError.message}`);
      return;
    }
    const { data } = supabase.storage.from('tour-guide-photos').getPublicUrl(path);
    setPhotoUrl(data.publicUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !destinationId) {
      setError('عبّي الاسم والوجهة قبل الإرسال');
      return;
    }
    setSubmitting(true);
    setError(null);
    const { error: insertError } = await supabase.from('tour_guides').insert({
      full_name: fullName.trim(),
      bio: bio.trim(),
      destination_id: destinationId,
      languages: splitList(languages),
      specialties: splitList(specialties),
      price_label: priceLabel.trim(),
      photo_url: photoUrl || null,
    });
    setSubmitting(false);
    if (insertError) {
      setError(friendlyDbError(insertError));
      return;
    }
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="surface-card w-full max-w-md p-6 text-center">
          <h1 className="mb-2 text-xl font-bold text-foreground">تم إرسال طلبك، بانتظار المراجعة</h1>
          <p className="text-sm text-muted-foreground">
            فريقنا بيراجع طلبك قريبًا. إذا تمت الموافقة، بيوصلك بريد إلكتروني لتفعيل حسابك في بوابة المرشدين.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <form onSubmit={handleSubmit} className="surface-card w-full max-w-lg p-6">
        <h1 className="mb-1 text-xl font-bold text-foreground">انضم كمرشد سياحي</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          عبّي بياناتك وفريقنا بيراجع طلبك. بعد الموافقة بيوصلك بريد إلكتروني لتفعيل حسابك.
        </p>

        <div className="flex flex-col gap-4">
          <Field label="الاسم الكامل">
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="input" required />
          </Field>

          <Field label="الوجهة">
            <select value={destinationId} onChange={(e) => setDestinationId(e.target.value)} className="input" required>
              <option value="">اختر وجهة</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="نبذة عنك">
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={4} className="input" placeholder="خبرتك، كيف تتواصل، وأي معلومة تساعد السائح يعرفك أكثر" />
          </Field>

          <Field label="اللغات (افصل بفاصلة)">
            <input value={languages} onChange={(e) => setLanguages(e.target.value)} className="input" placeholder="العربية، الإنجليزية" />
          </Field>

          <Field label="التخصصات (افصل بفاصلة)">
            <input value={specialties} onChange={(e) => setSpecialties(e.target.value)} className="input" placeholder="جولات تاريخية، مغامرات برية" />
          </Field>

          <Field label="السعر (نص حر يظهر في ملفك)">
            <input value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} className="input" placeholder="مثال: ٣٠٠ ريال لليوم" />
          </Field>

          <Field label="صورتك الشخصية">
            <input type="file" accept="image/*" onChange={handlePhotoChange} className="block w-full text-xs text-muted-foreground" />
            {photoUploading ? <p className="mt-1 text-[11px] text-muted-foreground">جاري رفع الصورة...</p> : null}
            {photoError ? <p className="mt-1 text-[11px] text-destructive">{photoError}</p> : null}
            {photoUrl ? <img src={photoUrl} alt="" className="mt-2 h-28 w-28 rounded-full object-cover" /> : null}
          </Field>

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <button
            type="submit"
            disabled={submitting || photoUploading}
            className="rounded-md bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {submitting ? 'جاري الإرسال...' : 'إرسال الطلب'}
          </button>
        </div>
      </form>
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
