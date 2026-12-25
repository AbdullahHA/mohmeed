import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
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

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "invalid_session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // The database answers with the caller's own session, so staff access means
    // the same here as in every table: the account, and the two-step code when
    // it has it on.
    const caller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const [{ data: isStaff }, { data: callerProfile }] = await Promise.all([
      caller.rpc("is_admin"),
      admin.from("profiles").select("admin_role").eq("id", userData.user.id).single(),
    ]);
    if (isStaff !== true || !callerProfile) {
      return new Response(JSON.stringify({ error: "not_admin" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { title, body, profileIds, data, soundCategory } = await req.json();
    if (!title?.trim() || !body?.trim()) {
      return new Response(JSON.stringify({ error: "missing_title_or_body" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // Same roles as the dashboard's pages (admin-web/src/lib/roles.ts): owners
    // and editors send to anyone. Moderators and support only notify the
    // person whose ticket they are answering. No role yet means owner.
    const role = callerProfile.admin_role ?? "owner";
    if (role !== "owner" && role !== "editor") {
      let ticketOwner: string | null = null;
      if ((role === "mod" || role === "support") && typeof data?.ticketId === "string") {
        const { data: ticket } = await admin
          .from("support_tickets")
          .select("user_id")
          .eq("id", data.ticketId)
          .maybeSingle();
        ticketOwner = ticket?.user_id ?? null;
      }
      if (!ticketOwner || !Array.isArray(profileIds) || profileIds.length !== 1 || profileIds[0] !== ticketOwner) {
        return new Response(JSON.stringify({ error: "role_not_allowed" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }
    // Optional deep-link payload (e.g. { type: "support_reply", ticketId })
    // for callers that target a specific event rather than a broadcast —
    // passed through to Expo as-is, untouched for the broadcast case where
    // callers never send it.
    const pushData = data && typeof data === "object" ? data : undefined;
    // Tags every push with which sound/channel category it belongs to (see
    // src/lib/notificationSounds.ts's SOUND_CATEGORY_KEYS on the client —
    // 'default' | 'trip' | 'social' | 'chat' | 'admin'). Not validated
    // against that list here: an unrecognized value just normalizes to
    // 'default' on the client, same as an absent one, so there's nothing to
    // reject.
    const category = typeof soundCategory === "string" && soundCategory ? soundCategory : "default";

    // profileIds narrows delivery to a real audience segment computed by
    // the caller (e.g. "signed up this week", "has a trip") — omit it for
    // the original broadcast-to-everyone behavior.
    // An empty list means an empty audience, never everyone.
    const tokenRows: { profile_id: string | null; expo_push_token: string }[] = [];
    if (Array.isArray(profileIds)) {
      for (const ids of chunk(profileIds, 100)) {
        const { data: rows, error: tokenError } = await admin
          .from("push_tokens")
          .select("profile_id, expo_push_token")
          .in("profile_id", ids);
        if (tokenError) throw tokenError;
        tokenRows.push(...(rows ?? []));
      }
    } else {
      // The API returns at most 1000 rows per request.
      for (;;) {
        const { data: rows, error: tokenError } = await admin
          .from("push_tokens")
          .select("profile_id, expo_push_token")
          .order("id")
          .range(tokenRows.length, tokenRows.length + 999);
        if (tokenError) throw tokenError;
        tokenRows.push(...(rows ?? []));
        if ((rows ?? []).length < 1000) break;
      }
    }

    // Dedupe by token (a profile could theoretically have registered the
    // same token twice) while keeping the profile_id it belongs to. Each
    // recipient gets its own client-generated delivery id up front — not
    // relying on the order of rows a bulk INSERT...RETURNING hands back —
    // so the exact same id can go in both the notification_deliveries row
    // and the push payload's data.deliveryId that the client acks against
    // (src/lib/notificationDelivery.ts).
    const seenTokens = new Set<string>();
    const recipients: { profileId: string | null; token: string; deliveryId: string }[] = [];
    for (const row of tokenRows) {
      if (!row.expo_push_token || seenTokens.has(row.expo_push_token)) continue;
      seenTokens.add(row.expo_push_token);
      recipients.push({ profileId: row.profile_id ?? null, token: row.expo_push_token, deliveryId: crypto.randomUUID() });
    }

    let delivered = 0;
    const invalidTokens: string[] = [];

    for (const batch of chunk(recipients, 90)) {
      // Pre-insert this batch's delivery rows *before* sending, so the
      // deliveryId embedded in each push already resolves to a real row by
      // the time a client could possibly receive it. Recording a "sent" row
      // and then failing to reach Expo is the safe failure mode — the
      // reverse (push arrives, no row to ack against) is not recoverable.
      const rowsWithProfile = batch.filter((r) => r.profileId);
      if (rowsWithProfile.length) {
        const { error: insertError } = await admin.from("notification_deliveries").insert(
          rowsWithProfile.map((r) => ({
            id: r.deliveryId,
            profile_id: r.profileId,
            title: title.trim(),
            body: body.trim(),
            category,
            data: pushData ?? null,
          }))
        );
        if (insertError) console.error("notification_deliveries insert error:", insertError);
      }

      const messages = batch.map(({ token, deliveryId, profileId }) => ({
        to: token,
        title: title.trim(),
        body: body.trim(),
        sound: "default",
        // Android only: routes the push to that category's notification
        // channel (and its sound, once a real one exists) — see
        // ensureNotificationChannelsAsync in notificationSounds.ts.
        channelId: category,
        data: {
          ...(pushData ?? {}),
          soundCategory: category,
          // Only set when we actually have a delivery row to ack against
          // (profileId is null for a token whose push_tokens row somehow
          // has no owning profile — shouldn't happen, but don't hand out
          // an id with nothing behind it).
          ...(profileId ? { deliveryId } : {}),
        },
      }));
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const tickets = Array.isArray(json?.data) ? json.data : [];
      const deliveredIds: string[] = [];
      tickets.forEach((ticket: any, i: number) => {
        const recipient = batch[i];
        if (!recipient) return;
        if (ticket.status === "ok") {
          delivered += 1;
          if (recipient.profileId) deliveredIds.push(recipient.deliveryId);
        } else if (ticket.details?.error === "DeviceNotRegistered") {
          invalidTokens.push(recipient.token);
        }
      });
      // Server-side "delivered" signal (Expo accepted the ticket) — the
      // client's own ackNotificationDelivered() also sets this on-device,
      // guarded by `is('delivered_at', null)`, so whichever fires first
      // wins and the other is a harmless no-op.
      if (deliveredIds.length) {
        await admin.from("notification_deliveries").update({ delivered_at: new Date().toISOString() }).in("id", deliveredIds);
      }
    }

    if (invalidTokens.length) {
      await admin.from("push_tokens").delete().in("expo_push_token", invalidTokens);
    }

    return new Response(
      JSON.stringify({ success: true, attempted: recipients.length, delivered }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("send-notification error:", error);
    return new Response(JSON.stringify({ error: "send_notification_failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
