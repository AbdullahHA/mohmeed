import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { friendlyDbError } from '../lib/friendlyError';
import { storePhoto } from '../lib/dashboardPhotos';
import { downloadPhoto, PHOTO_LIBRARIES, PhotoSearchError, reportPhotoUsed, searchLicensedPhotos, type LicensedPhoto, type PhotoLibrary } from '../lib/licensedPhotos';

const SUGGESTIONS = ['Jeddah fountain', 'Boulevard Riyadh', 'AlUla Elephant Rock', 'Red Sea coral reef', 'Abha mountains', 'Diriyah'];

export default function ImageSearchPicker({
  initialQuery,
  maxSize = 1280,
  onSelect,
  onClose,
}: {
  initialQuery: string;
  /** Longest side the photo is stored at, in pixels. */
  maxSize?: number;
  onSelect: (url: string, attribution: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [library, setLibrary] = useState<PhotoLibrary>('wikimedia');
  const [results, setResults] = useState<LicensedPhoto[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      requestRef.current++;
    };
  }, [onClose]);

  const search = async (text = query, from = library) => {
    if (!text.trim()) return;
    const request = ++requestRef.current;
    setSearching(true);
    setError(null);
    try {
      const photos = await searchLicensedPhotos(from, text.trim());
      if (request === requestRef.current) setResults(photos);
    } catch (e) {
      if (request !== requestRef.current) return;
      setResults(null);
      setError(e instanceof PhotoSearchError ? e.message : 'ما قدرنا نبحث في هذا الموقع الحين. جرّب موقع ثاني أو حاول بعد شوي.');
    }
    if (request === requestRef.current) setSearching(false);
  };

  const pick = async (photo: LicensedPhoto) => {
    const request = ++requestRef.current;
    setPickingId(photo.id);
    setError(null);
    try {
      // Unsplash's rules require its own address, the others are copied to us.
      const url = photo.downloadLocation ? photo.fullUrl : await storePhoto(await downloadPhoto(photo), maxSize);
      // Without the credit the photo can't be used, so a failure here stops it.
      const { error: creditError } = await supabase.from('image_credits').upsert({
        image_url: url,
        title: photo.title.slice(0, 300),
        author: photo.author.slice(0, 200),
        author_url: photo.authorUrl,
        license: photo.license.slice(0, 60),
        license_url: photo.licenseUrl,
        source_url: photo.sourceUrl,
      }, { onConflict: 'image_url', ignoreDuplicates: true });
      if (creditError) throw new Error(friendlyDbError(creditError));
      reportPhotoUsed(photo);
      if (request !== requestRef.current) return;
      onSelect(url, `${photo.author} (${photo.license})`);
      onClose();
    } catch (e) {
      if (request !== requestRef.current) return;
      setError(e instanceof Error ? e.message : 'تعذّر حفظ الصورة.');
      setPickingId(null);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 px-4 pt-6 sm:pt-16" onClick={onClose}>
      <div
        className="surface-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="بحث عن صورة مرخّصة"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-3 border-b border-border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">بحث عن صورة مرخّصة</h2>
            <button onClick={onClose} className="tap text-sm font-semibold text-muted-foreground">إغلاق</button>
          </div>
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && search()}
              placeholder="Jeddah fountain"
              aria-label="كلمة البحث"
              dir="auto"
              className="input flex-1"
            />
            <button
              onClick={() => search()}
              disabled={searching || !query.trim()}
              className="shrink-0 rounded-full whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {searching ? 'جاري البحث...' : 'بحث'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {PHOTO_LIBRARIES.map((l) => (
              <button
                key={l.id}
                aria-pressed={library === l.id}
                onClick={() => {
                  setLibrary(l.id);
                  setResults(null);
                  search(query, l.id);
                }}
                className={`rounded-full border px-3 py-2 text-xs font-semibold ${
                  library === l.id ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {error ? <p role="alert" className="mb-3 text-sm text-destructive">{error}</p> : null}
          {results === null ? (
            error || searching ? null : (
              <div>
                <p className="mb-3 text-sm text-muted-foreground">اكتب اسم المكان بالإنجليزي، نتائجه أكثر. أو جرّب:</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      dir="ltr"
                      onClick={() => {
                        setQuery(s);
                        search(s);
                      }}
                      className="rounded-full border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : results.length === 0 ? (
            <p className="text-sm text-muted-foreground">ما فيه صور مرخّصة بهذي الكلمة. جرّب اسم ثاني بالإنجليزي أو موقع ثاني.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {results.map((p) => (
                <button
                  key={p.id}
                  onClick={() => pick(p)}
                  disabled={pickingId !== null}
                  className="flex flex-col overflow-hidden rounded-md border border-border text-right transition-colors hover:border-primary disabled:opacity-50"
                >
                  <img src={p.thumbUrl} alt={p.title} className="h-28 w-full bg-muted object-cover" loading="lazy" />
                  <span className="w-full truncate px-2 pt-1.5 text-xs font-semibold text-foreground" dir="auto">
                    {pickingId === p.id ? 'جاري الحفظ...' : p.title || 'بدون عنوان'}
                  </span>
                  <span className="w-full truncate px-2 pb-1.5 text-xs text-muted-foreground" dir="auto">{p.author} · {p.license}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="border-t border-border p-3 text-xs text-muted-foreground">
          كل النتائج رخصتها تسمح بالاستخدام التجاري. ونعرض اسم المصوّر في «من نحن» بالتطبيق. تجنّب صورة فيها وجه واضح أو
          شعار أو مجسّم فني، لأن رخصة المصوّر ما تغطيها.
        </p>
      </div>
    </div>,
    document.body
  );
}
