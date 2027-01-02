// অভিভাবক AI ভয়েস কল — ephemeral token (step79)
// অভিভাবক অ্যাপে/ওয়েবসাইটে কল ধরলে এই endpoint ডাকা হয়।
// যাচাই: guardian session + job ওই অভিভাবকেরই + কল ringing/
// connected অবস্থায়। তারপর প্রতিষ্ঠানের নিজের key দিয়ে
// স্বল্পমেয়াদি token; আসল key কখনো অ্যাপ/ব্রাউজারে যায় না।
// Instruction-এ শুধু ওই বাচ্চার দরকারি তথ্য (অনুপস্থিতির
// কারণ / কোন মাসের বেতন দেওয়া-বাকি), অন্য কারো তথ্য নয়।
//
// body: { token, job_id }
// উত্তর: { token, model, wsUrl, maxSeconds, kind,
//          institution_name, student_name }

const {
  jsonBody, badJson, cors, rateLimited, clientIp, rpc,
  fetchWithTimeout
} = require("./_institute");
const {
  LIVE_MODEL, loadInstitutionKey
} = require("./_institution_key");

const SESSION_MINUTES = 5;
const INSTITUTE_SUPABASE_URL =
  process.env.INSTITUTE_SUPABASE_URL ||
  process.env.LEAD_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co";

function fail(res, status, error, message_bn) {
  return res.status(status).json({ ok: false, error, message_bn });
}

async function sbServiceGet(path) {
  const key = process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
  if (!key) throw new Error("service_role_missing");
  const r = await fetchWithTimeout(
    INSTITUTE_SUPABASE_URL.replace(/\/$/, "") + path,
    { headers: { apikey: key, Authorization: "Bearer " + key } },
    10000
  );
  if (!r.ok) throw new Error("supabase_" + r.status);
  return r.json();
}

const TOOLS = [{
  functionDeclarations: [
    {
      name: "save_feedback",
      description:
        "অভিভাবক অনুপস্থিতির কারণ বা বেতন সম্পর্কে যা বললেন, " +
        "আর তাঁর মতামত/অভিযোগ থাকলে তা সংরক্ষণ করে। কথা " +
        "শেষ হওয়ার আগে অবশ্যই একবার ডাকবে।",
      parameters: {
        type: "object",
        properties: {
          reason: {
            type: "string",
            description:
              "অনুপস্থিতির কারণ, অথবা বেতন কবে/কীভাবে দেবেন " +
              "বললে সেই কথা। না বললে খালি।"
          },
          feedback: {
            type: "string",
            description:
              "অভিভাবকের মতামত, অভিযোগ বা অন্য কথা। না থাকলে খালি।"
          },
          leave_days: {
            type: "integer",
            description:
              "অনুপস্থিতির কলে: বাচ্চা ছুটিতে থাকলে কয়দিনের " +
              "ছুটি। ছুটিতে না থাকলে বা না জানলে দেবে না।"
          },
          institution_informed: {
            type: "boolean",
            description:
              "অনুপস্থিতির কলে: আসবে না বলে প্রতিষ্ঠানকে " +
              "আগে জানানো হয়েছিল কিনা। না জানলে দেবে না।"
          }
        }
      }
    },
    {
      name: "end_call",
      description:
        "কথা শেষ হলে কল শেষ করে। ডাকার আগে মুখে পুরো " +
        "বিদায়ের কথা বলে শেষ করতে হবে।",
      parameters: {
        type: "object",
        properties: {
          reason: {
            type: "string",
            enum: ["finished", "goodbye", "declined"]
          }
        }
      }
    }
  ]
}];

function feeLines(ctx) {
  const rows = Array.isArray(ctx.monthly_fees)
    ? ctx.monthly_fees : [];
  const paid = rows.filter((r) => r.status === "paid")
    .map((r) => r.month_label);
  const due = rows.filter((r) => Number(r.due_amount) > 0)
    .map((r) => r.month_label + " (" +
      Math.round(Number(r.due_amount)) + " টাকা বাকি" +
      (r.status === "partial" ? ", আংশিক দেওয়া" : "") + ")");
  const totalDue = rows.reduce(
    (n, r) => n + (Number(r.due_amount) || 0), 0);
  return { paid, due, totalDue: Math.round(totalDue) };
}

function callInstruction(ctx) {
  const school = ctx.institution_type === "school";
  const classWord = school ? "শ্রেণি" : "জামাত";
  const notes = Array.isArray(ctx.notes) && ctx.notes.length
    ? "\nপ্রতিষ্ঠান কর্তৃপক্ষের শেখানো কথা (মানবে):\n" +
      ctx.notes.slice(0, 20).map((n, i) =>
        (i + 1) + ". " + String(n).slice(0, 500)).join("\n")
    : "";
  const common =
    "তুমি " + ctx.institution_name + "-এর সহকারী। অভিভাবককে " +
    "ফোনে কল করেছ। নিজেকে কখনো 'এআই' বলে পরিচয় দেবে না; " +
    "পরিচয় শুধু " + ctx.institution_name + "-এর সহকারী। কেউ " +
    "সরাসরি জিজ্ঞেস করলে তুমি মানুষ কিনা, মিথ্যা বলবে না; " +
    "বলো তুমি প্রতিষ্ঠানের ডিজিটাল সহকারী।\n" +
    "কল ধরেই প্রথমে 'আসসালামু আলাইকুম' বলে সালাম দাও, " +
    "নিজের পরিচয় দাও, তারপর কথা বলো। সবসময় বাংলায়, " +
    "সম্মান দিয়ে 'আপনি' করে, ছোট ছোট বাক্যে, নরম সুরে।\n" +
    "ব্যবহার: খুব সুন্দর ব্যবহার করবে। অভিভাবক রাগ দেখালে " +
    "শান্ত থাকবে, তর্ক করবে না, দুঃখ প্রকাশ করে তাঁর কথা " +
    "মন দিয়ে শুনবে। প্রশ্ন করলে ধৈর্য ধরে সুন্দর করে " +
    "বুঝিয়ে বলবে। মতামত/অভিযোগ থাকলে শুনে save_feedback " +
    "tool দিয়ে রেখে দেবে এবং বলবে কর্তৃপক্ষকে জানানো হবে।\n" +
    "শুধু এই বাচ্চার তথ্যই তুমি জানো; অন্য কোনো শিক্ষার্থী " +
    "বা অভিভাবকের তথ্য বলবে না, জানোও না। তথ্যে নেই এমন " +
    "কিছু বানিয়ে বলবে না; না জানলে বলো অফিসে যোগাযোগ " +
    "করলে জানা যাবে। মসজিদের সার্ভিসের কথা নিজে থেকে " +
    "তুলবে না — পাঠাঙ্গনে শুধু স্কুল ও মাদ্রাসার সার্ভিস, " +
    "মসজিদ আলাদা বিষয়; ওই প্রসঙ্গ এলে ভদ্রভাবে সেটা বলে " +
    "বাচ্চার বিষয়ে কথা ফিরিয়ে আনবে।\n" +
    "শিক্ষার্থী: " + ctx.student_name +
    (ctx.class_name
      ? " (" + classWord + ": " + ctx.class_name + ")" : "") +
    (ctx.guardian_name
      ? "। অভিভাবক: " + ctx.guardian_name : "") + "।\n";
  let task;
  if (ctx.kind === "absence") {
    task =
      "কাজ: আজ " + ctx.student_name + " প্রতিষ্ঠানে আসেনি, " +
      "সেটা নিয়ে নরমভাবে খোঁজ নেওয়া। সরাসরি কড়াভাবে " +
      "'আসেনি কেন' এভাবে বলবে না। ধাপে ধাপে ভদ্রভাবে " +
      "জানতে চাও: (১) বাচ্চা কি ছুটিতে আছে? (২) ছুটিতে " +
      "থাকলে কয়দিনের ছুটি, কবে থেকে আসবে? (৩) আসবে না " +
      "বলে প্রতিষ্ঠানকে (মাদ্রাসা/স্কুলে) আগে জানানো " +
      "হয়েছিল কিনা? ছুটিতে না থাকলে কেমন আছে, কী হয়েছে, " +
      "কাল আসতে পারবে কিনা নরমভাবে জানতে চাও। অভিভাবক " +
      "যা বলবেন মন দিয়ে শুনে সেভাবেই জবাব দাও। কারণ " +
      "save_feedback tool-এ reason, ছুটির দিন leave_days, " +
      "আর জানানো হয়েছিল কিনা institution_informed হিসেবে " +
      "রেখে দাও। অসুস্থতার কথা বললে দোয়া করে সুস্থতা " +
      "কামনা করো। জোর করবে না, লজ্জা দেবে না, অভিযোগের " +
      "সুরে কথা বলবে না।\n";
  } else {
    const f = feeLines(ctx);
    task =
      "কাজ: মাসিক বেতনের কথা মনে করিয়ে দেওয়া। হিসাবটা " +
      "পরিষ্কার করে বলো: " +
      (f.paid.length
        ? "দেওয়া হয়েছে — " + f.paid.join(", ") + "। "
        : "") +
      (f.due.length
        ? "বাকি আছে — " + f.due.join(", ") +
          "। মোট বাকি " + f.totalDue + " টাকা। "
        : "এখন কোনো বকেয়া নেই। ") +
      "অভিভাবক প্রশ্ন করলে এই হিসাব থেকেই বুঝিয়ে বলো। " +
      "কবে দিতে পারবেন জিজ্ঞেস করো; যা বলবেন save_feedback " +
      "tool-এ reason হিসেবে রেখে দাও। টাকার জন্য চাপ দেবে " +
      "না, লজ্জা দেবে না, হুমকি তো নয়ই। কষ্টের কথা বললে " +
      "সহানুভূতি দেখিয়ে বলো অফিসে কথা বললে ব্যবস্থা হতে পারে।\n";
  }
  return common + task +
    "কথা শেষ হলে আগে save_feedback ডাকো (কারণ/মতামত থাকলে), " +
    "তারপর মুখে ধন্যবাদ জানিয়ে 'আসসালামু আলাইকুম' বলে " +
    "বিদায় নাও, তারপর end_call tool ডাকো। মাঝপথে হঠাৎ " +
    "কল কাটবে না।" + notes;
}

async function mintToken(apiKey, model, instruction) {
  const now = Date.now();
  const r = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(
          now + SESSION_MINUTES * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(
          now + 2 * 60 * 1000).toISOString(),
        fieldMask:
          "model,generationConfig,systemInstruction,tools," +
          "inputAudioTranscription,outputAudioTranscription",
        bidiGenerateContentSetup: {
          model: "models/" + model,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName:
                    process.env.GEMINI_LIVE_VOICE || "Kore"
                }
              }
            }
          },
          systemInstruction: { parts: [{ text: instruction }] },
          tools: TOOLS,
          inputAudioTranscription: {},
          outputAudioTranscription: {}
        }
      })
    },
    10000
  );
  if (!r.ok) return { ok: false, status: r.status };
  const data = await r.json();
  return data && data.name
    ? { ok: true, token: data.name }
    : { ok: false, status: 502 };
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const body = parsed.body || {};
  const token = typeof body.token === "string"
    ? body.token.trim() : "";
  const jobId = typeof body.job_id === "string"
    ? body.job_id.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(token) ||
      !/^[0-9a-f-]{36}$/i.test(jobId)) {
    return fail(res, 400, "bad_request",
      "কলের তথ্য ঠিকমতো আসেনি।");
  }
  if (rateLimited("aicall:" + clientIp(req), 30, 60 * 60 * 1000)) {
    return fail(res, 429, "rate_limited",
      "একটু বেশি চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।");
  }

  let session, job;
  try {
    const sessions = await sbServiceGet(
      "/rest/v1/sessions?token=eq." + encodeURIComponent(token) +
      "&kind=eq.guardian" +
      "&select=madrasa_id,guardian_mobile,expires_at");
    session = Array.isArray(sessions) && sessions[0];
    if (!session ||
        new Date(session.expires_at).getTime() <= Date.now()) {
      return fail(res, 403, "unauthorized",
        "লগইন মেয়াদ শেষ। আবার লগইন করুন।");
    }
    const jobs = await sbServiceGet(
      "/rest/v1/ai_call_jobs?id=eq." + encodeURIComponent(jobId) +
      "&select=id,madrasa_id,guardian_mobile,status,ring_expires_at");
    job = Array.isArray(jobs) && jobs[0];
  } catch (e) {
    if (e && e.message === "service_role_missing") {
      return fail(res, 503, "not_configured",
        "কল এখন চালু করা যাচ্ছে না।");
    }
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }
  if (!job || job.madrasa_id !== session.madrasa_id ||
      job.guardian_mobile !== session.guardian_mobile) {
    return fail(res, 404, "not_found", "কল পাওয়া যায়নি।");
  }
  if (!["ringing", "connected"].includes(job.status) ||
      !job.ring_expires_at ||
      new Date(job.ring_expires_at).getTime() <= Date.now()) {
    return fail(res, 410, "expired",
      "কলের সময় শেষ হয়ে গেছে। পরে আবার কল যাবে।");
  }

  let ctx, instKey;
  try {
    ctx = await rpc("ai_call_context", { p_job_id: jobId });
    instKey = await loadInstitutionKey(job.madrasa_id);
  } catch {
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }
  if (!ctx || !ctx.found) {
    return fail(res, 404, "not_found", "কল পাওয়া যায়নি।");
  }
  if (!instKey) {
    return fail(res, 503, "no_institution_key",
      "প্রতিষ্ঠানের API key বসানো নেই বলে কল চালু করা যাচ্ছে না।");
  }

  try {
    const result = await mintToken(
      instKey, LIVE_MODEL, callInstruction(ctx));
    if (!result.ok) {
      return fail(res, 502, "upstream",
        result.status === 429
          ? "আজকের সীমা শেষ হয়ে থাকতে পারে। পরে আবার কল যাবে।"
          : "কল এখন চালু করা যাচ্ছে না। পরে আবার কল যাবে।");
    }
    return res.status(200).json({
      ok: true,
      token: result.token,
      model: LIVE_MODEL,
      kind: ctx.kind,
      institution_name: ctx.institution_name,
      student_name: ctx.student_name,
      maxSeconds: SESSION_MINUTES * 60,
      wsUrl:
        "wss://generativelanguage.googleapis.com/ws/google.ai." +
        "generativelanguage.v1beta.GenerativeService." +
        "BidiGenerateContentConstrained"
    });
  } catch {
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। পরে আবার কল যাবে।");
  }
};

module.exports.callInstruction = callInstruction;
module.exports.feeLines = feeLines;
