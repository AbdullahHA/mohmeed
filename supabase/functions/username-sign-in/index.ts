import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const ENDPOINT = "username-sign-in";
const WINDOW_MINUTES = 15;
const MAX_ATTEMPTS = 10;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Signs in with a username and password. The username is matched to its email
// here rather than in the app, so nobody can look up a person's email from
// their public username. Called before sign-in, so it runs without a user JWT.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => null);
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!username || username.length > 60 || !password || password.length > 200) {
      return json({ error: "invalid_credentials" }, 400);
    }

    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, options);

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id")
      .eq("username", username.toLowerCase())
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return json({ error: "invalid_credentials" }, 400);

    // Supabase's own per-IP limit sees only this function's address, so
    // attempts are capped per account here. Logged before counting, so
    // parallel requests can't slip past the cap.
    const { error: logError } = await admin
      .from("api_call_log")
      .insert({ profile_id: profile.id, endpoint: ENDPOINT });
    if (logError) throw logError;
    const since = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
    const { count, error: countError } = await admin
      .from("api_call_log")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", profile.id)
      .eq("endpoint", ENDPOINT)
      .gte("created_at", since);
    if (countError) throw countError;
    if ((count ?? 0) > MAX_ATTEMPTS) return json({ error: "rate_limited" }, 429);

    const { data: account, error: accountError } = await admin.auth.admin.getUserById(profile.id);
    if (accountError) throw accountError;
    const email = account.user?.email;
    if (!email) return json({ error: "invalid_credentials" }, 400);

    const { data, error } = await createClient(SUPABASE_URL, ANON_KEY, options).auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.session) {
      if (error && error.status === 429) return json({ error: "rate_limited" }, 429);
      return json({ error: "invalid_credentials" }, 400);
    }
    return json({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
  } catch (error) {
    console.error("username-sign-in error:", error);
    return json({ error: "sign_in_failed" }, 500);
  }
});
