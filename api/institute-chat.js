// প্রতিষ্ঠানের ওয়েবসাইটের সহকারী — টেক্সট চ্যাট (Vercel Serverless)
// ভূমিকা জায়গা অনুযায়ী: এখানে সহকারী ওই প্রতিষ্ঠানেরই সহকারী,
// তথ্য শুধু ওই প্রতিষ্ঠানের (assistant_context RPC, slug দিয়ে)।
// Key দোকানের মতোই সুপার অ্যাডমিন সেটিংস / env থেকে, ব্রাউজারে যায় না।

const { loadSettings, activeKeys } = require("./_settings");
const {
  rpc, cleanSlug, loadContext, rateLimited, clientIp, cors,
  visitorInstruction, askGemini, historyContents
} = require("./_institute");

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const { slug, message, history } = req.body || {};
  const clean = cleanSlug(slug);
  if (!clean || !message || typeof message !== "string" ||
      message.length > 1000) {
    return res.status(400).json({ error: "bad_message" });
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
  if (!ctx || !ctx.found || !ctx.active) {
    return res.status(404).json({ error: "not_found" });
  }

  let settings = null;
  try { settings = await loadSettings(); } catch { settings = null; }
  const keys = activeKeys(settings, "institute");
  if (keys.length === 0) {
    return res.status(503).json({ error: "not_configured" });
  }

  // খরচের দৈনিক সীমা (প্রতিষ্ঠানপ্রতি) — ছাড়ালে আজ আর নয়
  try {
    const use = await rpc("assistant_use",
      { p_slug: clean, p_kind: "chat" });
    if (!use || !use.ok) {
      return res.status(429).json({ error: "daily_limit" });
    }
  } catch {
    return res.status(502).json({ error: "upstream" });
  }

  let model =
    (settings && settings.model) || process.env.GEMINI_MODEL ||
    "gemini-3.5-flash-lite";
  if (model === "gemini-2.5-flash-lite") model = "gemini-3.5-flash-lite";
  const contents = historyContents(history, message);
  const system = visitorInstruction(ctx, false);

  let lastStatus = 502;
  for (const key of keys) {
    try {
      const result = await askGemini(key, model, system, contents);
      if (result.ok) return res.status(200).json({ reply: result.reply });
      lastStatus = result.status;
    } catch {
      lastStatus = 502;
    }
  }
  return res.status(502).json({ error: "upstream", status: lastStatus });
};
