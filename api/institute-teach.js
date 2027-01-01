// সহকারী শেখানো — অ্যাডমিন চ্যাট করে করে শেখাবে (Vercel Serverless)
// শুধু প্রতিষ্ঠান অ্যাডমিন (muhtamim): token RPC-তে যাচাই হয়
// (admin_assistant_notes ডাকতে পারলেই তিনি অ্যাডমিন), শেখানো কথা
// সংরক্ষণও RPC দিয়ে, তাই অন্য ভূমিকা/প্রতিষ্ঠান এখানে ঢুকতে পারে না।
// অ্যাডমিন চ্যাটে যা শেখাবেন, মডেল তা বুঝে [[NOTE:...]] মার্কারে
// দেবে; সার্ভার মার্কার কেটে assistant_notes-এ রেখে দেবে, তারপর
// ভিজিটর-সহকারী সেভাবেই ডেলিভার করবে।

const {
  TEXT_MODEL, loadInstitutionKey
} = require("./_institution_key");
const {
  rpc, cleanSlug, parseBody, badJson, loadContext, dropContextCache,
  rateLimited,
  clientIp, cors, contextText, askGemini, historyContents,
  verifyAdminToken, madrasaIdBySlug
} = require("./_institute");

// Vercel Hobby-তে serverless function সীমা ১২টি, তাই step79-এর
// institution-ai-key আলাদা function না করে
// _institution_ai_key.js helper থেকে এখান দিয়েই চালানো হয়
// (lead.js-এর একই ধাঁচ)। পুরনো ঠিকানা /api/institution-ai-key
// vercel.json rewrite দিয়ে এখানেই আসে, আচরণ হুবহু একই।
const institutionAiKey = require("./_institution_ai_key");

function fail(res, status, error, message_bn) {
  return res.status(status).json({ error, message_bn });
}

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
  const kind = String((req.query && req.query.kind) || "");
  if (kind === "ai-key") return institutionAiKey(req, res);
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const { slug, token, message, history, malformed } = parseBody(req);
  if (malformed) return badJson(res);
  const clean = cleanSlug(slug);
  if (!clean) {
    return fail(res, 400, "bad_slug",
      "প্রতিষ্ঠানের ঠিকানা (slug) ঠিকমতো আসেনি।");
  }
  if (!token || typeof token !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(token)) {
    return fail(res, 400, "bad_token",
      "Login token ঠিকমতো আসেনি। আবার login করে চেষ্টা করুন।");
  }
  if (!message || typeof message !== "string" || message.length > 2000) {
    return fail(res, 400, "bad_message",
      "বার্তা খালি অথবা ২০০০ অক্ষরের বেশি বড়।");
  }
  if (rateLimited("teach:" + clientIp(req), 120, 60 * 60 * 1000)) {
    return fail(res, 429, "rate_limited",
      "একটু বেশি চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন।");
  }

  // অ্যাডমিন যাচাই + slug বাঁধা সার্ভারেই (অডিট 2026-12-29): token যে
  // প্রতিষ্ঠানের, শুধু সেই slug-এর প্রসঙ্গ/quota-ই ব্যবহার হবে — অন্য
  // প্রতিষ্ঠানের নোট দেখা বা quota শেষ করা যাবে না। service-role env
  // না থাকলে fail-closed (503), যাচাই ছাড়া চলবে না।
  let admin;
  try {
    admin = await verifyAdminToken(token);
    if (!admin || admin.role !== "muhtamim" || !admin.madrasaId) {
      return fail(res, 403, "not_admin", "শুধু প্রতিষ্ঠানের মোহতামিম সহকারীকে শেখাতে পারবেন।");
    }
    const slugMadrasaId = await madrasaIdBySlug(clean);
    if (!slugMadrasaId || slugMadrasaId !== admin.madrasaId) {
      return fail(res, 403, "slug_mismatch", "এই login অন্য প্রতিষ্ঠানের, এই প্রতিষ্ঠানে শেখানো যাবে না।");
    }
  } catch (e) {
    if (e && e.message === "service_role_missing") {
      return fail(res, 503, "not_configured", "সহকারী এখনো চালু হয়নি, পরে চেষ্টা করুন।");
    }
    return fail(res, 502, "upstream", "এখন উত্তর দেওয়া যাচ্ছে না, আবার চেষ্টা করুন।");
  }
  // বাড়তি যাচাই: muhtamim না হলে DB RPC-ও error দেবে
  try {
    await rpc("admin_assistant_notes", { p_token: token });
  } catch {
    return fail(res, 403, "not_admin", "শুধু প্রতিষ্ঠানের মোহতামিম সহকারীকে শেখাতে পারবেন।");
  }

  let ctx;
  try {
    ctx = await loadContext(clean);
  } catch {
    return fail(res, 502, "upstream", "এখন উত্তর দেওয়া যাচ্ছে না, আবার চেষ্টা করুন।");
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
    return fail(res, 404, "not_found", "প্রতিষ্ঠান খুঁজে পাওয়া যায়নি।");
  }
  // step79: প্রতিষ্ঠানের নিজের key; না থাকলে লিখে শেখানো
  // যাবে, চ্যাটে শেখানো key বসানোর পর।
  let instKey = null;
  try {
    instKey = await loadInstitutionKey(admin.madrasaId);
  } catch {
    return fail(res, 502, "upstream", "এখন উত্তর দেওয়া যাচ্ছে না, আবার চেষ্টা করুন।");
  }
  if (!instKey) {
    return fail(res, 503, "no_institution_key",
      "আগে এই পেজ থেকে প্রতিষ্ঠানের নিজের Gemini API key বসান। " +
      "key বসালে চ্যাট করে শেখানো যাবে; ততক্ষণ উপরে লিখে শেখান।");
  }

  try {
    const use = await rpc("assistant_use",
      { p_slug: clean, p_kind: "teach" });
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
      return fail(res, 429, "daily_limit", "আজকের শেখানোর সীমা শেষ, কাল আবার চেষ্টা করুন।");
    }
  } catch {
    return fail(res, 502, "upstream", "এখন উত্তর দেওয়া যাচ্ছে না, আবার চেষ্টা করুন।");
  }

  const model = TEXT_MODEL;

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
  {
    try {
      const result = await askGemini(instKey, model, system, contents);
      if (!result.ok) {
        return res.status(502).json({
          error: "upstream", status: result.status,
          message_bn: result.status === 429
            ? "আজকের সীমা শেষ হয়ে থাকতে পারে। AI Studio-তে quota দেখুন।"
            : "এখন উত্তর দেওয়া যাচ্ছে না, আবার চেষ্টা করুন।"
        });
      }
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
  return res.status(502).json({ error: "upstream", status: lastStatus,
    message_bn: "এখন উত্তর দেওয়া যাচ্ছে না, আবার চেষ্টা করুন।" });
};

module.exports.parseNote = parseNote;
