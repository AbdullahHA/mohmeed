// Sends one row of public.notifications to its owner's phone. Called by the
// database trigger in 0077_push_in_app_notifications.sql, so it is deployed
// with verify_jwt off. The caller only supplies a row id: the text and the
// recipient come from the row, and pushed_at lets each row go out once.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function soundCategory(type: string): string {
  if (type === "guide_message" || type === "direct_message") return "chat";
  if (type.startsWith("trip_")) return "trip";
  return "social";
}

/** Nobody calls again for a row that failed, so a busy moment is waited out here. */
async function sendToExpo(messages: unknown[]): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10_000),
    }).catch((error) => {
      console.error("expo push unreachable:", error);
      return null;
    });
    if (response?.ok) return response;
    const worthRetrying = !response || response.status === 429 || response.status >= 500;
    if (!worthRetrying || attempt === 2) throw new Error(`expo push ${response?.status ?? "unreachable"}`);
    await new Promise((resolve) => setTimeout(resolve, 2_000 * (attempt + 1)));
  }
}

Deno.serve(async (req) => {
  let claimed: string | null = null;
  try {
    const { id } = await req.json();
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "missing_id" }, 400);

    // Claims the row in one statement, so a repeated call finds nothing.
    const { data: row, error } = await admin
      .from("notifications")
      .update({ pushed_at: new Date().toISOString() })
      .eq("id", id)
      .is("pushed_at", null)
      .select("id, user_id, type, title, body, data")
      .maybeSingle();
    if (error) throw error;
    if (!row) return json({ sent: 0 });
    claimed = row.id;

    const { data: tokens, error: tokenError } = await admin
      .from("push_tokens")
      .select("expo_push_token")
      .eq("profile_id", row.user_id);
    if (tokenError) throw tokenError;
    if (!tokens?.length) return json({ sent: 0 });

    const category = soundCategory(row.type);
    const response = await sendToExpo(
      tokens.map((t) => ({
        to: t.expo_push_token,
        title: row.title,
        body: row.body ?? "",
        sound: "default",
        channelId: category,
        data: { ...(row.data ?? {}), type: row.type, notificationId: row.id, soundCategory: category },
      })),
    );
    // Expo has it now: anything that fails below must not send it twice.
    claimed = null;

    const tickets = (await response.json())?.data;
    const dead = tokens
      .filter((_, i) => Array.isArray(tickets) && tickets[i]?.details?.error === "DeviceNotRegistered")
      .map((t) => t.expo_push_token);
    if (dead.length) await admin.from("push_tokens").delete().in("expo_push_token", dead);
    return json({ sent: tokens.length - dead.length });
  } catch (error) {
    console.error("push-notification error:", error);
    // Not sent, so the row shouldn't say it was.
    if (claimed) await admin.from("notifications").update({ pushed_at: null }).eq("id", claimed);
    return json({ error: "push_failed" }, 500);
  }
});
