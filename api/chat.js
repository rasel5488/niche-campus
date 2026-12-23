// AI সাপোর্ট চ্যাট — সার্ভার-সাইড এন্ডপয়েন্ট (Vercel Serverless Function)
// API key আসে সুপার অ্যাডমিন প্যানেলে সেভ করা সেটিংস থেকে (এনক্রিপ্টেড, সার্ভারেই থাকে)।
// GEMINI_API_KEY environment variable থাকলে সেটাও fallback হিসেবে চলবে।
// Key কখনো ব্রাউজারে যায় না।

const { loadSettings, activeKeys } = require("./_settings");

const INFO_PACKET = `
কোম্পানি: Niche Campus (নিশ ক্যাম্পাস)। বাংলাদেশের স্কুল, মাদ্রাসা ও কলেজের জন্য ওয়েবসাইট ও ম্যানেজমেন্ট সিস্টেম তৈরি ও পরিচালনা করে।
সার্ভিসসমূহ:
১) স্কুল সিস্টেম: প্রতিষ্ঠানের নিজস্ব ওয়েবসাইট, অভিভাবক লগইন (হাজিরা, ফি, রেজাল্ট, রুটিন দেখা), প্রতিষ্ঠান অ্যাডমিন প্যানেল (ভর্তি, নোটিশ, রেজাল্ট, ফি, হাজিরা, হিসাব-নিকাশ, SMS), সুপার অ্যাডমিন।
২) মাদ্রাসা সিস্টেম: মাদ্রাসার উপযোগী একই ধরনের ওয়েবসাইট ও ম্যানেজমেন্ট সিস্টেম।
৩) ছাত্র আইডি কার্ড: সিস্টেমের তথ্য থেকে স্বয়ংক্রিয়ভাবে আইডি কার্ড তৈরি ও ছাপানো।
৪) এআই সাপোর্ট: ওয়েবসাইটে টেক্সট চ্যাটে প্রশ্নের উত্তর; ভয়েস সাপোর্ট পরে পেইড সুবিধা হিসেবে আসছে।
মডেল: হোস্টিং ও ব্যাকএন্ড কোম্পানির নিয়ন্ত্রণে থাকে, প্রতিষ্ঠান লগইন করে ব্যবহার করে, বার্ষিক সাবস্ক্রিপশন।
দাম: প্যাকেজ ও ছাত্রসংখ্যা অনুযায়ী নির্ধারিত হয়; সঠিক দাম জানতে যোগাযোগ ফর্মে তথ্য দিতে বলুন।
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
  "শুধু দেখতে/খুলতে/যেতে চাইলেই মার্কার দাও; সাধারণ প্রশ্নে দিও না। মার্কারের কথা উত্তরে উল্লেখ করো না।";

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
  return { reply: clean, action };
}

async function askGemini(apiKey, model, contents) {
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
              INFO_PACKET + ACTION_PROMPT
          }]
        },
        contents,
        generationConfig: { maxOutputTokens: 200 }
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

  const { message, history } = req.body || {};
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
      const result = await askGemini(key, model, contents);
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
