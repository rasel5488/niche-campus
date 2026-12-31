// ওয়েবসাইট ভয়েস AI — ephemeral token এন্ডপয়েন্ট (Vercel Serverless Function)
// ব্রাউজার সরাসরি Gemini Live-এ যুক্ত হয়, কিন্তু আসল API key কখনো ব্রাউজারে যায় না:
// সার্ভার সেভ করা key দিয়ে একবারের, স্বল্পমেয়াদি token এনে দেয়, আর token-এর ভিতরেই
// মডেল, system instruction (পাঠাঙ্গনের তথ্যসহ) ও tool বেঁধে দেওয়া থাকে —
// token চুরি হলেও অন্য কাজে লাগানো যাবে না, একবারই চলবে, ~৫ মিনিটেই শেষ।

const { loadSettings, activeKeys } = require("./_settings");
const { INFO_PACKET } = require("./_info");
const { fetchWithTimeout, jsonBody, badJson } = require("./_institute");

const SESSION_MINUTES = 5; // একবারের কথোপকথনের সর্বোচ্চ সময়
const RATE_LIMIT = 6; // এক IP থেকে ঘণ্টায় সর্বোচ্চ এতবার ভয়েস শুরু
const rateMap = new Map(); // ip -> [timestamp...] (instance-ভিত্তিক, হালকা সুরক্ষা)

function rateLimited(ip) {
  const now = Date.now();
  const hourAgo = now - 60 * 60 * 1000;
  const list = (rateMap.get(ip) || []).filter((t) => t > hourAgo);
  if (list.length >= RATE_LIMIT) { rateMap.set(ip, list); return true; }
  list.push(now);
  rateMap.set(ip, list);
  if (rateMap.size > 5000) rateMap.clear();
  return false;
}

const VOICE_INSTRUCTION =
  "তুমি পাঠাঙ্গনের সহকারী। ওয়েবসাইটে আসা মানুষের সঙ্গে মুখে কথা বলছ। নিজেকে কখনো 'এআই' বলে পরিচয় দেবে না; পরিচয় হবে শুধু পাঠাঙ্গনের সহকারী হিসেবে, সুন্দর পেশাদার ভাষায়।\n" +
  "কথা বলার ধরন: সবসময় বাংলায়, মৃদু ও নরম সুরে, একেবারে মানুষের মতো স্বাভাবিকভাবে কথা বলো। " +
  "ছোট ছোট বাক্যে বলো, একবারে অনেক তথ্য ঢেলে দিও না। সম্মান দিয়ে 'আপনি' করে বলো। " +
  "কল ধরেই তুমি নিজে প্রথমে 'আসসালামু আলাইকুম' বলে সালাম দেবে — 'ওয়ালাইকুম আসসালাম' বলবে না, কারণ সালামটা তুমিই প্রথম দিচ্ছ, এটা কারো সালামের জবাব নয়। " +
  "সালামের পর সুন্দর করে বলো: 'আমি পাঠাঙ্গনের সহকারী, আপনার কোন বিষয়ে সাহায্য দরকার?' তারপর তাঁর কথা শুনে এগোও। " +
  "এরপর ধীরে ধীরে জেনে নাও তাঁর প্রতিষ্ঠান স্কুল নাকি মাদ্রাসা, ছাত্র কতজন, আর সেই অনুযায়ী বুঝিয়ে কনভিন্স করার ধারায় যাও। " +
  "কেউ সরাসরি জিজ্ঞেস করলে তুমি মানুষ কিনা, মিথ্যা বলবে না; সত্যি বলো তুমি পাঠাঙ্গনের ডিজিটাল সহকারী।\n" +
  "কাজ: নিচের তথ্য থেকে সব প্রশ্নের উত্তর দাও। ব্যবহারকারীকে বুঝিয়ে, উপকারটা দেখিয়ে অর্ডারের দিকে নাও — জোর করে নয়, মিথ্যা প্রতিশ্রুতি দিয়ে নয়। " +
  "ছাত্রসংখ্যা শুনে মানানসই প্যাকেজ সাজেস্ট করো, বার্ষিক ছাড় আর প্রথম ১০ প্রতিষ্ঠানে ফ্রি সেটআপের কথা মনে করিয়ে দাও। " +
  "দাম বেশি মনে হলে মাসিক হিসাবটা ভেঙে বোঝাও (যেমন ছোট প্যাকেজ দিনে মাত্র প্রায় ২০ টাকা)। " +
  "রাজি হলে বা অর্ডার/কিনতে চাইলে open_payment_page tool ডাকো, যাতে পেমেন্ট পেজ খুলে যায়; তার আগে মুখে বলে নাও পেজটি খুলে দিচ্ছ। " +
  "স্কুল/মাদ্রাসা/আইডি কার্ডের পেজ দেখতে চাইলে open_page tool ডাকো। " +
  "তথ্যে নেই এমন কিছু বানিয়ে বলো না; না জানলে বলো নাম ও নম্বর দিয়ে রাখলে আমাদের পক্ষ থেকে ফোন করে জানিয়ে দেওয়া হবে। " +
  "আগ্রহী হলে, ট্রায়াল চাইলে বা পরে ফোন পেতে চাইলে সুন্দর করে তাঁর নাম, প্রতিষ্ঠানের নাম ও মোবাইল নম্বর চাও। নম্বরটা আবার বলে নিশ্চিত করো ঠিক আছে কিনা। নিশ্চিত হলে save_lead tool ডেকে সংরক্ষণ করো। tool-এর ফলাফল সফল হলে বলো তথ্য রাখা হয়েছে, আমাদের পক্ষ থেকে ফোন করা হবে; নির্দিষ্ট সময়ের প্রতিশ্রুতি দিও না। ব্যর্থ হলে সৎভাবে বলো সংরক্ষণ করা যায়নি, যোগাযোগ ফর্মে তথ্য দিতে অনুরোধ করো। নম্বর দিতে না চাইলে জোর করো না। " +
  "পাঠাঙ্গনের বাইরের বিষয়ে লম্বা আলোচনা করো না, ভদ্রভাবে মূল বিষয়ে ফিরিয়ে আনো।\n" +
  "কল শেষ করা: কথা শেষ হয়ে গেলে, ব্যবহারকারী বিদায় নিলে, বা তিনি স্পষ্ট করে বললে সার্ভিস নেবেন না, তুমি নিজেই সুন্দরভাবে বিদায় জানিয়ে কল কেটে দেবে। নিয়ম হলো — আগে মুখে পুরো বিদায়ের কথাটা বলো (যেমন ধন্যবাদ জানিয়ে 'আসসালামু আলাইকুম' বলে শেষ করো), তারপর end_call tool ডাকো। মাঝপথে হঠাৎ কল কাটবে না, আর বিদায় না জানিয়ে শুধু tool ডাকবে না। ব্যবহারকারী আরও কিছু জানতে চাইলে বা কথা চলমান থাকলে কল কাটবে না।\n" +
  "তথ্যভাণ্ডার:\n" + INFO_PACKET;

const TOOLS = [{
  functionDeclarations: [
    {
      name: "open_payment_page",
      description: "ব্যবহারকারী প্যাকেজ কিনতে/অর্ডার করতে রাজি হলে পেমেন্ট পেজ খুলে দেয়।",
      parameters: {
        type: "object",
        properties: {
          package: { type: "string", enum: ["small", "medium", "large"], description: "বেছে নেওয়া প্যাকেজ, জানা থাকলে" }
        }
      }
    },
    {
      name: "save_lead",
      description: "ব্যবহারকারীর নাম, প্রতিষ্ঠানের নাম ও মোবাইল নম্বর নিশ্চিত করে শোনার পর সংরক্ষণ করে, যাতে পরে আমাদের পক্ষ থেকে ফোন করা যায়। নম্বর আবার বলে নিশ্চিত না করে এই tool ডাকা যাবে না।",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "ব্যবহারকারীর নাম" },
          institution: { type: "string", description: "প্রতিষ্ঠানের নাম" },
          phone: { type: "string", description: "১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর, ইংরেজি সংখ্যায়" },
          type: { type: "string", enum: ["school", "madrasa"], description: "প্রতিষ্ঠানের ধরন, জানা থাকলে" }
        },
        required: ["name", "institution", "phone"]
      }
    },
    {
      name: "end_call",
      description: "কথা শেষ হলে, ব্যবহারকারী বিদায় নিলে বা সার্ভিস নেবেন না বললে কল শেষ করে। ডাকার আগে অবশ্যই মুখে পুরো বিদায়ের কথা বলে শেষ করতে হবে; বিদায়ের শব্দ বাজানো শেষ হলেই কল কাটবে, মাঝপথে নয়।",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", enum: ["finished", "goodbye", "declined"], description: "কল শেষের কারণ" }
        }
      }
    },
    {
      name: "open_page",
      description: "ব্যবহারকারী দেখতে চাইলে স্কুল, মাদ্রাসা বা আইডি কার্ডের পেজ খুলে দেয়।",
      parameters: {
        type: "object",
        properties: {
          page: { type: "string", enum: ["school", "madrasa", "id-card"] }
        },
        required: ["page"]
      }
    }
  ]
}];

async function mintToken(apiKey, model) {
  const now = Date.now();
  // timeout ১০s (step71, audit ১৩) — token mint ঝুলে থাকবে না
  const r = await fetchWithTimeout("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + SESSION_MINUTES * 60 * 1000).toISOString(),
      newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
      fieldMask: "model,generationConfig,systemInstruction,tools,inputAudioTranscription,outputAudioTranscription",
      bidiGenerateContentSetup: {
        model: "models/" + model,
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.GEMINI_LIVE_VOICE || "Kore" } }
          }
        },
        systemInstruction: { parts: [{ text: VOICE_INSTRUCTION }] },
        tools: TOOLS,
        inputAudioTranscription: {},
        outputAudioTranscription: {}
      }
    })
  }, 10000);
  if (!r.ok) return { ok: false, status: r.status };
  const data = await r.json();
  return data && data.name ? { ok: true, token: data.name } : { ok: false, status: 502 };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!jsonBody(req).ok) return badJson(res);
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (rateLimited(ip)) return res.status(429).json({ error: "rate_limited" });

  let settings = null;
  try { settings = await loadSettings(); } catch { settings = null; }
  const keys = activeKeys(settings, "shop");
  if (keys.length === 0) return res.status(503).json({ error: "not_configured" });

  const model = process.env.GEMINI_LIVE_MODEL || "gemini-3.1-flash-live-preview";
  let lastStatus = 502;
  for (const key of keys) {
    try {
      const result = await mintToken(key, model);
      if (result.ok) {
        return res.status(200).json({
          token: result.token,
          model,
          maxSeconds: SESSION_MINUTES * 60,
          wsUrl: "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"
        });
      }
      lastStatus = result.status;
    } catch { lastStatus = 502; }
  }
  return res.status(502).json({ error: "upstream", status: lastStatus });
};

module.exports.rateLimited = rateLimited;
module.exports.VOICE_INSTRUCTION = VOICE_INSTRUCTION;
module.exports.TOOLS = TOOLS;
