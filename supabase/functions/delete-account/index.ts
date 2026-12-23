import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type StoredFile = { bucket_id: string; name: string };

// Everything stored for this person, plus every file of the trips they own
// (those trips are deleted with the account). The rules live in the database
// function account_files, added by migration 0084.
async function listAccountFiles(userId: string): Promise<StoredFile[]> {
  const files: StoredFile[] = [];
  for (;;) {
    const { data, error } = await admin
      .rpc("account_files", { _user_id: userId })
      .range(files.length, files.length + 999);
    // PGRST202: the function isn't there, so 0084 hasn't been run yet.
    if (error?.code === "PGRST202") return listAccountFilesByPath(userId);
    if (error) throw error;
    if (!data?.length) return files;
    files.push(...data);
  }
}

// Until 0084 is run: the same rules worked out from the folder names. It can
// miss files of trips the person left without a message or document in them.
async function listAccountFilesByPath(userId: string): Promise<StoredFile[]> {
  const files: StoredFile[] = [];

  const addFolder = async (bucket: string, folder: string) => {
    const subfolders: string[] = [];
    for (let offset = 0; ; ) {
      const { data, error } = await admin.storage
        .from(bucket)
        .list(folder, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw error;
      if (!data?.length) break;
      offset += data.length;
      for (const entry of data) {
        const path = `${folder}/${entry.name}`;
        // Folders come back without an id.
        if (entry.id) files.push({ bucket_id: bucket, name: path });
        else subfolders.push(path);
      }
    }
    for (const subfolder of subfolders) await addFolder(bucket, subfolder);
  };

  const rows = async (table: string, columns: string, owner: string, orderBy: string): Promise<any[]> => {
    const found: any[] = [];
    for (;;) {
      const { data, error } = await admin
        .from(table)
        .select(columns)
        .eq(owner, userId)
        .order(orderBy)
        .range(found.length, found.length + 999);
      if (error) throw error;
      if (!data?.length) return found;
      found.push(...data);
    }
  };

  for (const bucket of ["avatars", "covers", "travel-posts", "check-in-photos"]) {
    await addFolder(bucket, userId);
  }
  for (const guide of await rows("tour_guides", "id", "applicant_id", "id")) {
    await addFolder("tour-guide-photos", guide.id);
  }

  const owned = new Set((await rows("trips", "id", "owner_id", "id")).map((t) => t.id as string));
  for (const tripId of owned) {
    await addFolder("trip-chat", tripId);
    await addFolder("trip-documents", tripId);
  }

  const documents = await rows("trip_documents", "id, trip_id, file_url", "owner_id", "id");
  const others = new Set<string>(
    [
      ...(await rows("trip_members", "trip_id", "profile_id", "trip_id")),
      ...(await rows("trip_messages", "id, trip_id", "from_id", "id")),
      ...documents,
    ].map((row) => row.trip_id as string),
  );
  for (const tripId of others) {
    if (owned.has(tripId)) continue;
    await addFolder("trip-chat", `${tripId}/${userId}`);
    await addFolder("trip-documents", `${tripId}/private/${userId}`);
  }
  for (const doc of documents) {
    if (owned.has(doc.trip_id) || !doc.file_url?.startsWith(`${doc.trip_id}/shared/`)) continue;
    // The path is whatever the app sent, so never remove a file that someone
    // else's document points to.
    const { count, error } = await admin
      .from("trip_documents")
      .select("id", { count: "exact", head: true })
      .eq("file_url", doc.file_url)
      .neq("owner_id", userId);
    if (error) throw error;
    if (count === 0) files.push({ bucket_id: "trip-documents", name: doc.file_url });
  }
  return files;
}

async function removeAccountFiles(userId: string): Promise<void> {
  const byBucket = new Map<string, string[]>();
  for (const file of await listAccountFiles(userId)) {
    byBucket.set(file.bucket_id, [...(byBucket.get(file.bucket_id) ?? []), file.name]);
  }
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(names.slice(i, i + 100));
      if (error) throw error;
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "missing_auth" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "invalid_session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Files first: once the account is gone nobody can tell whose they were.
    // If this fails the account stays, and trying again picks up where it
    // stopped.
    try {
      await removeAccountFiles(userData.user.id);
    } catch (error) {
      console.error("delete-account files error:", error);
      return new Response(JSON.stringify({ error: "files_delete_failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Not done: revoking "Sign in with Apple". Apple needs a refresh token for
    // that, which means the app sending the authorizationCode it gets at
    // sign-in, this server exchanging and storing it, and an Apple .p8 key.

    // Deleting the auth user cascades (on delete cascade) through profiles
    // and every table that references it — trips, reviews, stamps, chats, etc.
    const { error: deleteError } = await admin.auth.admin.deleteUser(userData.user.id);
    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("delete-account error:", error);
    return new Response(JSON.stringify({ error: "delete_account_failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
