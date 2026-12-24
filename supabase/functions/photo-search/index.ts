// Searches Unsplash for the dashboard's photo picker. It runs here because
// Unsplash requires the access key to stay private, and anything built into
// the dashboard's page is readable by everyone.
//
// Secret: UNSPLASH_ACCESS_KEY (Edge Functions → Secrets).
//
// Request:  POST { query: string }              → 200 { photos: Photo[] }
//           POST { used: string }               → 200 { ok: true }
//             `used` is a photo's downloadLocation. Unsplash asks for this call
//             when a photo is chosen, it's how photographers' stats are counted.
//           Authorization: Bearer <admin's access token>
//           4xx/5xx { error: 'not_configured' | 'rate_limited' | ... }
//
// Deploy with verify_jwt off: the caller is checked below.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const ACCESS_KEY = Deno.env.get("UNSPLASH_ACCESS_KEY")?.trim();

const UNSPLASH_API = "https://api.unsplash.com";
// Unsplash requires these on links back to the photographer and the photo.
const REFERRAL = "utm_source=yalla_nsafer&utm_medium=referral";
// Same roles that can save a photo's credit (0083).
const PHOTO_ROLES = ["owner", "editor", "mod"];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function unsplash(url: string) {
  return fetch(url, {
    headers: { Authorization: `Client-ID ${ACCESS_KEY}`, "Accept-Version": "v1" },
    signal: AbortSignal.timeout(10_000),
  });
}

// deno-lint-ignore no-explicit-any
function toPhoto(r: any) {
  if (!r?.urls?.regular || !r?.links?.html || !r?.links?.download_location) return [];
  return [{
    id: String(r.id),
    title: String(r.description ?? r.alt_description ?? ""),
    author: String(r.user?.name ?? "Unsplash"),
    authorUrl: r.user?.links?.html ? `${r.user.links.html}?${REFERRAL}` : null,
    sourceUrl: `${r.links.html}?${REFERRAL}`,
    thumbUrl: String(r.urls.small ?? r.urls.regular),
    fullUrl: String(r.urls.regular),
    downloadLocation: String(r.links.download_location),
  }];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "missing_auth" }, 401);
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: callerData, error: callerError } = await admin.auth.getUser(jwt);
  if (callerError || !callerData?.user) return json({ error: "invalid_session" }, 401);
  // The database answers with the caller's own session, so staff access means
  // the same here as in every table: the role, and the two-step code when the
  // account has it on.
  const caller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: allowed } = await caller.rpc("admin_has_role", { required_roles: PHOTO_ROLES });
  if (allowed !== true) {
    return json({ error: "forbidden" }, 403);
  }

  if (!ACCESS_KEY) return json({ error: "not_configured" }, 503);

  let body: { query?: unknown; used?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  try {
    if (typeof body.used === "string") {
      // Only Unsplash's own address gets the key.
      const location = URL.canParse(body.used) ? new URL(body.used) : null;
      if (location?.origin !== UNSPLASH_API || !location.pathname.startsWith("/photos/")) {
        return json({ error: "invalid_photo" }, 400);
      }
      const res = await unsplash(location.href);
      return res.ok ? json({ ok: true }) : json({ error: "unsplash_failed" }, 502);
    }

    const query = typeof body.query === "string" ? body.query.trim().slice(0, 100) : "";
    if (!query) return json({ error: "query_required" }, 400);
    const params = new URLSearchParams({ query, per_page: "24", content_filter: "high" });
    const res = await unsplash(`${UNSPLASH_API}/search/photos?${params}`);
    if (res.status === 401) return json({ error: "invalid_key" }, 502);
    // Unsplash answers 403 once the hourly limit is used up.
    if (res.status === 403 || res.status === 429) return json({ error: "rate_limited" }, 429);
    if (!res.ok) return json({ error: "unsplash_failed" }, 502);
    const data = await res.json();
    return json({ photos: (data.results ?? []).flatMap(toPhoto) });
  } catch (error) {
    console.error("photo-search", error instanceof Error ? error.message : "failed");
    return json({ error: "unsplash_failed" }, 502);
  }
});
