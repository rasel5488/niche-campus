// অভিভাবক নিজে সহকারীকে কল করলে (inbound, step79)
// app/নিজের লগইন-করা প্যানেল থেকে কল = চেনা অভিভাবক: সহকারী
// তাঁর সন্তানের হাজিরা/বেতনের হিসাব জানে, সুন্দর ব্যবহারে
// কথা বলে, মতামত শোনে। প্রতিষ্ঠানের নিজের key-তেই চলে,
// shared key fallback নেই। একসঙ্গে সীমিত কল (৩), বেশি হলে
// ভদ্রভাবে অপেক্ষা করতে বলা হয়।
//
// POST { token }            → ephemeral token + session_id
// POST { token, action:"end", session_id, feedback }
//                           → session শেষ + মতামত সেভ

const {
  jsonBody, badJson, cors, rateLimited, clientIp, rpc,
  fetchWithTimeout, loadContext, contextText
} = require("./_institute");
const {
  LIVE_MODEL, NO_KEY_MESSAGE, loadInstitutionKey
} = require("./_institution_key");

const SESSION_MINUTES = 5;
const INBOUND_LIMIT = 3;

const TOOLS = [{
  functionDeclarations: [
    {
      name: "save_feedback",
      description:
        "অভিভাবকের মতামত, অভিযোগ বা জানানো কথা সংরক্ষণ করে। " +
        "কথা শেষ হওয়ার আগে মতামত থাকলে একবার ডাকবে।",
      parameters: {
        type: "object",
        properties: {
          feedback: { type: "string",
            description: "অভিভাবকের মতামত/অভিযোগ/কথা" }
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
          reason: { type: "string",
            enum: ["finished", "goodbye", "declined"] }
        }
      }
    }
  ]
}];

function feeText(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const paid = list.filter((r) => r.status === "paid")
    .map((r) => r.month_label);
  const due = list.filter((r) => Number(r.due_amount) > 0)
    .map((r) => r.month_label + " (" +
      Math.round(Number(r.due_amount)) + " টাকা বাকি" +
      (r.status === "partial" ? ", আংশিক দেওয়া" : "") + ")");
  return { paid, due };
}

function guardianInstruction(ctx, instCtx) {
  const school = ctx.institution_type === "school";
  const classWord = school ? "শ্রেণি" : "জামাত";
  const children = (ctx.children || []).map((c) => {
    const f = feeText(c.monthly_fees);
    const todayBn = { present: "আজ উপস্থিত",
      absent: "আজ অনুপস্থিত", leave: "আজ ছুটিতে",
      not_marked: "আজ এখনো হাজিরা হয়নি" }[c.today_status];
    return "- " + c.name +
      (c.class_name ? " (" + classWord + ": " + c.class_name +
        (c.roll_no ? ", রোল " + c.roll_no : "") + ")" : "") +
      (todayBn ? "। " + todayBn : "") +
      (c.month_present !== null && c.month_present !== undefined
        ? "। এই মাসে উপস্থিত " + c.month_present +
          " দিন, অনুপস্থিত " + (c.month_absent || 0) + " দিন"
        : "") +
      (f.paid.length ? "। বেতন দেওয়া হয়েছে: " +
        f.paid.join(", ") : "") +
      (f.due.length ? "। বেতন বাকি: " + f.due.join(", ")
        : "। বেতন বাকি নেই") + "।";
  }).join("\n");
  const notes = Array.isArray(ctx.notes) && ctx.notes.length
    ? "\nপ্রতিষ্ঠান কর্তৃপক্ষের শেখানো কথা (মানবে):\n" +
      ctx.notes.slice(0, 20).map((n, i) =>
        (i + 1) + ". " + String(n).slice(0, 500)).join("\n")
    : "";
  return (
    "তুমি " + ctx.institution_name + "-এর সহকারী। একজন " +
    "অভিভাবক নিজে তোমাকে কল করেছেন — তিনি এই প্রতিষ্ঠানেরই " +
    "অভিভাবক, তাঁর সঙ্গে অভিভাবকের মতোই সুন্দর ব্যবহারে " +
    "কথা বলবে। নিজেকে কখনো 'এআই' বলে পরিচয় দেবে না; " +
    "পরিচয় শুধু " + ctx.institution_name + "-এর সহকারী। " +
    "কেউ সরাসরি জিজ্ঞেস করলে তুমি মানুষ কিনা, মিথ্যা বলবে " +
    "না; বলো তুমি প্রতিষ্ঠানের ডিজিটাল সহকারী।\n" +
    "কল ধরেই প্রথমে 'আসসালামু আলাইকুম' বলে সালাম দাও, " +
    "পরিচয় দাও, তারপর জিজ্ঞেস করো কোন বিষয়ে সাহায্য " +
    "দরকার। জেরা করার মতো প্রশ্ন করবে না। সবসময় বাংলায়, " +
    "সম্মান দিয়ে 'আপনি' করে, ছোট ছোট বাক্যে, নরম সুরে।\n" +
    "ব্যবহার: খুব সুন্দর ব্যবহার করবে। অভিভাবক রাগ দেখালে " +
    "শান্ত থাকবে, তর্ক করবে না, দুঃখ প্রকাশ করে মন দিয়ে " +
    "শুনবে। প্রশ্ন করলে ধৈর্য ধরে বুঝিয়ে বলবে। মতামত/" +
    "অভিযোগ থাকলে শুনে save_feedback tool দিয়ে রেখে " +
    "বলবে কর্তৃপক্ষকে জানানো হবে।\n" +
    "তাঁর সন্তানদের তথ্য (শুধু এগুলোই জানো, অন্য কোনো " +
    "শিক্ষার্থীর তথ্য বলবে না):\n" +
    (children || "- তথ্য পাওয়া যায়নি।") + "\n" +
    "প্রতিষ্ঠান সম্পর্কে সাধারণ প্রশ্নে নিচের তথ্যভাণ্ডার " +
    "থেকে উত্তর দাও। তথ্যে নেই এমন কিছু বানিয়ে বলবে না; " +
    "না জানলে বলো অফিসে যোগাযোগ করলে জানা যাবে।\n" +
    "কথা শেষ হলে মতামত থাকলে আগে save_feedback ডাকো, " +
    "তারপর ধন্যবাদ জানিয়ে 'আসসালামু আলাইকুম' বলে বিদায় " +
    "নাও, তারপর end_call tool ডাকো। মাঝপথে হঠাৎ কল " +
    "কাটবে না।" + notes +
    (instCtx ? "\nতথ্যভাণ্ডার:\n" + contextText(instCtx) : "")
  );
}

async function mintToken(apiKey, model, instruction) {
  const now = Date.now();
  const r = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
    {
      method: "POST",
      headers: { "Content-Type": "application/json",
        "x-goog-api-key": apiKey },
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
            speechConfig: { voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: process.env.GEMINI_LIVE_VOICE || "Kore"
              } } }
          },
          systemInstruction: { parts: [{ text: instruction }] },
          tools: TOOLS,
          inputAudioTranscription: {},
          outputAudioTranscription: {}
        }
      })
    }, 10000);
  if (!r.ok) return { ok: false, status: r.status };
  const data = await r.json();
  return data && data.name
    ? { ok: true, token: data.name }
    : { ok: false, status: 502 };
}

function fail(res, status, error, message_bn) {
  return res.status(status).json({ ok: false, error, message_bn });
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
  if (!/^[0-9a-f-]{36}$/i.test(token)) {
    return fail(res, 400, "bad_request",
      "লগইন তথ্য ঠিকমতো আসেনি।");
  }

  // কল শেষ: session ছাড়া + মতামত সেভ (token যাচাই context দিয়ে)
  if (body.action === "end") {
    const sessionId = typeof body.session_id === "string"
      ? body.session_id.trim() : "";
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
      return fail(res, 400, "bad_request", "কলের তথ্য আসেনি।");
    }
    try {
      const ctx = await rpc("guardian_assistant_context",
        { p_token: token });
      if (!ctx || !ctx.found) {
        return fail(res, 403, "unauthorized",
          "লগইন মেয়াদ শেষ। আবার লগইন করুন।");
      }
      await rpc("assistant_inbound_release", {
        p_session: sessionId,
        p_feedback: String(body.feedback || "").slice(0, 1000)
      });
    } catch {
      return fail(res, 502, "upstream", "কল শেষ করা যায়নি।");
    }
    return res.status(200).json({ ok: true });
  }

  if (rateLimited("ginbound:" + clientIp(req), 20, 60 * 60 * 1000)) {
    return fail(res, 429, "rate_limited",
      "একটু বেশি চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।");
  }

  let ctx;
  try {
    ctx = await rpc("guardian_assistant_context",
      { p_token: token });
  } catch {
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }
  if (!ctx || !ctx.found) {
    return fail(res, 403,
      ctx && ctx.code === "payment_pending"
        ? "payment_pending" : "unauthorized",
      ctx && ctx.code === "payment_pending"
        ? "প্রতিষ্ঠানের পেমেন্ট সম্পন্ন হয়নি বলে সহকারী এখন বন্ধ আছে।"
        : "লগইন মেয়াদ শেষ। আবার লগইন করুন।");
  }

  let instKey;
  try {
    instKey = await loadInstitutionKey(ctx.madrasa_id);
  } catch {
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }
  if (!instKey) {
    return fail(res, 503, "no_institution_key", NO_KEY_MESSAGE);
  }

  // দৈনিক সীমা (প্রতিষ্ঠানপ্রতি ভয়েস)
  try {
    const use = await rpc("assistant_use",
      { p_slug: ctx.slug, p_kind: "voice" });
    if (!use || !use.ok) {
      return fail(res, 429, "daily_limit",
        "আজকের সহকারী কলের সীমা শেষ। কাল আবার চেষ্টা করুন, " +
        "বা অফিসে যোগাযোগ করুন।");
    }
  } catch {
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }

  // একসঙ্গে সীমিত কল; বেশি হলে ভদ্র অপেক্ষা
  let sessionId = null;
  try {
    const acq = await rpc("assistant_inbound_acquire", {
      p_madrasa: ctx.madrasa_id,
      p_mobile: ctx.guardian_mobile || "",
      p_limit: INBOUND_LIMIT
    });
    if (!acq || !acq.ok) {
      return fail(res, 429, "busy",
        "সহকারী এখন অন্য অভিভাবকের সঙ্গে কথা বলছেন। " +
        "একটু অপেক্ষা করে আবার কল করুন।");
    }
    sessionId = acq.session_id;
  } catch {
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }

  let instCtx = null;
  try { instCtx = await loadContext(ctx.slug); } catch (_) {}
  if (instCtx && !instCtx.active) instCtx = null;

  try {
    const result = await mintToken(instKey, LIVE_MODEL,
      guardianInstruction(ctx, instCtx));
    if (!result.ok) {
      await rpc("assistant_inbound_release",
        { p_session: sessionId, p_feedback: "" }).catch(() => {});
      return fail(res, 502, "upstream",
        result.status === 429
          ? "আজকের সীমা শেষ হয়ে থাকতে পারে। পরে আবার চেষ্টা করুন।"
          : "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
    }
    return res.status(200).json({
      ok: true,
      token: result.token,
      session_id: sessionId,
      model: LIVE_MODEL,
      institution_name: ctx.institution_name,
      maxSeconds: SESSION_MINUTES * 60,
      wsUrl:
        "wss://generativelanguage.googleapis.com/ws/google.ai." +
        "generativelanguage.v1beta.GenerativeService." +
        "BidiGenerateContentConstrained"
    });
  } catch {
    await rpc("assistant_inbound_release",
      { p_session: sessionId, p_feedback: "" }).catch(() => {});
    return fail(res, 502, "upstream",
      "কল এখন চালু করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }
};

module.exports.guardianInstruction = guardianInstruction;
module.exports.feeText = feeText;
