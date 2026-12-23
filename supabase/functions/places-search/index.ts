// Proxies Google Places API (New) Text Search so the API key stays on the
// server (GOOGLE_PLACES_API_KEY secret) and never ships inside the app bundle.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GOOGLE_API_KEY = Deno.env.get("GOOGLE_PLACES_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type OurCategory = "restaurant" | "cafe" | "hotel" | "shopping" | "attraction" | "other";

const CATEGORY_BY_PRIMARY_TYPE: Record<string, OurCategory> = {
  restaurant: "restaurant",
  meal_takeaway: "restaurant",
  meal_delivery: "restaurant",
  fast_food_restaurant: "restaurant",
  cafe: "cafe",
  coffee_shop: "cafe",
  bakery: "cafe",
  lodging: "hotel",
  hotel: "hotel",
  resort_hotel: "hotel",
  shopping_mall: "shopping",
  store: "shopping",
  clothing_store: "shopping",
  supermarket: "shopping",
  tourist_attraction: "attraction",
  museum: "attraction",
  park: "attraction",
  amusement_park: "attraction",
  historical_landmark: "attraction",
  art_gallery: "attraction",
};

function toOurCategory(primaryType?: string): OurCategory {
  if (!primaryType) return "other";
  return CATEGORY_BY_PRIMARY_TYPE[primaryType] ?? "other";
}

// Records the call, then counts, so a burst of requests sent at the same moment
// can't all pass the check. A refused call is taken back out of the log, or
// retrying while over the limit would keep pushing the reset further away.
async function overDailyLimit(admin: any, profileId: string, endpoint: string, limit: number): Promise<boolean> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: logged, error } = await admin
    .from("api_call_log")
    .insert({ profile_id: profileId, endpoint })
    .select("id")
    .single();
  if (error) console.error(`${endpoint} call log failed:`, error.message);
  let calls = admin
    .from("api_call_log")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profileId)
    .eq("endpoint", endpoint)
    .gte("created_at", since);
  // Up to this call only: ones that arrived after it are judged on their own.
  if (logged) calls = calls.lte("id", logged.id);
  const { count } = await calls;
  if ((count ?? 0) <= limit) return false;
  if (logged) await admin.from("api_call_log").delete().eq("id", logged.id);
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (!GOOGLE_API_KEY) {
    return new Response(JSON.stringify({ error: "places_search_not_configured" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // This proxies a paid Google API key — without this check, anyone who
  // finds the function URL could call it unauthenticated and run up the
  // project's Google Places billing.
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "missing_auth" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData?.user) {
    return new Response(JSON.stringify({ error: "invalid_session" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Guards against a runaway client or compromised account running up the
  // Google Places bill — generous enough for real search usage, checked
  // per rolling 24h window.
  if (await overDailyLimit(admin, userData.user.id, "places-search", 200)) {
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const { query, lat, lng } = await req.json();

    if (typeof query !== "string" || !query.trim()) {
      return new Response(JSON.stringify({ error: "query is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body: Record<string, unknown> = {
      textQuery: query.trim().slice(0, 200),
      languageCode: "ar",
      regionCode: "SA",
    };

    if (typeof lat === "number" && typeof lng === "number") {
      body.locationBias = {
        circle: { center: { latitude: lat, longitude: lng }, radius: 15000 },
      };
    }

    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_API_KEY,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.primaryType,places.location",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      console.error("places-search upstream error:", response.status, await response.text());
      return new Response(JSON.stringify({ error: "places_search_failed" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const places = Array.isArray(data.places) ? data.places : [];

    const results = places
      .filter((p: any) => p?.id && p?.displayName?.text)
      .map((p: any) => ({
        id: p.id as string,
        name: p.displayName.text as string,
        address: (p.formattedAddress as string) ?? "",
        category: toOurCategory(p.primaryType),
        lat: p.location?.latitude ?? null,
        lng: p.location?.longitude ?? null,
      }));

    return new Response(JSON.stringify({ results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("places-search error:", error);
    return new Response(JSON.stringify({ error: "places_search_failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
