// Changes an existing admin's admin_role — the properly-gated replacement
// for the "owner has to run SQL by hand" step Team.tsx's original comment
// described. Owner-only, checked server-side (never trust the client),
// same caller-verification shape as approve-tour-guide/invite-admin.
//
// Why this has to be an Edge Function and not a direct table update or even
// a SECURITY DEFINER RPC called by the owner's own session:
// protect_is_admin() (0002_storage_and_admin_guard.sql, extended by 0050)
// reverts any change to is_admin/admin_role whenever auth.uid() is not
// null for the session doing the write — and auth.uid() reflects the
// calling session's JWT regardless of a function's own SECURITY DEFINER
// context, so even an owner's own authenticated RPC call would get
// silently reverted. Only a service-role call (no caller JWT in this
// context at all) bypasses that guard — exactly like invite-admin's and
// approve-tour-guide's writes.
//
// Request:  POST { profile_id: string (uuid), role: 'owner'|'mod'|'editor'|'analyst'|'support' }
//           Authorization: Bearer <owner's own Supabase access token>
// Response: 200 { success: true, profile_id: string, role: string }
//           4xx/5xx { error: string }
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

// Kept in sync with admin-web's src/lib/roles.ts ALL_ROLES.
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

  // The database answers with the caller's own session, so staff access means
  // the same here as in every table: the role, and the two-step code when the
  // account has it on.
  const caller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: allowed } = await caller.rpc("admin_has_role", { required_roles: ["owner"] });
  if (allowed !== true) {
    return json({ error: "forbidden" }, 403);
  }

  let body: { profile_id?: unknown; role?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const profileId = typeof body.profile_id === "string" ? body.profile_id : null;
  const role = typeof body.role === "string" ? body.role : null;
  if (!profileId || !role) {
    return json({ error: "profile_id_and_role_required" }, 400);
  }
  if (!ALL_ROLES.includes(role)) {
    return json({ error: "invalid_role" }, 400);
  }

  // An owner changing their own role (especially away from owner) risks
  // locking the team out with zero owners left if they're the last one —
  // simplest safe rule: never allow it through this endpoint at all. A
  // different owner has to make that change.
  if (profileId === callerData.user.id) {
    return json({ error: "cannot_change_own_role" }, 400);
  }

  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id, is_admin, admin_role")
    .eq("id", profileId)
    .maybeSingle();
  if (targetError) {
    return json({ error: targetError.message }, 500);
  }
  if (!target || !target.is_admin) {
    return json({ error: "target_not_found" }, 404);
  }

  const targetCurrentRole = target.admin_role ?? "owner";
  if (targetCurrentRole === "owner" && role !== "owner") {
    // Demoting the target away from owner — make sure at least one other
    // owner remains, so the team can never end up with zero owners.
    const { count, error: countError } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_admin", true)
      .neq("id", profileId)
      .or("admin_role.eq.owner,admin_role.is.null");
    if (countError) {
      return json({ error: countError.message }, 500);
    }
    if (!count || count < 1) {
      return json({ error: "cannot_remove_last_owner" }, 409);
    }
  }

  const { error: updateError } = await admin.from("profiles").update({ admin_role: role }).eq("id", profileId);
  if (updateError) {
    return json({ error: updateError.message }, 500);
  }

  return json({ success: true, profile_id: profileId, role });
});
