// প্রতিষ্ঠানের ওয়েবসাইটের সহকারী — ভয়েস ephemeral token
// দোকানের voice-token.js-এর একই ধাঁচ: আসল API key ব্রাউজারে যায়
// না, একবারের স্বল্পমেয়াদি token-এর ভিতরে মডেল, ওই প্রতিষ্ঠানের
// তথ্যসহ system instruction ও tool বাঁধা থাকে।

const {
  LIVE_MODEL, NO_KEY_MESSAGE, loadInstitutionKeyBySlug
} = require("./_institution_key");
const {
  rpc, cleanSlug, loadContext, rateLimited, clientIp, cors,
  jsonBody, badJson,
  visitorInstruction, fetchWithTimeout
} = require("./_institute");

// Vercel Hobby-তে serverless function সীমা ১২টি, তাই step79-এর
// ai-call-token ও guardian-assistant-token আলাদা function না করে
// _ai_call_token.js/_guardian_assistant_token.js helper থেকে এখান
// দিয়েই চালানো হয় (lead.js-এর একই ধাঁচ)। পুরনো ঠিকানা
// /api/ai-call-token ও /api/guardian-assistant-token vercel.json
// rewrite দিয়ে এখানেই আসে, আচরণ হুবহু একই।
const aiCallToken = require("./_ai_call_token");
const guardianAssistantToken = require("./_guardian_assistant_token");

const SESSION_MINUTES = 5;

const TOOLS = [{
  functionDeclarations: [
    {
      name: "open_admission_page",
      description: "ব্যবহারকারী ভর্তি হতে/আবেদন করতে চাইলে ওয়েবসাইটের ভর্তি পেজ খুলে দেয়।",
      parameters: { type: "object", properties: {} }
    },
    {
      name: "end_call",
      description: "কথা শেষ হলে বা ব্যবহারকারী বিদায় নিলে কল শেষ করে। ডাকার আগে অবশ্যই মুখে পুরো বিদায়ের কথা বলে শেষ করতে হবে।",
      parameters: {
        type: "object",
        properties: {
          reason: {
            type: "string",
            enum: ["finished", "goodbye", "declined"],
            description: "কল শেষের কারণ"
          }
        }
      }
    }
  ]
}];

async function mintToken(apiKey, model, instruction) {
  const now = Date.now();
  // timeout ১০s (step71, audit ১৩) — quota খরচের পর mint ঝুলবে না
  const r = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + SESSION_MINUTES * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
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
                  voiceName: process.env.GEMINI_LIVE_VOICE || "Kore"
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
  const kind = String((req.query && req.query.kind) || "");
  if (kind === "ai-call") return aiCallToken(req, res);
  if (kind === "guardian-assistant")
    return guardianAssistantToken(req, res);
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const clean = cleanSlug(parsed.body.slug);
  if (!clean) return res.status(400).json({ error: "bad_slug" });
  // এক IP থেকে ঘণ্টায় ৬ বার ভয়েস শুরু (দোকানের মতোই)
  if (rateLimited("voice:" + clientIp(req), 6, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "rate_limited" });
  }

  let ctx;
  try {
    ctx = await loadContext(clean);
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
  // step71: payment_pending/trial শেষ হলে সহকারী বন্ধ —
  // Gemini token বানানো হবে না, বন্ধ-বার্তাই ফিরবে।
  if (ctx && ctx.found && !ctx.active &&
      (ctx.code === "payment_pending" ||
       ctx.code === "trial_expired")) {
    return res.status(403).json({
      error: ctx.code, code: ctx.code,
      payment_pending: ctx.code === "payment_pending",
      message_bn: ctx.message_bn ||
        "এই প্রতিষ্ঠানের সহকারী এখন বন্ধ আছে।"
    });
  }
  if (!ctx || !ctx.found || !ctx.active) {
    return res.status(404).json({ error: "not_found" });
  }

  // step79: প্রতিষ্ঠানের নিজের key; না থাকলে সৎ বার্তা।
  // কল শেষের জানান: session ছেড়ে দেওয়া (uuid-ই প্রমাণ)
  if (parsed.body.action === "end") {
    const sid = String(parsed.body.session_id || "").trim();
    if (/^[0-9a-f-]{36}$/i.test(sid)) {
      await rpc("assistant_inbound_release",
        { p_session: sid, p_feedback: "" }).catch(() => {});
    }
    return res.status(200).json({ ok: true });
  }
  let instKey = null;
  let madrasaId = null;
  try {
    const loaded = await loadInstitutionKeyBySlug(clean);
    instKey = loaded.key;
    madrasaId = loaded.madrasaId;
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
  if (!instKey) {
    return res.status(503).json({
      error: "no_institution_key", message_bn: NO_KEY_MESSAGE
    });
  }

  // খরচের দৈনিক সীমা (প্রতিষ্ঠানপ্রতি ভয়েস কল)
  try {
    const use = await rpc("assistant_use",
      { p_slug: clean, p_kind: "voice" });
    if (!use || !use.ok) {
      // step71: ok=false হলে (payment_pending/trial_expired
      // সহ) এখানেই থামা — Gemini token বানানো হবে না।
      const code = use && (use.code || use.error);
      if (code === "payment_pending" || code === "trial_expired") {
        return res.status(403).json({
          error: code, code,
          payment_pending: code === "payment_pending",
          message_bn: use.message_bn ||
            "এই প্রতিষ্ঠানের সহকারী এখন বন্ধ আছে।"
        });
      }
      return res.status(429).json({ error: "daily_limit" });
    }
  } catch {
    return res.status(502).json({ error: "upstream" });
  }

  // একসঙ্গে সীমিত inbound কল (প্রতিষ্ঠানপ্রতি ৩); বেশি হলে
  // ভদ্র অপেক্ষার বার্তা। session মেয়াদে নিজে থেকেও ছাড়ে।
  let sessionId = null;
  try {
    const acq = await rpc("assistant_inbound_acquire", {
      p_madrasa: madrasaId, p_mobile: "", p_limit: 3
    });
    if (!acq || !acq.ok) {
      return res.status(429).json({
        error: "busy",
        message_bn: "সহকারী এখন অন্য কারো সঙ্গে কথা বলছেন। " +
          "একটু অপেক্ষা করে আবার কল করুন।"
      });
    }
    sessionId = acq.session_id;
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
  const model = LIVE_MODEL;
  const instruction = visitorInstruction(ctx, true);
  try {
    const result = await mintToken(instKey, model, instruction);
    if (result.ok) {
      return res.status(200).json({
        token: result.token,
        session_id: sessionId,
        model,
        name: ctx.name,
        maxSeconds: SESSION_MINUTES * 60,
        wsUrl:
          "wss://generativelanguage.googleapis.com/ws/google.ai." +
          "generativelanguage.v1beta.GenerativeService." +
          "BidiGenerateContentConstrained"
      });
    }
    await rpc("assistant_inbound_release",
      { p_session: sessionId, p_feedback: "" }).catch(() => {});
    return res.status(502).json({
      error: "upstream", status: result.status,
      message_bn: result.status === 429
        ? "আজকের সীমা শেষ হয়ে থাকতে পারে। প্রতিষ্ঠানের " +
          "AI Studio-তে quota দেখুন।"
        : "ভয়েস এখন চালু করা যাচ্ছে না।"
    });
  } catch {
    await rpc("assistant_inbound_release",
      { p_session: sessionId, p_feedback: "" }).catch(() => {});
    return res.status(502).json({ error: "upstream" });
  }
};
