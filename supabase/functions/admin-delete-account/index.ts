// Deletes someone's account for them, after they asked for it by email
// (docs/data-requests.md). Owner only. The person's own "حذف الحساب" is
// delete-account, which never takes an id.
//
// Request:  POST { userId: string (uuid) }
//           Authorization: Bearer <owner's own access token>
// Response: 200 { success: true } or 4xx/5xx { error: string }
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

/** Everything stored for this person, by the same rules as delete-account. */
async function removeAccountFiles(userId: string): Promise<void> {
  const byBucket = new Map<string, string[]>();
  for (let read = 0; ; ) {
    const { data, error } = await admin.rpc("account_files", { _user_id: userId }).range(read, read + 999);
    if (error) throw error;
    if (!data?.length) break;
    read += data.length;
    for (const file of data as { bucket_id: string; name: string }[]) {
      byBucket.set(file.bucket_id, [...(byBucket.get(file.bucket_id) ?? []), file.name]);
    }
  }
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(names.slice(i, i + 100));
      if (error) throw error;
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "missing_auth" }, 401);
  const { data: callerData, error: callerError } = await admin.auth.getUser(jwt);
  if (callerError || !callerData?.user) return json({ error: "invalid_session" }, 401);

  // Asked with the caller's own session, so the two-step code counts here too.
  const caller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: allowed } = await caller.rpc("admin_has_role", { required_roles: ["owner"] });
  if (allowed !== true) return json({ error: "forbidden" }, 403);

  const { userId } = await req.json().catch(() => ({}));
  if (typeof userId !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)) {
    return json({ error: "user_id_required" }, 400);
  }

  const { data: person, error: personError } = await admin.from("profiles").select("id, is_admin").eq("id", userId).maybeSingle();
  if (personError) return json({ error: "delete_failed" }, 500);
  if (!person) return json({ error: "not_found" }, 404);
  // Staff leave the team first. That also keeps owners from deleting themselves here.
  if (person.is_admin) return json({ error: "is_staff" }, 409);

  // Files first: once the account is gone nobody can tell whose they were.
  try {
    await removeAccountFiles(userId);
  } catch (error) {
    console.error("admin-delete-account files error:", error);
    return json({ error: "files_delete_failed" }, 500);
  }
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error("admin-delete-account error:", deleteError);
    return json({ error: "delete_failed" }, 500);
  }
  return json({ success: true });
});
