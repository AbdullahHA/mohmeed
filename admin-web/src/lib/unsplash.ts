// Thin client for the Unsplash public API (https://unsplash.com/documentation),
// used by the "search a licensed image" panel on destination/place edit pages.
//
// Needs a real Unsplash Access Key — Unsplash's "Source" endpoint (the one that
// used to work keyless) was deprecated in 2022 and no longer reliably returns
// search results, so there is no way to offer real candidate photos without
// registering a free app at https://unsplash.com/oauth/applications and
// putting its Access Key in admin-web/.env as VITE_UNSPLASH_ACCESS_KEY.
// Free tier is capped at 50 requests/hour (demo-level, "Development" tier) —
// fine for occasional admin use, not for bulk/automated imports.
export const UNSPLASH_ACCESS_KEY = import.meta.env.VITE_UNSPLASH_ACCESS_KEY as string | undefined;

export type UnsplashPhoto = {
  id: string;
  thumbUrl: string;
  regularUrl: string;
  description: string | null;
  authorName: string;
  authorProfileUrl: string;
  /** Must be GET-ed (fire and forget) when a photo is actually applied — required by Unsplash API guidelines. */
  downloadLocation: string;
};

export async function searchUnsplashPhotos(query: string): Promise<UnsplashPhoto[]> {
  if (!UNSPLASH_ACCESS_KEY) throw new Error('missing-key');
  const res = await fetch(
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=9&orientation=landscape`,
    { headers: { Authorization: `Client-ID ${UNSPLASH_ACCESS_KEY}`, 'Accept-Version': 'v1' } }
  );
  if (!res.ok) throw new Error(`unsplash-${res.status}`);
  const data = await res.json();
  return (data.results ?? []).map((r: any) => ({
    id: r.id,
    thumbUrl: r.urls?.small,
    regularUrl: r.urls?.regular,
    description: r.alt_description ?? r.description ?? null,
    authorName: r.user?.name ?? 'مجهول',
    authorProfileUrl: r.user?.links?.html ?? 'https://unsplash.com',
    downloadLocation: r.links?.download_location,
  }));
}

// Unsplash requires triggering this when a photo is actually used (not just
// previewed) — it's how photographer usage stats/payouts are counted.
// Fire-and-forget by design, same posture as the mobile app's logEvent.
export function trackUnsplashDownload(downloadLocation: string) {
  if (!UNSPLASH_ACCESS_KEY || !downloadLocation) return;
  fetch(downloadLocation, { headers: { Authorization: `Client-ID ${UNSPLASH_ACCESS_KEY}` } }).catch(() => {});
}
