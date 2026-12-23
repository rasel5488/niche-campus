// AI সাপোর্ট চ্যাট — সার্ভার-সাইড এন্ডপয়েন্ট (Vercel Serverless Function)
// API key আসে সুপার অ্যাডমিন প্যানেলে সেভ করা সেটিংস থেকে (এনক্রিপ্টেড, সার্ভারেই থাকে)।
// GEMINI_API_KEY environment variable থাকলে সেটাও fallback হিসেবে চলবে।
// Key কখনো ব্রাউজারে যায় না।

const { loadSettings, activeKeys } = require("./_settings");

const INFO_PACKET = `
কোম্পানি: পাঠাঙ্গন (PathAngon)। বাংলাদেশের স্কুল ও মাদ্রাসার জন্য ওয়েবসাইট ও ম্যানেজমেন্ট সিস্টেম তৈরি ও পরিচালনা করে।
সার্ভিসসমূহ:
১) স্কুল সিস্টেম: প্রতিষ্ঠানের নিজস্ব ওয়েবসাইট, অভিভাবক লগইন (হাজিরা, ফি, রেজাল্ট, রুটিন দেখা), প্রতিষ্ঠান অ্যাডমিন প্যানেল (ভর্তি, নোটিশ, রেজাল্ট, ফি, হাজিরা, হিসাব-নিকাশ, SMS), সুপার অ্যাডমিন।
২) মাদ্রাসা সিস্টেম: মাদ্রাসার উপযোগী একই ধরনের ওয়েবসাইট ও ম্যানেজমেন্ট সিস্টেম।
৩) ছাত্র আইডি কার্ড: সিস্টেমের তথ্য থেকে স্বয়ংক্রিয়ভাবে আইডি কার্ড তৈরি ও ছাপানো।
৪) এআই সাপোর্ট: ওয়েবসাইটে টেক্সট চ্যাটে প্রশ্নের উত্তর; ভয়েস সাপোর্ট পরে পেইড সুবিধা হিসেবে আসছে।
মডেল: হোস্টিং ও ব্যাকএন্ড কোম্পানির নিয়ন্ত্রণে থাকে, প্রতিষ্ঠান লগইন করে ব্যবহার করে, বার্ষিক সাবস্ক্রিপশন।
দাম: প্যাকেজ ও ছাত্রসংখ্যা অনুযায়ী নির্ধারিত হয়; সঠিক দাম জানতে যোগাযোগ ফর্মে তথ্য দিতে বলুন।

পেজ অনুযায়ী তথ্য (সাইটে যা লেখা আছে):
[হোমপেজ /] তিনটি প্রোডাক্ট: স্কুল সিস্টেম, মাদ্রাসা সিস্টেম, আইডি কার্ড সিস্টেম (৬টি টেমপ্লেট)। সুবিধা: অভিভাবক লগইন (সন্তানের হাজিরা, ফি, রেজাল্ট, রুটিন মোবাইলে), প্রতিষ্ঠান অ্যাডমিন প্যানেল (ভর্তি, নোটিশ, রেজাল্ট, ফি, হাজিরা এক প্যানেলে), হাজিরা ও অনুপস্থিতিতে অভিভাবককে জানানো, ফি সংগ্রহ/বকেয়া/আয়-ব্যয়/শিক্ষক বেতন হিসাব, রেজাল্ট প্রকাশ ও ক্লাস রুটিন, SMS নোটিফিকেশন (ফি বকেয়া, অনুপস্থিতি, পরীক্ষার রিমাইন্ডার), আইডি কার্ড, দিন-রাত এআই সাপোর্ট চ্যাট (ভয়েস পরে পেইড)। পদ্ধতি: ১) ফর্মে প্রতিষ্ঠানের তথ্য দিলে আমরা ফোন করব ২) লাইভ প্রিভিউ দেখা ৩) প্রতিষ্ঠানের তথ্য দিয়ে সেটআপ ৪) অ্যাডমিন ও অভিভাবক লগইন করে ব্যবহার, রক্ষণাবেক্ষণ আমাদের। খরচ: বার্ষিক সাবস্ক্রিপশন, ছোট/মাঝারি/বড় প্যাকেজ, দাম আলোচনা সাপেক্ষে—ছাত্রসংখ্যা ও প্রয়োজন অনুযায়ী ফোনে হিসাব জানানো হয়। যোগাযোগ ফর্মে নাম, প্রতিষ্ঠান, ১১ ডিজিটের মোবাইল নম্বর ও প্রতিষ্ঠানের ধরন দিতে হয়।
[/school স্কুল পেজ] স্কুলের নিজস্ব ওয়েবসাইট ও পূর্ণ ম্যানেজমেন্ট। দুটি হোমপেজ ডিজাইন সরাসরি দেখা যায়: শহীদ স্মৃতি উচ্চ বিদ্যালয় (নমুনা প্রতিষ্ঠান, লাইভ সিস্টেম) ও নতুন দিগন্ত উচ্চ বিদ্যালয় (নমুনা প্রতিষ্ঠান, নতুন ডিজাইন); পছন্দের ডিজাইন প্রতিষ্ঠানের নাম-ছবি-তথ্য দিয়ে সাজানো হবে, ভিতরের সিস্টেম একই। ভেতরে অ্যাডমিন প্যানেল, অভিভাবক ভিউ, হাজিরা ও ফি রশিদের ট্যাব আছে। সেটআপের সময় অ্যাডমিন ও অভিভাবক লগইন তৈরি করে দেওয়া হয়; লগইনের তথ্য শুধু প্রতিষ্ঠানকেই দেওয়া হয়।
[/madrasa মাদ্রাসা পেজ] মাদ্রাসার পরিবেশ অনুযায়ী ওয়েবসাইট ও ম্যানেজমেন্ট। জামিয়া নূরুল হুদা মাদ্রাসার (নমুনা প্রতিষ্ঠান) লাইভ সিস্টেম ফ্রেমে ঘুরে দেখা যায়; প্রতিষ্ঠানের নাম-ছবি-তথ্য দিয়ে একই সিস্টেম সাজানো হবে। ভেতরের সুবিধা স্কুলের মতোই।
[/id-card আইডি কার্ড পেজ] সিস্টেমের ছাত্র তথ্য থেকে নাম, ছবি, আইডি নম্বর, রক্তের গ্রুপ অটো-ফিল হয়ে কার্ড তৈরি হয়। ৬টি টেমপ্লেট: সবুজ ঢেউ, নেভি-সবুজ শেভরন, সবুজ বাঁক, কমলা কোণা, নীল বাঁক, নীল ঢেউ; সামনে-পেছনে 54x85.6mm মাপে ছাপা। "নিজে বানিয়ে দেখুন" অংশে নিজের তথ্য দিয়ে কার্ড বানানো যায়: প্রতিষ্ঠানের নাম, স্লোগান, ঠিকানা, ফোন, ওয়েবসাইট এবং ছাত্রের ছবি, নাম, বাবা/অভিভাবকের নাম, ID নম্বর, রক্তের গ্রুপ, শ্রেণি, শাখা, রোল, অভিভাবকের মোবাইল, কার্ডের মেয়াদ বদলানো যায়; টেমপ্লেট বাছলে সামনে-পেছনে সঙ্গে সঙ্গে বদলে যায়। ছবি ও তথ্য ব্রাউজারেই থাকে, কোথাও পাঠানো হয় না। "সামনে-পেছনে PNG ডাউনলোড" ও "ছাপুন (54x85.6mm)" বোতাম আছে। সিস্টেমে অ্যাডমিন প্যানেলে ছাত্রের নামে ক্লিক করলেই কার্ড অটো-ফিল হয়; ল্যানিয়ার্ডসহ তৈরি করে দেওয়ার সুবিধাও আছে।
সাধারণ সমস্যা ও সমাধান: ছবি না বসলে "ছাত্রের ছবি" থেকে ছবি বেছে নিন, ভুল হলে "ছবি সরান" দিয়ে বদলান। নাম লম্বা হলেও কার্ডে এক লাইনেই থাকবে, লেখা নিজে ছোট হয়ে যাবে। তথ্য বদলালে প্রিভিউ সঙ্গে সঙ্গে বদলায়। ডাউনলোড না হলে PNG বোতাম আবার চাপুন বা ছাপুন বোতাম ব্যবহার করুন। ফর্মে মোবাইল নম্বর ১১ ডিজিটের হতে হবে। লগইনের তথ্য প্রতিষ্ঠান ছাড়া কাউকে দেওয়া হয় না। দাম/ফোন/ঠিকানা সাইটে না থাকলে বানিয়ে বলবেন না; ফর্মে তথ্য দিতে বলুন।
`;


// AI পেজ খুলে দেখাতে পারে: মডেল উত্তরের শেষে লুকানো মার্কার দেয়, সার্ভার সেটা কেটে action হিসেবে পাঠায়
const ACTIONS = [
  "goto_form", "goto_school", "goto_madrasa", "goto_id_card", "goto_cost",
  "goto_contact", "goto_products", "goto_features", "goto_process",
  "open_school_preview", "open_madrasa_preview", "open_new_school_design"
];

const ACTION_PROMPT =
  "\nপেজ দেখানোর ক্ষমতা: ব্যবহারকারী কিছু দেখতে/খুলতে/কোথায় জানতে চাইলে উত্তরের একদম শেষে ঠিক একটি মার্কার যোগ করো, যেমন [[ACTION:goto_form]]। " +
  "মার্কারগুলো: ফর্ম=goto_form, স্কুল পেজ=goto_school, মাদ্রাসা পেজ=goto_madrasa, আইডি কার্ড=goto_id_card, খরচ=goto_cost, যোগাযোগ=goto_contact, " +
  "প্রোডাক্ট=goto_products, সুবিধা=goto_features, পদ্ধতি/কীভাবে কাজ করে=goto_process, স্কুল প্রিভিউ=open_school_preview, " +
  "মাদ্রাসা প্রিভিউ=open_madrasa_preview, নতুন স্কুল ডিজাইন=open_new_school_design। " +
  "মার্কার দিলেও আগে অবশ্যই ২-৩ বাক্যে আসল উত্তর লিখবে, তারপর শেষে মার্কার—শুধু মার্কার দিয়ে উত্তর শেষ করা যাবে না। " +
  "ব্যবহারকারী যে পেজে আছে সেই পেজের তথ্য দিয়ে উত্তর দাও; অন্য পেজের বিষয় হলে উত্তর দিয়ে সেই পেজের মার্কার দাও। " +
  "শুধু দেখতে/খুলতে/যেতে চাইলেই বা অন্য পেজে নেওয়া দরকার হলেই মার্কার দাও; সাধারণ প্রশ্নে দিও না। মার্কারের কথা উত্তরে উল্লেখ করো না।";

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
    goto_school: "স্কুল সিস্টেমের পেজটি খুলে দিচ্ছি। সেখানে লাইভ প্রিভিউ ও ভেতরের সুবিধাগুলো দেখতে পারবেন।",
    goto_madrasa: "মাদ্রাসা সিস্টেমের পেজটি খুলে দিচ্ছি। সেখানে নমুনা প্রতিষ্ঠানের লাইভ সিস্টেমটি ঘুরে দেখতে পারবেন।",
    goto_id_card: "আইডি কার্ডের পেজটি খুলে দিচ্ছি। সেখানে ৬টি টেমপ্লেট দেখতে ও নিজে কার্ড বানিয়ে দেখতে পারবেন।",
    goto_cost: "খরচের অংশটি দেখিয়ে দিচ্ছি। বার্ষিক সাবস্ক্রিপশন, দাম ছাত্রসংখ্যা অনুযায়ী আলোচনা সাপেক্ষে।",
    goto_contact: "যোগাযোগের অংশটি দেখিয়ে দিচ্ছি। ফর্মে তথ্য দিলে আমরা ফোন করে জানাব।",
    goto_products: "প্রোডাক্টের অংশটি দেখিয়ে দিচ্ছি—স্কুল সিস্টেম, মাদ্রাসা সিস্টেম ও আইডি কার্ড সিস্টেম।",
    goto_features: "সুবিধার অংশটি দেখিয়ে দিচ্ছি। অভিভাবক লগইন, হাজিরা, ফি, রেজাল্ট, SMS সব এক সিস্টেমে।",
    goto_process: "কীভাবে কাজ করে সেই অংশটি দেখিয়ে দিচ্ছি। ফর্মে তথ্য দিলে আমরা ফোন করে শুরু করব।",
    open_school_preview: "স্কুল সিস্টেমের পেজ খুলে দিচ্ছি, সেখানে লাইভ প্রিভিউ দেখতে পারবেন।",
    open_madrasa_preview: "মাদ্রাসা সিস্টেমের পেজ খুলে দিচ্ছি, সেখানে লাইভ সিস্টেম দেখতে পারবেন।",
    open_new_school_design: "নতুন স্কুল ডিজাইনের পেজটি খুলে দিচ্ছি।"
  };
  const finalReply = clean || FALLBACK[action] || "দুঃখিত, আরেকটু বিস্তারিত বললে উত্তর দিতে পারব।";
  return { reply: finalReply, action };
}

async function askGemini(apiKey, model, contents, page) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text:
              "তুমি এই কোম্পানির সাপোর্ট সহকারী। সবসময় বাংলায়, খুব ছোট ও সহজ ভাষায় উত্তর দাও (সর্বোচ্চ ২-৩ বাক্য)। " +
              "শুধু নিচের তথ্য থেকে উত্তর দাও; তথ্যে না থাকলে বলো যোগাযোগ ফর্মে তথ্য দিলে আমরা জানিয়ে দেব। দাম বা প্রতিশ্রুতি বানিয়ে বলো না।\n" +
              INFO_PACKET + "\nব্যবহারকারী এখন এই পেজে আছে: " + (page || "/") + "। এই পেজ সম্পর্কে প্রশ্ন হলে উপরের সেই পেজের তথ্য দিয়ে উত্তর দাও।" + ACTION_PROMPT
          }]
        },
        contents,
        generationConfig: { maxOutputTokens: 350 }
      })
    }
  );
  if (!r.ok) return { ok: false, status: r.status };
  const data = await r.json();
  const reply =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim() || "";
  return reply ? { ok: true, reply } : { ok: false, status: 502 };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });

  const { message, history, page } = req.body || {};
  if (!message || typeof message !== "string" || message.length > 1000) {
    return res.status(400).json({ error: "bad_message" });
  }

  let settings = null;
  try {
    settings = await loadSettings();
  } catch {
    settings = null; // স্টোরেজ না পেলে env fallback দিয়ে চেষ্টা হবে
  }

  const keys = activeKeys(settings);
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
      if (result.ok) { const parsed = parseAction(result.reply, message); return res.status(200).json({ reply: parsed.reply, action: parsed.action }); }
      lastStatus = result.status;
    } catch {
      lastStatus = 502;
    }
  }
  return res.status(502).json({ error: "upstream", status: lastStatus });
};

module.exports.parseAction = parseAction;
module.exports.detectAction = detectAction;
