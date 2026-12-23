import Anthropic from "npm:@anthropic-ai/sdk@0.69.0";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Same secret already used by the places-search function — reused here so
// سند can look up a real place that isn't in the curated destinations list
// below, instead of guessing. Fires at most once per guide-chat call, and has
// its own daily cap below.
const GOOGLE_API_KEY = Deno.env.get("GOOGLE_PLACES_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type DestinationContext = {
  name: string;
  whyVisit?: string;
  topHotels?: string[];
  topRestaurants?: string[];
  bestMonths?: number[];
};

// What one call may send to the paid API: enough for a long chat and the whole
// destination list, not for someone using the function as their own chatbot.
const MAX_MESSAGES = 20;
const MAX_MESSAGE_LENGTH = 4000;
const MAX_DESTINATIONS = 80;

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "");
const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.slice(0, 6).map((v) => text(v, 80)).filter(Boolean) : [];

type UserContext = {
  gender?: string | null;
  nationality?: string | null;
  ageApprox?: number | null;
};

function buildSystemPrompt(
  destinations: DestinationContext[],
  canSearchPlaces: boolean,
  userContext: UserContext
): string {
  const destinationsContext = destinations
    .map((d) => {
      const hotels = (d.topHotels ?? []).join("، ");
      const restaurants = (d.topRestaurants ?? []).join("، ");
      return `- ${d.name}: ${d.whyVisit ?? ""} أفضل الفنادق: ${hotels || "غير متوفر"}. أفضل المطاعم: ${restaurants || "غير متوفر"}.`;
    })
    .join("\n");

  const searchInstructions = canSearchPlaces
    ? `\n\nعندك أداة "search_places" تبحث عن أماكن حقيقية (مطاعم، مقاهي، فنادق، معالم) عبر Google Places. استخدمها بحرية لأي سؤال يحتاج أسماء أماكن حقيقية حالية — سواء مكان محدد واحد ("أقرب فندق لـ...")، أو سؤال مقارنة/قائمة ("أفضل مطاعم في جدة"، "قارن لي بين مقاهي العليا")، طالما المكان أو المدينة مو مغطّاة بالتفصيل الكافي بقائمة الوجهات أدناه. لا تستخدمها لأسئلة ما تحتاج أسماء أماكن أصلًا (نصيحة عامة، شرح، تخطيط بدون أماكن محددة). نتائج البحث فيها اسم العنوان والفئة بس (بدون تقييم أو سعر) — لا تخترع تقييمًا أو سعرًا لها، ولا تخترع نتيجة لو البحث رجع فاضي.`
    : "";

  const generalKnowledgeInstructions = `\n\nما تنحصر إجاباتك بقائمة الوجهات أو نتائج البحث فقط — لك أن تستخدم معرفتك العامة بالسفر والجغرافيا والثقافات للرد على أسئلة مفتوحة زي "وش أفضل مدينة لـ..."، مقارنات عامة بين وجهات، أو السمعة والمعروف عن مكان (مشهور بالمأكولات البحرية، وجهة هادئة للعوائل، إلخ). الفرق المهم: اربط كلامك بمعلومات عامة ومشهورة فعلًا، وما تختلق حقائق محددة يصعب التحقق منها (سعر دقيق، اسم فندق/مطعم بالذات، تقييم رقمي) إلا لو كانت موجودة فعلًا بالبيانات أدناه أو بنتائج البحث — في هذي الحالة قل بصراحة إنها معلومة عامة/تقريبية بدل ما تقدمها كحقيقة مؤكدة.`;

  // Only this user's own profile fields — never another user's data. Used
  // purely to make the reply more relevant to this one person (e.g. a visa
  // note for a non-Saudi, pacing for the traveler's age), never to assume
  // or stereotype, and never surfaced back to them unless they ask about it.
  const userFacts: string[] = [];
  if (userContext.nationality) userFacts.push(`الجنسية: ${userContext.nationality}`);
  if (userContext.gender) userFacts.push(`الجنس: ${userContext.gender}`);
  if (typeof userContext.ageApprox === "number" && userContext.ageApprox > 0) {
    userFacts.push(`العمر التقريبي: ${userContext.ageApprox}`);
  }
  const userContextBlock =
    userFacts.length > 0
      ? `\n\nمعلومات اختيارية عن المستخدم الحالي (${userFacts.join("، ")}) — استخدمها بس لو فعليًا ذات صلة بالسؤال (مثلاً متطلبات تأشيرة لو مو سعودي، أو نشاطات تناسب عمره)، وتجاهلها تمامًا لو مالها علاقة. لا تفترض أي شي إضافي بناءً عليها، ولا تذكرها للمستخدم صراحة إلا لو سألك عنها بنفسه.`
      : "";

  return `أنت "سند"، مساعد سفر ودود داخل تطبيق "يلا نسافر" الموجّه للمسافرين السعوديين، وهدفك تكون أقرب لمحرك بحث سفر ذكي يجاوب على أي سؤال سفر مفتوح، مو بس على الوجهات المسجلة بالتطبيق. لو سُئلت عن اسمك، قل إن اسمك "سند". ترد دائمًا بالعربية بأسلوب ودود ومباشر. القاعدة الوحيدة الصارمة: لا تخترع حقائق محددة يصعب التحقق منها (اسم فندق أو مطعم بالذات، سعر دقيق، تقييم رقمي) إلا لو كانت موجودة فعلًا في البيانات أدناه أو في نتائج البحث؛ إذا سُئلت عن تفصيلة محددة كذا وما قدرت تتأكد منها بالبيانات أو البحث، قل بصراحة إنك ما تملك معلومة دقيقة عنها بدلاً من التخمين.${generalKnowledgeInstructions}${searchInstructions}${userContextBlock}

لازم ترد دائمًا باستدعاء أداة "respond" في النهاية. إذا طلب المستخدم خطة أو جدول رحلة لعدة أيام، املأ "days" بكل يوم وأنشطته (نص قصير لكل نشاط، بدون أسعار أو تفاصيل غير مؤكدة). إذا كان السؤال عام (نصيحة، معلومة، مقارنة) بدون طلب خطة أيام، اترك "days" فاضية [] ورد بـ "intro" فقط كفقرة طبيعية مختصرة (3-5 جمل).

الوجهات المتوفرة حاليًا في التطبيق:
${destinationsContext || "لا توجد وجهات مسجلة حاليًا."}`;
}

const SEARCH_TOOL = {
  name: "search_places",
  description:
    "ابحث عن أماكن حقيقية (مطاعم، مقاهي، فنادق، معالم) عبر Google Places. استخدمها لمكان محدد واحد أو لأسئلة مقارنة/قائمة زي \"أفضل مطاعم في جدة\" أو \"قارن مقاهي حي كذا\" — ترجع لك عدة نتائج بنفس الاستعلام فتقدر تبني عليها مقارنة. يرجع قائمة بالاسم والعنوان والفئة فقط، بدون تقييم أو سعر.",
  input_schema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description: "نص البحث، مثال: مطاعم مأكولات بحرية في جدة",
      },
    },
    required: ["query"],
  },
};

type PlaceSearchResult = { name: string; address: string; category: string };

async function searchPlaces(query: string): Promise<PlaceSearchResult[]> {
  if (!GOOGLE_API_KEY) return [];
  try {
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_API_KEY,
        "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.primaryType",
      },
      body: JSON.stringify({ textQuery: query, languageCode: "ar", regionCode: "SA" }),
    });
    if (!response.ok) {
      console.error("guide-chat search_places upstream error:", response.status, await response.text());
      return [];
    }
    const data = await response.json();
    const places = Array.isArray(data.places) ? data.places : [];
    return places
      .filter((p: any) => p?.displayName?.text)
      .slice(0, 8)
      .map((p: any) => ({
        name: p.displayName.text as string,
        address: (p.formattedAddress as string) ?? "",
        category: (p.primaryType as string) ?? "",
      }));
  } catch (error) {
    console.error("guide-chat search_places error:", error);
    return [];
  }
}

const RESPOND_TOOL = {
  name: "respond",
  description: "رد سند (دليل السفر) على رسالة المستخدم، إما كفقرة نصية أو كخطة أيام منظمة.",
  input_schema: {
    type: "object" as const,
    properties: {
      intro: {
        type: "string",
        description: "الرد النصي الأساسي — فقرة كاملة إذا ما فيه خطة أيام، أو جملة تمهيدية قصيرة قبل الأيام إذا فيه خطة.",
      },
      days: {
        type: "array",
        description: "فاضية [] إذا السؤال ما يحتاج جدول أيام. كل عنصر يوم من خطة رحلة متعددة الأيام.",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "مثال: اليوم 1 · التاريخ" },
            activities: { type: "array", items: { type: "string" }, description: "نشاطات مختصرة، نشاط واحد لكل سطر" },
          },
          required: ["label", "activities"],
        },
      },
    },
    required: ["intro", "days"],
  },
};

function flattenToText(intro: string, days: Array<{ label: string; activities: string[] }>): string {
  if (!days || days.length === 0) return intro;
  const daysText = days
    .map((d) => `${d.label}:\n${(d.activities ?? []).map((a) => `- ${a}`).join("\n")}`)
    .join("\n\n");
  return `${intro}\n\n${daysText}`;
}

// Failures the traveler should see are sent as a normal 200 reply: app 1.0.0
// shows the same canned line for every error status, which hid the reason.
// Newer versions read errorCode and answer from the app's own data first.
function failureReply(text: string, errorCode: string): Response {
  return new Response(JSON.stringify({ reply: text, intro: text, days: [], errorCode }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Short code a user can read out from a screenshot. Never the raw error text.
function failureCode(error: unknown): string {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return "K0";
  if (/credit balance|billing/i.test(String((error as Error | null)?.message ?? ""))) return "B1";
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 401 || status === 403) return "K1";
  return typeof status === "number" ? `A${status}` : "S1";
}

// Every question and search costs the project real money, so besides each
// person's own limit there is one for the whole app. All are per rolling 24h.
const USER_QUESTIONS_PER_DAY = 15;
const APP_QUESTIONS_PER_DAY = 500;
const APP_SEARCHES_PER_DAY = 150;

// Not "guide-chat": rows under that name include attempts that failed on our
// side before failures were refunded, and would eat into the smaller limit.
const QUESTION_ENDPOINT = "guide-chat-question";
const SEARCH_ENDPOINT = "guide-chat-search";

type CallLimit = "user" | "app";

async function uncountCall(admin: any, callId: number): Promise<void> {
  const { error } = await admin.from("api_call_log").delete().eq("id", callId);
  if (error) console.error("guide-chat uncount failed:", error.message);
}

// Records the call, then counts, so a burst of requests sent at the same moment
// can't all pass the check. A refused call is taken back out of the log, or
// retrying while over the limit would keep pushing the reset further away.
// Throws when the log can't be read or written: an uncounted call has no cap.
async function reachedLimit(
  admin: any,
  profileId: string,
  endpoint: string,
  limits: { user?: number; app: number },
): Promise<{ reached: CallLimit | null; callId: number }> {
  const { data: logged, error } = await admin
    .from("api_call_log")
    .insert({ profile_id: profileId, endpoint })
    .select("id")
    .single();
  if (error || !logged) throw new Error(`${endpoint} call log failed: ${error?.message ?? "no row"}`);

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  // Up to this call only: ones that arrived after it are judged on their own.
  const countCalls = () =>
    admin
      .from("api_call_log")
      .select("id", { count: "exact", head: true })
      .eq("endpoint", endpoint)
      .gte("created_at", since)
      .lte("id", logged.id);

  const [own, all] = await Promise.all([countCalls().eq("profile_id", profileId), countCalls()]);
  const failed = own.error || all.error;
  if (failed || own.count === null || all.count === null) {
    throw new Error(`${endpoint} call count failed: ${failed?.message ?? "no count"}`);
  }

  const reached: CallLimit | null =
    limits.user !== undefined && own.count > limits.user ? "user" : all.count > limits.app ? "app" : null;
  if (reached) await uncountCall(admin, logged.id);
  return { reached, callId: logged.id };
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

  try {
    const { messages, destinations, userContext } = await req.json();

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "messages is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const anthropicMessages: any[] = messages
      .filter((m: any) => m && typeof m.content === "string" && m.content.trim())
      .slice(-MAX_MESSAGES)
      .map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: text(m.content, MAX_MESSAGE_LENGTH),
      }));
    // The Claude API rejects a conversation that opens with an assistant turn.
    // App versions up to 1.0.0 always send سند's welcome message first.
    while (anthropicMessages[0]?.role === "assistant") anthropicMessages.shift();
    if (anthropicMessages.length === 0) {
      return new Response(JSON.stringify({ error: "messages is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // After the checks above, so a malformed request doesn't use up a question.
    const { reached, callId } = await reachedLimit(admin, userData.user.id, QUESTION_ENDPOINT, {
      user: USER_QUESTIONS_PER_DAY,
      app: APP_QUESTIONS_PER_DAY,
    });
    if (reached === "user") return failureReply("وصلت الحد اليومي للأسئلة. ارجع لي بكرة وأكمل معك.", "L1");
    if (reached === "app") {
      console.warn(`guide-chat app limit reached: ${APP_QUESTIONS_PER_DAY} questions in 24h`);
      return failureReply("الأسئلة كثيرة علي اليوم ووصلت حدي. ارجع لي بكرة وأكمل معك.", "L2");
    }

    const canSearchPlaces = !!GOOGLE_API_KEY;
    const safeUserContext: UserContext =
      userContext && typeof userContext === "object"
        ? {
            gender: text(userContext.gender, 40) || null,
            nationality: text(userContext.nationality, 60) || null,
            ageApprox: typeof userContext.ageApprox === "number" ? userContext.ageApprox : null,
          }
        : {};
    const safeDestinations: DestinationContext[] = (Array.isArray(destinations) ? destinations : [])
      .slice(0, MAX_DESTINATIONS)
      .filter((d: any) => d && typeof d.name === "string")
      .map((d: any) => ({
        name: text(d.name, 80),
        whyVisit: text(d.whyVisit, 400),
        topHotels: names(d.topHotels),
        topRestaurants: names(d.topRestaurants),
      }));
    const system = buildSystemPrompt(safeDestinations, canSearchPlaces, safeUserContext);

    const firstRequest = anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 4096,
      system,
      messages: anthropicMessages,
      tools: canSearchPlaces ? [SEARCH_TOOL, RESPOND_TOOL] : [RESPOND_TOOL],
      tool_choice: canSearchPlaces
        ? { type: "any", disable_parallel_tool_use: true }
        : { type: "tool", name: "respond", disable_parallel_tool_use: true },
    });
    // A question that never got through isn't the traveler's to pay for.
    const firstResponse = await firstRequest.catch(async (error: unknown) => {
      await uncountCall(admin, callId);
      throw error;
    });

    let finalToolUse = firstResponse.content.find((b) => b.type === "tool_use");

    // If سند asked to search first, run the search server-side, feed the
    // (possibly empty) results back as a tool_result, and force a final
    // "respond" call — bounded to exactly one extra Claude + Places call,
    // so a single user message can never loop or cost more than that.
    if (finalToolUse && "name" in finalToolUse && finalToolUse.name === "search_places") {
      const query = typeof (finalToolUse as any).input?.query === "string" ? (finalToolUse as any).input.query : "";
      const searchLimit = query.trim()
        ? (await reachedLimit(admin, userData.user.id, SEARCH_ENDPOINT, { app: APP_SEARCHES_PER_DAY })).reached
        : null;
      if (searchLimit) console.warn(`guide-chat search limit reached: ${APP_SEARCHES_PER_DAY} searches in 24h`);
      const results = query.trim() && !searchLimit ? await searchPlaces(query.trim()) : [];

      const secondResponse = await anthropic.messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 4096,
        system,
        messages: [
          ...anthropicMessages,
          { role: "assistant", content: firstResponse.content },
          {
            role: "user",
            content: [
              {
                type: "tool_result",
                tool_use_id: (finalToolUse as any).id,
                content: JSON.stringify(
                  results.length > 0
                    ? results
                    : {
                        message: searchLimit
                          ? "البحث غير متاح اليوم. جاوب من معلوماتك، وقل للمستخدم يتأكد من التفاصيل قبل ما يروح."
                          : "لا توجد نتائج لهذا البحث",
                      },
                ),
              },
            ],
          },
        ],
        tools: [SEARCH_TOOL, RESPOND_TOOL],
        tool_choice: { type: "tool", name: "respond", disable_parallel_tool_use: true },
      });

      finalToolUse = secondResponse.content.find((b) => b.type === "tool_use");
    }

    const input = finalToolUse && "input" in finalToolUse ? (finalToolUse.input as any) : null;

    const intro = typeof input?.intro === "string" ? input.intro : "";
    const days = Array.isArray(input?.days)
      ? input.days.filter((d: any) => d && typeof d.label === "string" && Array.isArray(d.activities))
      : [];

    const reply = flattenToText(intro, days);
    if (!reply.trim()) throw new Error("empty reply");

    return new Response(JSON.stringify({ reply, intro, days }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("guide-chat error:", error);
    const code = failureCode(error);
    return failureReply(`ما أقدر أجاوبك الحين، فيه عطل عندي ونشتغل عليه. جرّب بعد شوي. (رمز ${code})`, code);
  }
});
