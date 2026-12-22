// Approves a pending tour-guide application: provisions a real Supabase
// Auth account for the guide (service role — the client can never create
// arbitrary auth users itself) and links it onto their tour_guides row.
//
// This is a privileged, admin-only action — it can create a brand new
// login for an email address of the caller's choosing. Unlike guide-chat/
// places-search (which only need to confirm SOME authenticated caller to
// stop billing abuse), this one has to confirm the caller is specifically
// an admin with the right role, the same pair (owner/mod) migration
// 0074_tour_guides.sql's "admins manage tour guides" RLS policy uses for
// this table — otherwise any signed-in tourist could approve/claim guide
// accounts for themselves.
//
// Request:  POST { guide_id: string (uuid), login_email: string, redirect_to?: string }
//           Authorization: Bearer <admin's own Supabase access token>
// Response: 200 { success: true, auth_user_id: string, login_email: string }
//           4xx/5xx { error: string }  (see the specific codes inline below)
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return json({ error: "missing_auth" }, 401);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  const { data: callerData, error: callerError } = await admin.auth.getUser(jwt);
  if (callerError || !callerData?.user) {
    return json({ error: "invalid_session" }, 401);
  }

  // Service role bypasses RLS, so admin status has to be checked here
  // explicitly — this is not just "any authenticated user" like
  // guide-chat/places-search, it's "an admin with the same owner/mod role
  // this table's own RLS requires" (0074_tour_guides.sql).
  const { data: callerProfile, error: profileError } = await admin
    .from("profiles")
    .select("is_admin, admin_role")
    .eq("id", callerData.user.id)
    .maybeSingle();
  if (profileError || !callerProfile) {
    return json({ error: "forbidden" }, 403);
  }
  const callerRole = callerProfile.admin_role ?? "owner"; // legacy-admin fallback, same as admin_has_role()
  if (!callerProfile.is_admin || !["owner", "mod"].includes(callerRole)) {
    return json({ error: "forbidden" }, 403);
  }

  let body: { guide_id?: unknown; login_email?: unknown; redirect_to?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const guideId = typeof body.guide_id === "string" ? body.guide_id : null;
  const loginEmail = typeof body.login_email === "string" ? body.login_email.trim().toLowerCase() : null;
  const redirectTo = typeof body.redirect_to === "string" ? body.redirect_to : undefined;
  if (!guideId || !loginEmail || !loginEmail.includes("@")) {
    return json({ error: "guide_id_and_login_email_required" }, 400);
  }

  const { data: guide, error: guideError } = await admin
    .from("tour_guides")
    .select("id, status, auth_user_id")
    .eq("id", guideId)
    .maybeSingle();
  if (guideError) {
    return json({ error: guideError.message }, 500);
  }
  if (!guide) {
    return json({ error: "guide_not_found" }, 404);
  }
  if (guide.status !== "pending" || guide.auth_user_id) {
    // Already approved/rejected/suspended, or already has an account —
    // this endpoint only does the one pending -> approved transition that
    // needs to provision a brand new account. Rejecting, suspending, or
    // reinstating a guide who already has an account is a plain status
    // update admin-web can do directly (covered by the "admins manage
    // tour guides" RLS policy), no edge function needed.
    return json({ error: "not_pending" }, 409);
  }

  // inviteUserByEmail both creates the auth user AND sends them a real
  // email (via Supabase's configured mailer) with a link to set their own
  // password — simpler than generating a password ourselves and handing
  // it back, and avoids a second "send the guide their password" step
  // that would have to happen outside this contract anyway.
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(loginEmail, {
    redirectTo,
    data: { tour_guide_id: guideId, role: "tour_guide" },
  });
  if (inviteError || !invited?.user) {
    const message = inviteError?.message ?? "";
    const alreadyRegistered = /already registered|already exists/i.test(message);
    return json(
      { error: alreadyRegistered ? "email_already_registered" : "invite_failed", detail: message },
      alreadyRegistered ? 409 : 502
    );
  }

  const { error: updateError } = await admin
    .from("tour_guides")
    .update({
      auth_user_id: invited.user.id,
      login_email: loginEmail,
      status: "approved",
      reviewed_at: new Date().toISOString(),
      reviewed_by: callerData.user.id,
    })
    .eq("id", guideId);
  if (updateError) {
    // The auth account now exists but isn't linked — admin-web should
    // surface this clearly and allow retrying (safe to retry: the "already
    // has an account" guard above means a second call would 409, so the
    // guide's admin-web record needs a manual auth_user_id backfill via
    // SQL in this specific failure case).
    return json({ error: "guide_update_failed", detail: updateError.message, auth_user_id: invited.user.id }, 500);
  }

  return json({ success: true, auth_user_id: invited.user.id, login_email: loginEmail });
});
