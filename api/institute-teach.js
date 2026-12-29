// সহকারী শেখানো — অ্যাডমিন চ্যাট করে করে শেখাবে (Vercel Serverless)
// শুধু প্রতিষ্ঠান অ্যাডমিন (muhtamim): token RPC-তে যাচাই হয়
// (admin_assistant_notes ডাকতে পারলেই তিনি অ্যাডমিন), শেখানো কথা
// সংরক্ষণও RPC দিয়ে, তাই অন্য ভূমিকা/প্রতিষ্ঠান এখানে ঢুকতে পারে না।
// অ্যাডমিন চ্যাটে যা শেখাবেন, মডেল তা বুঝে [[NOTE:...]] মার্কারে
// দেবে; সার্ভার মার্কার কেটে assistant_notes-এ রেখে দেবে, তারপর
// ভিজিটর-সহকারী সেভাবেই ডেলিভার করবে।

const { loadSettings, activeKeys } = require("./_settings");
const {
  rpc, cleanSlug, loadContext, dropContextCache, rateLimited,
  clientIp, cors, contextText, askGemini, historyContents,
  verifyAdminToken, madrasaIdBySlug
} = require("./_institute");

const NOTE_PROMPT =
  "\nশেখানো কথা সংরক্ষণ: অ্যাডমিন যখন কোনো তথ্য, নিয়ম বা নির্দেশ " +
  "শেখাবেন (যেমন ভর্তির তারিখ, ফি, নিয়ম-শৃঙ্খলা, কীভাবে উত্তর " +
  "দিতে হবে), তখন সেটা নিজের ভাষায় পরিষ্কার একটি বাক্য/অনুচ্ছেদে " +
  "সাজিয়ে উত্তরের একদম শেষে এই মার্কারে দাও: [[NOTE:শেখানো কথাটা]]। " +
  "একবারে একটি মার্কারই দেবে; অ্যাডমিন একসঙ্গে অনেক কিছু শেখালে " +
  "সবটা এক মার্কারের ভিতরে গুছিয়ে লিখবে। শুধু প্রশ্ন বা সাধারণ " +
  "কথা হলে মার্কার দিও না। মার্কার দিলে উত্তরে বলো কথাটা শিখে " +
  "রাখা হয়েছে এবং এখন থেকে ভিজিটরদের সেভাবেই বলা হবে। " +
  "মার্কারের কথা উত্তরে উল্লেখ করো না। অ্যাডমিনের শেখানো কথায় " +
  "কোনো শিক্ষার্থী/অভিভাবকের ব্যক্তিগত তথ্য থাকলে সেটা সংরক্ষণ " +
  "করো না; ভদ্রভাবে বলো ব্যক্তিগত তথ্য সহকারীকে শেখানো যাবে না।";

function parseNote(reply) {
  let note = null;
  const clean = reply.replace(/\[\[NOTE:([\s\S]*?)\]\]/g, (whole, body) => {
    const b = body.trim();
    if (b) note = b.slice(0, 2000);
    return "";
  }).trim();
  return { reply: clean, note };
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const { slug, token, message, history } = req.body || {};
  const clean = cleanSlug(slug);
  if (!clean || !token || typeof token !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(token) ||
      !message || typeof message !== "string" || message.length > 2000) {
    return res.status(400).json({ error: "bad_message" });
  }
  if (rateLimited("teach:" + clientIp(req), 120, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "rate_limited" });
  }

  // অ্যাডমিন যাচাই + slug বাঁধা সার্ভারেই (অডিট 2026-12-29): token যে
  // প্রতিষ্ঠানের, শুধু সেই slug-এর প্রসঙ্গ/quota-ই ব্যবহার হবে — অন্য
  // প্রতিষ্ঠানের নোট দেখা বা quota শেষ করা যাবে না। service-role env
  // না থাকলে fail-closed (503), যাচাই ছাড়া চলবে না।
  let admin;
  try {
    admin = await verifyAdminToken(token);
    if (!admin || admin.role !== "muhtamim" || !admin.madrasaId) {
      return res.status(403).json({ error: "not_admin" });
    }
    const slugMadrasaId = await madrasaIdBySlug(clean);
    if (!slugMadrasaId || slugMadrasaId !== admin.madrasaId) {
      return res.status(403).json({ error: "slug_mismatch" });
    }
  } catch (e) {
    if (e && e.message === "service_role_missing") {
      return res.status(503).json({ error: "not_configured" });
    }
    return res.status(502).json({ error: "upstream" });
  }
  // বাড়তি যাচাই: muhtamim না হলে DB RPC-ও error দেবে
  try {
    await rpc("admin_assistant_notes", { p_token: token });
  } catch {
    return res.status(403).json({ error: "not_admin" });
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

  try {
    const use = await rpc("assistant_use",
      { p_slug: clean, p_kind: "teach" });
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

  const system =
    "তুমি " + ctx.name + "-এর ওয়েবসাইট সহকারী। এখন প্রতিষ্ঠানের " +
    "অ্যাডমিন নিজে তোমার সঙ্গে চ্যাট করে তোমাকে শেখাচ্ছেন, যাতে " +
    "তুমি ভিজিটরদের ঠিকভাবে উত্তর দিতে পারো। সবসময় বাংলায়, " +
    "সম্মান দিয়ে, ছোট করে উত্তর দাও। অ্যাডমিন যা শেখাবেন মন দিয়ে " +
    "বুঝে নাও; অস্পষ্ট হলে একটি ছোট প্রশ্ন করে নিশ্চিত হও। " +
    "নিজেকে 'এআই' বলে পরিচয় দেবে না।\n" +
    "তুমি এখন যা যা জানো (ভিজিটরদের এখান থেকেই উত্তর দাও):\n" +
    contextText(ctx) + NOTE_PROMPT;
  const contents = historyContents(history, message);

  let lastStatus = 502;
  for (const key of keys) {
    try {
      const result = await askGemini(key, model, system, contents);
      if (!result.ok) { lastStatus = result.status; continue; }
      const parsed = parseNote(result.reply);
      let reply = parsed.reply ||
        "বুঝেছি। আর কিছু শেখাতে চাইলে বলুন।";
      let saved = false;
      if (parsed.note) {
        try {
          await rpc("admin_assistant_add_note", {
            p_token: token, p_body: parsed.note, p_source: "chat"
          });
          saved = true;
          dropContextCache(clean);
        } catch (e) {
          reply += "\nতবে কথাটা সংরক্ষণ করা যায়নি: " +
            (e.message || "আবার চেষ্টা করুন।");
        }
      }
      return res.status(200).json({
        reply, saved, note: saved ? parsed.note : null
      });
    } catch {
      lastStatus = 502;
    }
  }
  return res.status(502).json({ error: "upstream", status: lastStatus });
};

module.exports.parseNote = parseNote;
