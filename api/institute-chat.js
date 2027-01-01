// প্রতিষ্ঠানের ওয়েবসাইটের সহকারী — টেক্সট চ্যাট (Vercel Serverless)
// ভূমিকা জায়গা অনুযায়ী: এখানে সহকারী ওই প্রতিষ্ঠানেরই সহকারী,
// তথ্য শুধু ওই প্রতিষ্ঠানের (assistant_context RPC, slug দিয়ে)।
// step79: key প্রতিষ্ঠানের নিজের (অ্যাডমিন প্যানেল থেকে বসানো,
// এনক্রিপ্ট করা); ব্রাউজারে যায় না, shared fallback নেই।

const {
  TEXT_MODEL, NO_KEY_MESSAGE, loadInstitutionKeyBySlug
} = require("./_institution_key");
const {
  rpc, cleanSlug, parseBody, badJson, loadContext, rateLimited,
  clientIp, cors,
  visitorInstruction, askGemini, historyContents
} = require("./_institute");

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const { slug, message, history, malformed } = parseBody(req);
  if (malformed) return badJson(res);
  const clean = cleanSlug(slug);
  if (!clean) {
    return res.status(400).json({ error: "bad_slug",
      message_bn: "প্রতিষ্ঠানের ঠিকানা (slug) ঠিকমতো আসেনি।" });
  }
  if (!message || typeof message !== "string" || message.length > 1000) {
    return res.status(400).json({ error: "bad_message",
      message_bn: "বার্তা খালি অথবা ১০০০ অক্ষরের বেশি বড়।" });
  }
  // এক IP থেকে ঘণ্টায় ৬০ বার্তা (প্রতিষ্ঠানপ্রতি দৈনিক সীমা DB-তে)
  if (rateLimited("chat:" + clientIp(req), 60, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "rate_limited" });
  }

  let ctx;
  try {
    ctx = await loadContext(clean);
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
  // step71: payment_pending/trial শেষ হলে সহকারী বন্ধ —
  // Gemini ডাকা হবে না, বন্ধ-বার্তাই ফিরবে।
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
  // step79: প্রতিষ্ঠানের নিজের key; না থাকলে সৎ বার্তা,
  // PathAngon-এর shared key দিয়ে চলবে না।
  let instKey = null;
  try {
    instKey = (await loadInstitutionKeyBySlug(clean)).key;
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
  if (!instKey) {
    return res.status(503).json({
      error: "no_institution_key", message_bn: NO_KEY_MESSAGE
    });
  }

  // খরচের দৈনিক সীমা (প্রতিষ্ঠানপ্রতি) — ছাড়ালে আজ আর নয়
  try {
    const use = await rpc("assistant_use",
      { p_slug: clean, p_kind: "chat" });
    if (!use || !use.ok) {
      // step71: ok=false হলে (payment_pending/trial_expired
      // সহ) এখানেই থামা — নিচে Gemini ডাকা হবে না।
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

  const model = TEXT_MODEL;
  const contents = historyContents(history, message);
  const system = visitorInstruction(ctx, false);

  try {
    const result = await askGemini(instKey, model, system, contents);
    if (result.ok) return res.status(200).json({ reply: result.reply });
    return res.status(502).json({
      error: "upstream", status: result.status,
      message_bn: result.status === 429
        ? "আজকের সীমা শেষ হয়ে থাকতে পারে। প্রতিষ্ঠানের " +
          "AI Studio-তে quota দেখুন।"
        : "এখন উত্তর দেওয়া যাচ্ছে না।"
    });
  } catch {
    return res.status(502).json({ error: "upstream" });
  }
};
