import { useState } from 'react';
import { createPortal } from 'react-dom';
import { searchUnsplashPhotos, trackUnsplashDownload, UNSPLASH_ACCESS_KEY, type UnsplashPhoto } from '../lib/unsplash';

export default function ImageSearchPicker({
  initialQuery,
  onSelect,
  onClose,
}: {
  initialQuery: string;
  onSelect: (url: string, attribution: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<UnsplashPhoto[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    if (!query.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const photos = await searchUnsplashPhotos(query.trim());
      setResults(photos);
    } catch (e: any) {
      setResults(null);
      setError(e?.message === 'missing-key' ? 'missing-key' : 'search-failed');
    } finally {
      setSearching(false);
    }
  };

  const pick = (photo: UnsplashPhoto) => {
    trackUnsplashDownload(photo.downloadLocation);
    onSelect(photo.regularUrl, `${photo.authorName} — Unsplash`);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 px-4 pt-20" onClick={onClose}>
      <div className="surface-card w-full max-w-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border p-4">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && search()}
            placeholder="مثال: AlUla desert, Riyadh skyline"
            dir="ltr"
            className="input flex-1"
          />
          <button
            onClick={search}
            disabled={searching || !query.trim() || !UNSPLASH_ACCESS_KEY}
            className="shrink-0 rounded-full whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {searching ? 'جاري البحث...' : 'بحث'}
          </button>
        </div>

        <div className="max-h-[28rem] overflow-y-auto p-4">
          {!UNSPLASH_ACCESS_KEY ? (
            <div className="rounded-md bg-muted p-4 text-sm text-muted-foreground">
              البحث غير مفعّل — يحتاج مفتاح Unsplash API مجاني. سجّل تطبيق على{' '}
              <span dir="ltr" className="font-semibold text-foreground">
                unsplash.com/oauth/applications
              </span>{' '}
              وضع الـ Access Key في <code dir="ltr">admin-web/.env</code> باسم{' '}
              <code dir="ltr">VITE_UNSPLASH_ACCESS_KEY</code>، ثم أعد تشغيل التطبيق.
            </div>
          ) : error === 'search-failed' ? (
            <div className="text-sm text-destructive">تعذّر البحث — تأكد من صلاحية المفتاح أو حاول لاحقًا.</div>
          ) : results === null ? (
            <div className="text-sm text-muted-foreground">ابحث باسم المكان أو الوجهة بالإنجليزي للحصول على أفضل نتائج.</div>
          ) : results.length === 0 ? (
            <div className="text-sm text-muted-foreground">ما فيه نتائج.</div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              {results.map((p) => (
                <button
                  key={p.id}
                  onClick={() => pick(p)}
                  className="group flex flex-col overflow-hidden rounded-md border border-border text-right transition-colors hover:border-primary"
                >
                  <img src={p.thumbUrl} alt={p.description ?? ''} className="h-24 w-full object-cover" loading="lazy" />
                  <span className="truncate px-2 py-1.5 text-[11px] text-muted-foreground">تصوير {p.authorName}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-border p-3 text-[11px] text-muted-foreground">
          الصور من Unsplash (ترخيص مجاني للاستخدام) — يُعرض اسم المصوّر مع كل صورة كاعتمادية.
        </div>
      </div>
    </div>,
    document.body
  );
}
