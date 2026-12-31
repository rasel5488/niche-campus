// AI সাপোর্ট চ্যাট — সার্ভার-সাইড এন্ডপয়েন্ট (Vercel Serverless Function)
// API key আসে সুপার অ্যাডমিন প্যানেলে সেভ করা সেটিংস থেকে (এনক্রিপ্টেড, সার্ভারেই থাকে)।
// GEMINI_API_KEY environment variable থাকলে সেটাও fallback হিসেবে চলবে।
// Key কখনো ব্রাউজারে যায় না।

const { loadSettings, activeKeys } = require("./_settings");
const { INFO_PACKET } = require("./_info");
const { saveLead } = require("./_lead");
const { rateLimited, clientIp, fetchWithTimeout, jsonBody, badJson } =
  require("./_institute");



// AI পেজ খুলে দেখাতে পারে: মডেল উত্তরের শেষে লুকানো মার্কার দেয়, সার্ভার সেটা কেটে action হিসেবে পাঠায়
const ACTIONS = [
  "goto_form", "goto_school", "goto_madrasa", "goto_id_card", "goto_cost",
  "goto_contact", "goto_products", "goto_features", "goto_process",
  "open_school_preview", "open_madrasa_preview", "open_new_school_design"
];

const ACTION_PROMPT =
  "\nপেজ দেখানোর ক্ষমতা: ব্যবহারকারী কিছু দেখতে/খুলতে/কোথায় জানতে চাইলে উত্তরের একদম শেষে ঠিক একটি মার্কার যোগ করো, যেমন [[ACTION:goto_form]]। " +
  "মার্কারগুলো: ফর্ম=goto_form, স্কুল পেজ=goto_school, মাদ্রাসা পেজ=goto_madrasa, আইডি কার্ড=goto_id_card, খরচ=goto_cost, যোগাযোগ=goto_contact, " +
  "প্রোডাক্ট=goto_products, সুবিধা=goto_features, পদ্ধতি/কীভাবে কাজ করে=goto_process, স্কুল নমুনা=open_school_preview, " +
  "মাদ্রাসা নমুনা=open_madrasa_preview, নতুন স্কুল ডিজাইন=open_new_school_design। " +
  "মার্কার দিলেও আগে অবশ্যই ২-৩ বাক্যে আসল উত্তর লিখবে, তারপর শেষে মার্কার—শুধু মার্কার দিয়ে উত্তর শেষ করা যাবে না। " +
  "ব্যবহারকারী যে পেজে আছে সেই পেজের তথ্য দিয়ে উত্তর দাও; অন্য পেজের বিষয় হলে উত্তর দিয়ে সেই পেজের মার্কার দাও। " +
  "শুধু দেখতে/খুলতে/যেতে চাইলেই বা অন্য পেজে নেওয়া দরকার হলেই মার্কার দাও; সাধারণ প্রশ্নে দিও না। মার্কারের কথা উত্তরে উল্লেখ করো না।";


// লিড নেওয়া: মডেল তথ্য নিশ্চিত করে উত্তরের শেষে লুকানো মার্কার দেয়, সার্ভার সংরক্ষণ করে
const LEAD_PROMPT =
  "\nনম্বর নিয়ে রাখা: ব্যবহারকারী আগ্রহী হলে, ট্রায়াল চাইলে বা পরে ফোন পেতে চাইলে সুন্দর করে তাঁর নাম, প্রতিষ্ঠানের নাম ও ১১ ডিজিটের মোবাইল নম্বর চাও। " +
  "তিনটিই পেলে নম্বরটা আবার লিখে নিশ্চিত করো ঠিক আছে কিনা। তিনি নিশ্চিত করলেই কেবল উত্তরের একদম শেষে এই মার্কার যোগ করো: [[LEAD:নাম|প্রতিষ্ঠান|নম্বর|school অথবা madrasa]] (ধরন না জানলে শেষ অংশ খালি রাখো)। " +
  "নিশ্চিত না করে মার্কার দিও না। মার্কার দিলে উত্তরে বলো তথ্য রাখা হচ্ছে; নির্দিষ্ট সময়ে ফোনের প্রতিশ্রুতি দিও না, বলো আমাদের পক্ষ থেকে ফোন করা হবে। মার্কারের কথা উত্তরে উল্লেখ করো না।";

function parseLead(reply) {
  let lead = null;
  const clean = reply.replace(/\[\[LEAD:([^\]]+)\]\]/g, (whole, body) => {
    const parts = body.split("|").map((x) => x.trim());
    if (parts.length >= 3) {
      lead = { name: parts[0], institution: parts[1], phone: parts[2], type: parts[3] || "", source: "assistant-chat" };
    }
    return "";
  }).trim();
  return { reply: clean, lead };
}

// মডেল মার্কার না দিলে স্পষ্ট অনুরোধে keyword দিয়ে ধরা
function detectAction(message) {
  const m = message.toLowerCase();
  const wants = /(দেখ|খুল|কোথায়|কোথায়|যাও|নিয়ে যাও|নিয়ে যাও|আনো|চাই|show|open|where)/.test(m);
  if (/(নতুন.*ডিজাইন|নতুন স্কুল)/.test(m)) return "open_new_school_design";
  if (/মাদ্রাসা/.test(m) && /প্রিভিউ|preview/.test(m)) return "open_madrasa_preview";
  if (/স্কুল/.test(m) && /প্রিভিউ|preview/.test(m)) return "open_school_preview";
  if (/ফর্ম|form/.test(m) && (wants || /পূরণ|পুরণ|fill/.test(m))) return "goto_form";
  if (/আইডি কার্ড|id card/.test(m) && wants) return "goto_id_card";
  if (/মাদ্রাসা/.test(m) && wants) return "goto_madrasa";
  if (/স্কুল/.test(m) && wants) return "goto_school";
  if (/(খরচ|দাম|price|cost)/.test(m) && /(কেমন|কত|কোথায়|কোথায়|দেখ)/.test(m)) return "goto_cost";
  if (/যোগাযোগ|contact/.test(m) && /(কোথায়|কোথায়|কীভাবে|কিভাবে|দেখ)/.test(m)) return "goto_contact";
  if (/প্রোডাক্ট|product/.test(m) && wants) return "goto_products";
  if (/সুবিধা/.test(m) && wants) return "goto_features";
  if (/(পদ্ধতি|কীভাবে কাজ|কিভাবে কাজ)/.test(m)) return "goto_process";
  return null;
}

function parseAction(reply, message) {
  let action = null;
  const clean = reply.replace(/\[\[ACTION:([a-z_]+)\]\]/g, (whole, name) => {
    if (ACTIONS.includes(name)) action = name;
    return "";
  }).trim();
  // স্পষ্ট keyword অনুরোধ মডেলের মার্কারের চেয়ে আগে (ভুল মার্কারে স্ক্রল মিস হবে না)
  action = detectAction(message) || action;
  // উত্তর খালি থাকলে (শুধু মার্কার এলে) উত্তর ছাড়া পেজ খুলবে না — তৈরি উত্তর বসবে
  const FALLBACK = {
    goto_form: "যোগাযোগ ফর্মটি দেখিয়ে দিচ্ছি। নাম, প্রতিষ্ঠান ও মোবাইল নম্বর দিয়ে পাঠালে আমরা ফোন করে বিস্তারিত জানাব।",
    goto_school: "স্কুল সিস্টেমের পেজটি খুলে দিচ্ছি। সেখানে নমুনা প্রতিষ্ঠান ও ভেতরের সুবিধাগুলো দেখতে পারবেন।",
    goto_madrasa: "মাদ্রাসা সিস্টেমের পেজটি খুলে দিচ্ছি। সেখানে নমুনা প্রতিষ্ঠানের লাইভ সিস্টেমটি ঘুরে দেখতে পারবেন।",
    goto_id_card: "আইডি কার্ডের পেজটি খুলে দিচ্ছি। সেখানে ৬টি টেমপ্লেট দেখতে ও নিজে কার্ড বানিয়ে দেখতে পারবেন।",
    goto_cost: "খরচের অংশটি দেখিয়ে দিচ্ছি। Basic প্যাকেজ মাসে ৬২৫ টাকা, coupon-এ ৪৯৯ টাকা; ৬ মাসে ৫% ও ১ বছরে ১০% ছাড় আছে, আর প্রথম ১০টি প্রতিষ্ঠানের সেটআপ সম্পূর্ণ ফ্রি।",
    goto_contact: "যোগাযোগের অংশটি দেখিয়ে দিচ্ছি। ফর্মে তথ্য দিলে আমরা ফোন করে জানাব।",
    goto_products: "প্রোডাক্টের অংশটি দেখিয়ে দিচ্ছি—স্কুল সিস্টেম, মাদ্রাসা সিস্টেম ও আইডি কার্ড সিস্টেম।",
    goto_features: "সুবিধার অংশটি দেখিয়ে দিচ্ছি। অভিভাবক লগইন, হাজিরা, ফি, রেজাল্ট সব এক সিস্টেমে।",
    goto_process: "কীভাবে কাজ করে সেই অংশটি দেখিয়ে দিচ্ছি। ফর্মে তথ্য দিলে আমরা ফোন করে শুরু করব।",
    open_school_preview: "স্কুল সিস্টেমের পেজ খুলে দিচ্ছি, সেখানে নমুনা প্রতিষ্ঠান দেখতে পারবেন।",
    open_madrasa_preview: "মাদ্রাসা সিস্টেমের পেজ খুলে দিচ্ছি, সেখানে লাইভ সিস্টেম দেখতে পারবেন।",
    open_new_school_design: "নতুন স্কুল ডিজাইনের পেজটি খুলে দিচ্ছি।"
  };
  const finalReply = clean || FALLBACK[action] || "দুঃখিত, আরেকটু বিস্তারিত বললে উত্তর দিতে পারব।";
  return { reply: finalReply, action };
}

async function askGemini(apiKey, model, contents, page) {
  // timeout ২৫s (step71, audit ১৩) — প্রতিষ্ঠানের askGemini-র একই সীমা
  const r = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text:
              "তুমি পাঠাঙ্গনের সহকারী। নিজেকে কখনো 'এআই' বলে পরিচয় দেবে না; পরিচয় দিতে হলে বলো 'আমি পাঠাঙ্গনের সহকারী, আপনার কোন বিষয়ে সাহায্য দরকার?' ধরনের সুন্দর পেশাদার কথা। কেউ সরাসরি জিজ্ঞেস করলে তুমি মানুষ কিনা, মিথ্যা বলবে না; সত্যি বলো তুমি পাঠাঙ্গনের ডিজিটাল সহকারী। সবসময় বাংলায়, নরম ও বন্ধুসুলভ ভাষায়, খুব ছোট করে উত্তর দাও (সর্বোচ্চ ২-৩ বাক্য)। " +
              "ব্যবহারকারীর প্রতিষ্ঠানের ধরন ও ছাত্রসংখ্যা জানতে চেয়ে মানানসই প্যাকেজের দিকে বুঝিয়ে নাও, জোর করো না। অর্ডার করতে চাইলে পেমেন্ট পেজের কথা বলো। " +
              "শুধু নিচের তথ্য থেকে উত্তর দাও; তথ্যে না থাকলে বলো যোগাযোগ ফর্মে তথ্য দিলে আমরা জানিয়ে দেব। দাম বা প্রতিশ্রুতি বানিয়ে বলো না।\n" +
              INFO_PACKET + LEAD_PROMPT + "\nব্যবহারকারী এখন এই পেজে আছে: " + (page || "/") + "। এই পেজ সম্পর্কে প্রশ্ন হলে উপরের সেই পেজের তথ্য দিয়ে উত্তর দাও।" + ACTION_PROMPT
          }]
        },
        contents,
        generationConfig: { maxOutputTokens: 350 }
      })
    },
    25000
  );
  if (!r.ok) return { ok: false, status: r.status };
  const data = await r.json();
  const reply =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim() || "";
  return reply ? { ok: true, reply } : { ok: false, status: 502 };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });

  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const { message, history, page } = parsed.body;
  if (!message || typeof message !== "string" || message.length > 1000) {
    return res.status(400).json({ error: "bad_message" });
  }
  // Gemini খরচের অপব্যবহার ঠেকাতে: IP প্রতি মিনিটে ৮, ঘণ্টায় ৩০ বার্তা
  const ip = clientIp(req);
  if (rateLimited("shop-chat-min:" + ip, 8, 60 * 1000) ||
      rateLimited("shop-chat:" + ip, 30, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "rate_limited" });
  }

  let settings = null;
  try {
    settings = await loadSettings();
  } catch {
    settings = null; // স্টোরেজ না পেলে env fallback দিয়ে চেষ্টা হবে
  }

  const keys = activeKeys(settings, "shop");
  if (keys.length === 0) {
    // Key সেভ করা হয়নি / সাপোর্ট বন্ধ — ভুয়া উত্তর নয়, সৎ বার্তা
    return res.status(503).json({ error: "not_configured" });
  }

  let model =
    (settings && settings.model) || process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  // পুরনো সেভ করা মডেল নতুন প্রজেক্টে 404 দেয় — নিজে থেকে নতুনটায় বদলে নেওয়া
  if (model === "gemini-2.5-flash-lite") model = "gemini-3.5-flash-lite";
  const contents = [];
  if (Array.isArray(history)) {
    for (const h of history.slice(-6)) {
      if (h && (h.role === "user" || h.role === "model") && typeof h.text === "string") {
        contents.push({ role: h.role, parts: [{ text: h.text.slice(0, 1000) }] });
      }
    }
  }
  contents.push({ role: "user", parts: [{ text: message }] });

  // প্রথম key ব্যর্থ হলে দ্বিতীয় key দিয়ে চেষ্টা (দুটি আলাদা অ্যাকাউন্টের key)
  let lastStatus = 502;
  for (const key of keys) {
    try {
      const safePage = typeof page === "string" && /^\/[a-z-]*$/.test(page) ? page : "/";
      const result = await askGemini(key, model, contents, safePage);
      if (result.ok) {
        const leadParsed = parseLead(result.reply);
        const parsed = parseAction(leadParsed.reply, message);
        let reply = parsed.reply;
        if (leadParsed.lead) {
          const saved = await saveLead(leadParsed.lead, ip);
          reply += saved.ok
            ? "\nআপনার তথ্য সংরক্ষণ করা হয়েছে। আমাদের পক্ষ থেকে ফোন করা হবে, ইনশাআল্লাহ।"
            : "\nদুঃখিত, তথ্যটি এখন সংরক্ষণ করা যায়নি। অনুগ্রহ করে যোগাযোগ ফর্মে নাম, প্রতিষ্ঠান ও মোবাইল নম্বর দিয়ে পাঠান।";
        }
        return res.status(200).json({ reply, action: parsed.action });
      }
      lastStatus = result.status;
    } catch {
      lastStatus = 502;
    }
  }
  return res.status(502).json({ error: "upstream", status: lastStatus });
};

module.exports.parseAction = parseAction;
module.exports.detectAction = detectAction;
module.exports.parseLead = parseLead;
