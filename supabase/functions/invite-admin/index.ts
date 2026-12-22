// Invites a brand-new staff/admin account by email: provisions a real
// Supabase Auth account (service role — the client can never create
// arbitrary auth users itself, same reasoning as approve-tour-guide) and
// grants it an admin_role immediately, so it shows up in Team.tsx ready to
// use once the invitee sets a password.
//
// Team.tsx used to be deliberately read-only/DB-only ("to prevent privilege
// escalation if an admin account is compromised") — this endpoint is the
// properly-gated replacement for that direct-SQL step: it is owner-only,
// checked server-side (never trust the client), following the exact same
// caller-verification shape as approve-tour-guide's Edge Function.
//
// This only covers a brand-new email address. If the email already belongs
// to a registered user (tourist account or otherwise), this intentionally
// returns email_already_registered rather than silently promoting an
// existing stranger's account to admin — promoting an existing account is
// not something this endpoint does.
//
// Request:  POST { email: string, role: 'owner'|'mod'|'editor'|'analyst'|'support', redirect_to?: string }
//           Authorization: Bearer <owner's own Supabase access token>
// Response: 200 { success: true, auth_user_id: string, email: string, role: string }
//           4xx/5xx { error: string }
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Kept in sync with admin-web's src/lib/roles.ts ALL_ROLES — duplicated
// here deliberately: this function must never trust a role string the
// client sends without validating it itself.
const ALL_ROLES = ["owner", "mod", "editor", "analyst", "support"];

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

  // Service role bypasses RLS, so admin/owner status has to be checked here
  // explicitly. Unlike most of this codebase's admin-gated functions (which
  // accept owner OR mod), granting admin access is owner-only — the same
  // boundary Team.tsx's original comment described.
  const { data: callerProfile, error: profileError } = await admin
    .from("profiles")
    .select("is_admin, admin_role")
    .eq("id", callerData.user.id)
    .maybeSingle();
  if (profileError || !callerProfile) {
    return json({ error: "forbidden" }, 403);
  }
  const callerRole = callerProfile.admin_role ?? "owner"; // legacy-admin fallback, same as admin_has_role()
  if (!callerProfile.is_admin || callerRole !== "owner") {
    return json({ error: "forbidden" }, 403);
  }

  let body: { email?: unknown; role?: unknown; redirect_to?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : null;
  const role = typeof body.role === "string" ? body.role : null;
  const redirectTo = typeof body.redirect_to === "string" ? body.redirect_to : undefined;
  if (!email || !email.includes("@") || !role) {
    return json({ error: "email_and_role_required" }, 400);
  }
  if (!ALL_ROLES.includes(role)) {
    return json({ error: "invalid_role" }, 400);
  }

  // inviteUserByEmail both creates the auth user AND sends them a real
  // email (via Supabase's configured mailer) with a link to set their own
  // password — same approach approve-tour-guide uses for guide accounts.
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { role: "admin_invite" },
  });
  if (inviteError || !invited?.user) {
    const message = inviteError?.message ?? "";
    const alreadyRegistered = /already registered|already exists/i.test(message);
    return json(
      { error: alreadyRegistered ? "email_already_registered" : "invite_failed", detail: message },
      alreadyRegistered ? 409 : 502
    );
  }

  // on_auth_user_created (0001_init.sql) already inserted a bare profile
  // row (is_admin=false, admin_role=null) for the new auth user — grant it
  // admin + the chosen role now. This update runs with the service-role
  // key (no caller JWT in this context), so protect_is_admin()'s trigger
  // guard — which only reverts changes made with an authenticated caller
  // JWT present — does not apply here, same as approve-tour-guide's status
  // update on tour_guides.
  const { data: updated, error: updateError } = await admin
    .from("profiles")
    .update({ is_admin: true, admin_role: role })
    .eq("id", invited.user.id)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    // The auth account now exists but isn't granted admin yet — surface
    // this clearly; safe to retry by re-running this same update directly,
    // the auth account itself won't be recreated.
    return json(
      { error: "profile_update_failed", detail: updateError?.message, auth_user_id: invited.user.id },
      500
    );
  }

  return json({ success: true, auth_user_id: invited.user.id, email, role });
});
