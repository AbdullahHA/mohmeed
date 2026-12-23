import { supabase } from './supabase';

// Photo libraries with licences that allow use in a commercial app and cropping,
// so nothing non-commercial (NC) or no-derivatives (ND). Wikimedia and Openverse
// answer the browser without a key. Unsplash needs one, so it goes through our
// photo-search function.
export type LicensedPhoto = {
  id: string;
  title: string;
  author: string;
  authorUrl: string | null;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string;
  thumbUrl: string;
  fullUrl: string;
  /** Unsplash only: must be shown from their address, and reported when chosen. */
  downloadLocation?: string;
};

export type PhotoLibrary = 'wikimedia' | 'openverse' | 'unsplash';

export const PHOTO_LIBRARIES: { id: PhotoLibrary; label: string }[] = [
  { id: 'wikimedia', label: 'ويكيميديا' },
  { id: 'openverse', label: 'Openverse' },
  { id: 'unsplash', label: 'Unsplash' },
];

const ALLOWED_LICENSE = /^(cc0|public domain|pdm|no restrictions|cc by(-sa)?( |$))/i;

function plainText(html: string | undefined): string {
  return (new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function httpUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const full = url.startsWith('//') ? `https:${url}` : url;
  return /^https?:\/\//.test(full) ? full : null;
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`photos-${res.status}`);
  return res.json();
}

async function searchWikimedia(query: string): Promise<LicensedPhoto[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6',
    gsrlimit: '40',
    prop: 'imageinfo',
    iiprop: 'url|mime|extmetadata',
    iiurlwidth: '1280',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|Restrictions',
  });
  const data = await getJson(`https://commons.wikimedia.org/w/api.php?${params}`);
  const pages: any[] = data.query?.pages ?? [];
  return pages
    .sort((a, b) => a.index - b.index)
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata ?? {};
      const license = plainText(meta.LicenseShortName?.value);
      const sourceUrl = httpUrl(info?.descriptionurl);
      const fullUrl = httpUrl(info?.thumburl ?? info?.url);
      if (!sourceUrl || !fullUrl || !/jpeg|png|webp/.test(info.mime ?? '')) return [];
      // "Restrictions" marks recognizable people and trademarks.
      if (!ALLOWED_LICENSE.test(license) || meta.Restrictions?.value) return [];
      return [
        {
          id: `w${page.pageid}`,
          title: String(page.title).replace(/^File:/, '').replace(/\.\w+$/, ''),
          author: plainText(meta.Artist?.value) || 'Wikimedia Commons',
          authorUrl: null,
          license,
          licenseUrl: httpUrl(meta.LicenseUrl?.value),
          sourceUrl,
          thumbUrl: fullUrl,
          fullUrl,
        },
      ];
    });
}

async function searchOpenverse(query: string): Promise<LicensedPhoto[]> {
  const params = new URLSearchParams({ q: query, license_type: 'commercial,modification', category: 'photograph', page_size: '20' });
  const data = await getJson(`https://api.openverse.org/v1/images/?${params}`);
  return (data.results ?? []).flatMap((r: any) => {
    const sourceUrl = httpUrl(r.foreign_landing_url);
    const fullUrl = httpUrl(r.url);
    const thumbUrl = httpUrl(r.thumbnail) ?? fullUrl;
    const code = String(r.license ?? '');
    const license = code === 'cc0' ? 'CC0' : code === 'pdm' ? 'Public domain' : `CC ${code.toUpperCase()} ${r.license_version ?? ''}`.trim();
    if (!sourceUrl || !fullUrl || !thumbUrl || !ALLOWED_LICENSE.test(license)) return [];
    return [
      {
        id: `o${r.id}`,
        title: String(r.title ?? ''),
        author: String(r.creator || r.source || 'Openverse'),
        authorUrl: httpUrl(r.creator_url),
        license,
        licenseUrl: httpUrl(r.license_url),
        sourceUrl,
        thumbUrl,
        fullUrl,
      },
    ];
  });
}

const UNSPLASH_ERRORS: Record<string, string> = {
  not_configured: 'بحث Unsplash يحتاج مفتاحه. احفظه في Supabase، صفحة Edge Functions ثم Secrets، باسم UNSPLASH_ACCESS_KEY.',
  invalid_key: 'مفتاح Unsplash المحفوظ في Supabase غير صحيح. انسخ الـ Access Key من جديد.',
  rate_limited: 'خلص حد البحث في Unsplash لهذي الساعة. جرّب موقع ثاني أو ارجع بعد شوي.',
  forbidden: 'ما عندك صلاحية البحث عن الصور.',
};

async function searchUnsplash(query: string): Promise<LicensedPhoto[]> {
  const { data, error } = await supabase.functions.invoke('photo-search', { body: { query } });
  if (error) {
    const response = (error as { context?: unknown }).context;
    const reply = response instanceof Response ? await response.json().catch(() => null) : null;
    throw new PhotoSearchError(
      UNSPLASH_ERRORS[reply?.error] ??
        (response instanceof Response && response.status === 404
          ? 'بحث Unsplash ما تفعّل على السيرفر بعد.'
          : 'ما قدرنا نبحث في Unsplash الحين. جرّب موقع ثاني أو حاول بعد شوي.')
    );
  }
  return (data.photos ?? []).map((p: LicensedPhoto) => ({
    ...p,
    id: `u${p.id}`,
    license: 'Unsplash License',
    licenseUrl: 'https://unsplash.com/license',
  }));
}

/** Its message is written for the person searching. */
export class PhotoSearchError extends Error {}

const SEARCHES: Record<PhotoLibrary, (query: string) => Promise<LicensedPhoto[]>> = {
  wikimedia: searchWikimedia,
  openverse: searchOpenverse,
  unsplash: searchUnsplash,
};

export function searchLicensedPhotos(library: PhotoLibrary, query: string): Promise<LicensedPhoto[]> {
  return SEARCHES[library](query);
}

/** Tells Unsplash a photo was chosen. Doesn't hold up the person choosing. */
export function reportPhotoUsed(photo: LicensedPhoto) {
  if (photo.downloadLocation) {
    supabase.functions.invoke('photo-search', { body: { used: photo.downloadLocation } }).catch(() => {});
  }
}

/** The photo itself. Some sites only let a page read their smaller copy. */
export async function downloadPhoto(photo: LicensedPhoto): Promise<Blob> {
  for (const url of new Set([photo.fullUrl, photo.thumbUrl])) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.blob();
    } catch {
      // Try the next copy.
    }
  }
  throw new Error('ما قدرنا ننزّل هذي الصورة من موقعها. اختر صورة ثانية.');
}
