// Translates free-form text for a traveler while they're on the move.
// Reuses the Anthropic secret already configured for guide-chat — no new
// API key needed — with a single-turn, no-tools request since translation
// doesn't need multi-turn context or external data.
import Anthropic from "npm:@anthropic-ai/sdk@0.69.0";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_INPUT_LENGTH = 2000;

function buildSystemPrompt(targetLanguage: string, sourceLanguage: string | null): string {
  const sourceClause = sourceLanguage
    ? `النص المصدر بلغة: ${sourceLanguage}.`
    : "اكتشف لغة النص المصدر تلقائيًا.";
  return `أنت مترجم فوري. ${sourceClause} ترجم النص المُعطى إلى لغة: ${targetLanguage}. أعد الترجمة فقط، بدون أي تعليق أو مقدمة أو شرح أو علامات تنصيص إضافية، وبدون تكرار النص الأصلي.`;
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

  // This proxies a paid Anthropic API key — without this check, anyone who
  // finds the function URL could call it unauthenticated and run up the
  // project's Anthropic billing.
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
  // Anthropic bill — a single translation is much cheaper than a guide-chat
  // turn, so this allows more calls per day than guide-chat's 40, checked
  // per rolling 24h window.
  if (await overDailyLimit(admin, userData.user.id, "translate-text", 150)) {
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const { text, targetLanguage, sourceLanguage } = await req.json();

    if (typeof text !== "string" || !text.trim()) {
      return new Response(JSON.stringify({ error: "text is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (typeof targetLanguage !== "string" || !targetLanguage.trim()) {
      return new Response(JSON.stringify({ error: "targetLanguage is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const trimmedText = text.trim().slice(0, MAX_INPUT_LENGTH);
    const safeSourceLanguage =
      typeof sourceLanguage === "string" && sourceLanguage.trim() ? sourceLanguage.trim().slice(0, 40) : null;

    const system = buildSystemPrompt(targetLanguage.trim().slice(0, 40), safeSourceLanguage);

    const response = await anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      system,
      messages: [{ role: "user", content: trimmedText }],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    const translation = textBlock && "text" in textBlock ? textBlock.text.trim() : "";

    if (!translation) {
      return new Response(JSON.stringify({ error: "translate_failed" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ translation }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("translate-text error:", error);
    return new Response(JSON.stringify({ error: "translate_failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
