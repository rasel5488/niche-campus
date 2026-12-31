// AI স্ক্যান — খাতার ছবি থেকে শিক্ষার্থীর তালিকা পড়া (Vercel Serverless)
// POST /api/ai-scan — মূল আকার (HM app):
//   { token, slug?, image (dataURL), image_base64, mime_type? }
// image ও image_base64 দুটোই আসতে পারে; যেকোনো একটা থাকলেই চলবে,
// দুটো থাকলে image_base64 প্রাধান্য পায়। mime_type না থাকলে dataURL
// থেকে mime বের হয়। alias: session_token/p_token, data_url।
// slug optional: থাকলে token-এর প্রতিষ্ঠানের সঙ্গে মিলিয়ে দেখা হয়
// (নিচে slug যাচাইয়ের মন্তব্য দেখুন)।
//
// নিরাপত্তা/খরচের ক্রম ইচ্ছে করেই এমন:
//   ১) IP rate limit, ২) token-এর আকার, ৩) ছবি যাচাই, ৪) Gemini key
//      আছে কিনা যাচাই — সবই quota খরচের আগে (step71, audit ১৩: key
//      না থাকলে দৈনিক সীমা পুড়বে না),
//   ৫) backend RPC ai_scan_consume (service-role; module/duty/দৈনিক সীমা
//      ও quota একসঙ্গেই যাচাই+খরচ হয়), ৬) Gemini vision।
// খাতার ছবি কোথাও save/log হয় না; token/base64 console-এ যায় না।
// AI শুধু পড়ে সাজিয়ে দেয় — save করা এই endpoint-এর কাজ নয়, মানুষের
// যাচাইয়ের পর অন্য ধাপে হবে।
//
// সিদ্ধান্ত: ছবিতে শিক্ষার্থী না পেলে error নয় — ok:true, students:[] ও
// সঙ্গে বাংলা message field। UI সেটা দেখিয়ে আবার ছবি তুলতে বলতে পারবে।
// Gemini ব্যর্থ হলেও quota ফেরতের কোনো RPC নেই, তাই চেষ্টাটা দৈনিক
// সীমায় গোনা হয় (অপব্যবহার ঠেকানোর জন্যই consume আগে)।

const { loadSettings, activeKeys } = require("./_settings");
const {
  rpc, rateLimited, clientIp, cors,
  cleanSlug, verifyAdminToken, madrasaIdBySlug
} = require("./_institute");

const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // decoded ছবি সর্বোচ্চ ৬MB
const MAX_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
// body-র মোট আকারের cap: base64 + JSON-এর বাকি অংশের জন্য সামান্য জায়গা।
// এর বড় হলে decode করার আগেই 413 — Vercel-এর body limit-এ ধাক্কা খাওয়ার
// আগেই পরিষ্কার বাংলা বার্তা যাবে। UI ছবি compress করে পাঠাবে (~1600px JPEG)।
const MAX_BODY_CHARS = MAX_BASE64_CHARS + 64 * 1024;
const MAX_STUDENTS = 200;
const GEMINI_TIMEOUT_MS = 45 * 1000; // সব key মিলিয়ে মোট সময়ের সীমা
const RATE_LIMIT_PER_MINUTE = 10;

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELD_CAPS = { name: 120, class_name: 80, roll: 32, mobile: 20, note: 300 };
const UNCERTAIN_FIELD_ALIASES = {
  name: "name",
  class_name: "class_name",
  class: "class_name",
  jamaat: "class_name",
  "শ্রেণি": "class_name",
  "জামাত": "class_name",
  roll: "roll",
  mobile: "mobile",
  phone: "mobile",
  guardian_mobile: "mobile",
  "মোবাইল": "mobile"
};

const ERR = {
  method: "শুধু POST অনুরোধ চলবে।",
  rateLimited: "অনেকবার চেষ্টা করা হয়েছে। এক মিনিট পরে আবার চেষ্টা করুন।",
  badRequest: "অনুরোধটি ঠিকভাবে পাঠানো হয়নি। আবার চেষ্টা করুন।",
  unauthorized: "লগইনের মেয়াদ শেষ বা অনুমতি নেই। আবার লগইন করে চেষ্টা করুন।",
  badImage: "ছবিটি ঠিকভাবে পাওয়া যায়নি। পরিষ্কার ছবি তুলে আবার পাঠান।",
  badMime: "শুধু JPG, PNG বা WebP ছবি পাঠানো যাবে।",
  tooLarge: "ছবিটি অনেক বড়। ছোট করে বা আবার তুলে পাঠান।",
  moduleOff: "AI স্ক্যান module চালু নেই। এই প্রতিষ্ঠানের জন্য module চালু করলে মোহতামিম সরাসরি ব্যবহার করতে পারবেন।",
  dutyRequired:
    "AI স্ক্যানের দায়িত্ব আপনার নেই। প্রতিষ্ঠান প্রধানের কাছ থেকে দায়িত্ব নিয়ে আবার চেষ্টা করুন।",
  dailyLimit: "আজকের AI স্ক্যানের সীমা শেষ। আগামীকাল আবার চেষ্টা করুন।",
  slugMismatch:
    "প্রতিষ্ঠানের ঠিকানা লগইনের প্রতিষ্ঠানের সঙ্গে মিলছে না। সঠিক প্রতিষ্ঠানে লগইন করে আবার চেষ্টা করুন।",
  notConfigured:
    "AI স্ক্যান এখনো ঠিকভাবে সাজানো হয়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।",
  upstream: "সার্ভারের সঙ্গে যোগাযোগ করা যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।",
  aiFailed:
    "ছবি থেকে তথ্য পড়া যায়নি। পরিষ্কার আলোতে সোজা করে আবার ছবি তুলুন।",
  aiTimeout:
    "ছবি পড়তে অনেক সময় লাগছে। পরিষ্কার ছবি তুলে আবার চেষ্টা করুন।",
  noStudents:
    "ছবিতে কোনো শিক্ষার্থীর তথ্য পাওয়া যায়নি। খাতার পাতা পরিষ্কার করে আবার ছবি তুলুন।"
};

const SCAN_PROMPT =
  "এই ছবিটি একটি স্কুল/মাদ্রাসার খাতা বা রেজিস্টারের পাতা। " +
  "ছবি থেকে শুধু শিক্ষার্থীদের সারি পড়ো। প্রতিটি সারিতে শুধু এই চারটি তথ্য নেবে: " +
  "শিক্ষার্থীর নাম (name), জামাত/শ্রেণি (class_name), রোল (roll), অভিভাবকের মোবাইল নম্বর (mobile)। " +
  "পাতার উপরে জামাত/শ্রেণির নাম লেখা থাকলে সেটাই প্রতিটি সারির class_name হবে; " +
  "সারি অনুযায়ী আলাদা থাকলে সারিরটাই নেবে। " +
  "ঠিকানা, বাবার নাম, ফি, নম্বর/মার্কস বা অন্য কোনো তথ্য পড়বে না, ফেরতও দেবে না। " +
  "শিরোনাম, মোট যোগফল, শিক্ষকের স্বাক্ষর বা শিক্ষার্থী নয় এমন সারি বাদ দেবে। " +
  "কিছু বানিয়ে লিখবে না: কোনো তথ্য না থাকলে বা পড়া না গেলে সেই field ফাঁকা ('') রাখবে, " +
  "field-এর নাম uncertain_fields-এ দেবে, confidence কম রাখবে এবং note-এ বাংলায় ছোট করে কারণ লিখবে। " +
  "নাম খাতায় যেভাবে লেখা আছে সেভাবেই রাখবে। রোল ও মোবাইল যেভাবে দেখছ সেভাবেই দেবে। " +
  "প্রতিটি সারির confidence 0 থেকে 1-এর মধ্যে দেবে (1 মানে পুরোপুরি নিশ্চিত); " +
  "কোনো field নিয়ে সন্দেহ থাকলে uncertain true দেবে। " +
  "ছবিতে কোনো শিক্ষার্থীর সারি না থাকলে students ফাঁকা তালিকা দেবে।";

// Gemini structured output-এর ছাঁচ (REST Schema-র type enum বড় হাতের)
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    students: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          class_name: { type: "STRING" },
          roll: { type: "STRING" },
          mobile: { type: "STRING" },
          confidence: { type: "NUMBER" },
          uncertain: { type: "BOOLEAN" },
          uncertain_fields: { type: "ARRAY", items: { type: "STRING" } },
          note: { type: "STRING" }
        },
        required: [
          "name", "class_name", "roll", "mobile",
          "confidence", "uncertain", "uncertain_fields", "note"
        ],
        propertyOrdering: [
          "name", "class_name", "roll", "mobile",
          "confidence", "uncertain", "uncertain_fields", "note"
        ]
      }
    }
  },
  required: ["students"]
};

function send(res, status, obj) {
  return res.status(status).json(obj);
}
function fail(res, status, code, error, extra) {
  return send(res, status, { ok: false, code, error, ...(extra || {}) });
}

// ---------- body / token / ছবি বের করা ও যাচাই ----------

function parseBody(req) {
  const len = parseInt((req.headers || {})["content-length"], 10);
  if (Number.isFinite(len) && len > MAX_BODY_CHARS) {
    return { status: 413, code: "image_too_large", error: ERR.tooLarge };
  }
  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  if (typeof body === "string") {
    if (body.length > MAX_BODY_CHARS) {
      return { status: 413, code: "image_too_large", error: ERR.tooLarge };
    }
    if (!body.trim()) return { body: {} };
    try { body = JSON.parse(body); } catch {
      return { status: 400, code: "bad_request", error: ERR.badRequest };
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { body: {} };
  }
  return { body };
}

function pickToken(body) {
  for (const k of ["token", "session_token", "p_token"]) {
    if (body[k] !== undefined && body[k] !== null && body[k] !== "") {
      return typeof body[k] === "string" ? body[k].trim() : "";
    }
  }
  return "";
}

function pickImageRaw(body) {
  for (const k of ["image_base64", "image", "data_url"]) {
    const v = body[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

function normalizeMime(raw) {
  let m = String(raw || "").trim().toLowerCase().split(";")[0].trim();
  if (m === "image/jpg") m = "image/jpeg";
  return m;
}

// ছবি যাচাই — quota খরচের আগেই। সফল হলে {mime, base64},
// ব্যর্থ হলে {status, code, error}।
function validateImage(body) {
  const raw = pickImageRaw(body);
  if (typeof raw !== "string" || !raw.trim()) {
    return { status: 400, code: "bad_image", error: ERR.badImage };
  }
  // decode-এর আগেই আকারের cap (data URL prefix-এর জন্য সামান্য ছাড়)
  if (raw.length > MAX_BASE64_CHARS + 1024) {
    return { status: 413, code: "image_too_large", error: ERR.tooLarge };
  }
  // mime-এর প্রাধান্য: mime_type > dataURL-এর mime > image/jpeg।
  // app image (dataURL) ও image_base64 দুটোই পাঠালে data আসে
  // image_base64 থেকে (pickImageRaw-এর ক্রম), কিন্তু mime_type না
  // থাকলে mime আসবে ওই dataURL থেকেই।
  const explicitMime =
    normalizeMime(body.mime_type || body.mimeType || body.mime);
  let dataUrlMime = "";
  for (const v of [raw, body.image, body.data_url, body.image_base64]) {
    if (typeof v === "string") {
      const dm = v.trim().match(/^data:([^;,]*)?;base64,/i);
      if (dm && normalizeMime(dm[1])) {
        dataUrlMime = normalizeMime(dm[1]);
        break;
      }
    }
  }
  let mime = explicitMime || dataUrlMime || "image/jpeg";
  let b64 = raw.trim();
  if (/^data:/i.test(b64)) {
    const m = b64.match(/^data:([^;,]*)?(;base64)?,([\s\S]*)$/i);
    if (!m || !m[2]) {
      return { status: 400, code: "bad_image", error: ERR.badImage };
    }
    b64 = m[3];
  }
  if (!ALLOWED_MIME.has(mime)) {
    return { status: 400, code: "bad_image", error: ERR.badMime };
  }
  b64 = b64.replace(/\s+/g, "");
  if (!b64) return { status: 400, code: "bad_image", error: ERR.badImage };
  if (b64.length > MAX_BASE64_CHARS) {
    return { status: 413, code: "image_too_large", error: ERR.tooLarge };
  }
  // base64 আকার যাচাই: অক্ষর, padding শুধু শেষে (সর্বোচ্চ ২টি),
  // দৈর্ঘ্য 4 দিয়ে ভাগে ভাগশেষ 1 হলে কখনোই বৈধ নয়।
  // padding ছাড়া পাঠালেও চলবে — decode-এর জন্য পূরণ করে নেওয়া হয়।
  const hasPad = b64.includes("=");
  if (hasPad
    ? !/^[A-Za-z0-9+/]+={1,2}$/.test(b64) || b64.length % 4 !== 0
    : !/^[A-Za-z0-9+/]+$/.test(b64) || b64.length % 4 === 1) {
    return { status: 400, code: "bad_image", error: ERR.badImage };
  }
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const decoded = Buffer.from(padded, "base64");
  if (decoded.length === 0) {
    return { status: 400, code: "bad_image", error: ERR.badImage };
  }
  if (decoded.length > MAX_IMAGE_BYTES) {
    return { status: 413, code: "image_too_large", error: ERR.tooLarge };
  }
  return { mime, base64: padded };
}

// ---------- ফল পরিষ্কার/normalize ----------

function bnDigitsToEn(s) {
  return String(s)
    .replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

function cleanScalar(v, cap) {
  if (typeof v !== "string" &&
      !(typeof v === "number" && Number.isFinite(v))) return "";
  return String(v)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, cap);
}

function normalizeMobile(v) {
  let digits = bnDigitsToEn(cleanScalar(v, 40)).replace(/\D/g, "");
  if (digits.startsWith("00880")) digits = digits.slice(2);
  if (digits.length === 13 && digits.startsWith("880")) {
    digits = "0" + digits.slice(3); // +8801XXXXXXXXX → 01XXXXXXXXX
  } else if (digits.length === 10 && digits.startsWith("1")) {
    digits = "0" + digits; // শুরুর 0 বাদ পড়লে পূরণ
  }
  return digits.slice(0, FIELD_CAPS.mobile);
}

function parseConfidence(v) {
  let n = null;
  if (typeof v === "number" && Number.isFinite(v)) n = v;
  else if (typeof v === "string" && v.trim() !== "" &&
           Number.isFinite(Number(v))) n = Number(v);
  if (n === null) return null;
  return Math.min(1, Math.max(0, n));
}

function normalizeStudents(rawList) {
  const out = [];
  for (const row of rawList.slice(0, MAX_STUDENTS)) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const name = cleanScalar(row.name, FIELD_CAPS.name);
    const className = cleanScalar(
      row.class_name !== undefined ? row.class_name : row.class,
      FIELD_CAPS.class_name);
    const roll = bnDigitsToEn(cleanScalar(row.roll, FIELD_CAPS.roll))
      .replace(/\s+/g, "");
    const mobile = normalizeMobile(
      row.mobile !== undefined ? row.mobile : row.phone);
    // পুরো ফাঁকা সারি শব্দ মাত্র — UI-তে ফাঁকা সারি দেখানোর মানে নেই
    if (!name && !className && !roll && !mobile) continue;

    const doubtful = new Set();
    if (Array.isArray(row.uncertain_fields)) {
      for (const f of row.uncertain_fields) {
        const mapped = UNCERTAIN_FIELD_ALIASES[
          String(f || "").trim().toLowerCase()];
        if (mapped) doubtful.add(mapped);
      }
    }
    if (!name) doubtful.add("name");
    if (!className) doubtful.add("class_name");
    if (!roll) doubtful.add("roll");
    if (!mobile || !/^01\d{9}$/.test(mobile)) doubtful.add("mobile");

    const confidence = parseConfidence(row.confidence);
    const uncertain =
      row.uncertain === true ||
      confidence === null ||
      confidence < 0.85 ||
      doubtful.size > 0;

    out.push({
      name,
      class_name: className,
      roll,
      mobile,
      // HM app-এর আকার: অভিভাবকের নাম খাতা থেকে পড়া হয় না (''),
      // class_id মেলানো app/UI-র কাজ (null) — যাচাই পর্দায় বসবে
      guardian_name: "",
      class_id: null,
      confidence,
      uncertain,
      uncertain_fields: ["name", "class_name", "roll", "mobile"]
        .filter((f) => doubtful.has(f)),
      note: cleanScalar(row.note, FIELD_CAPS.note)
    });
  }
  return out;
}

function usageNumber(v) {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0
    ? Math.floor(n) : null;
}

function pickUsage(obj) {
  const src = obj && typeof obj === "object"
    ? (obj.usage && typeof obj.usage === "object" ? obj.usage : obj)
    : {};
  const usage = {
    used_today: usageNumber(src.used_today),
    remaining: usageNumber(src.remaining),
    daily_limit: usageNumber(src.daily_limit)
  };
  const present = ["used_today", "remaining", "daily_limit"]
    .some((k) => src[k] !== undefined && src[k] !== null);
  return { usage, present };
}

// backend-এর error বাংলায় এলে সেটাই, নইলে নিজের বাংলা বার্তা
function rpcErrorText(result, fallback) {
  const e = result && typeof result.error === "string"
    ? result.error.trim() : "";
  return e && /[\u0980-\u09ff]/.test(e) ? e.slice(0, 300) : fallback;
}

// ---------- Gemini vision ----------

function pickModel(settings, env) {
  let model = (settings && settings.model) ||
    (env && env.GEMINI_MODEL) || "gemini-3.5-flash-lite";
  // পুরনো সেভ করা মডেল নতুন প্রজেক্টে 404 দেয় (chat.js-এর একই নিয়ম)
  if (model === "gemini-2.5-flash-lite") model = "gemini-3.5-flash-lite";
  return String(model);
}

// এক key দিয়ে একবার চেষ্টা। ফল: {kind:'ok',students} |
// {kind:'http',status} | {kind:'bad_output'}; timeout/network throw করে।
async function askGeminiVision(fetchImpl, apiKey, model, image, signal) {
  const r = await fetchImpl(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal,
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: SCAN_PROMPT },
            { inlineData: { mimeType: image.mime, data: image.base64 } }
          ]
        }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 16384,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA
        }
      })
    }
  );
  if (!r || !r.ok) return { kind: "http", status: (r && r.status) || 502 };
  let data;
  try { data = await r.json(); } catch { return { kind: "bad_output" }; }
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => (p && typeof p.text === "string" ? p.text : ""))
    .join("").trim() || "";
  if (!text) return { kind: "bad_output" };
  let parsed;
  try {
    parsed = JSON.parse(
      text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  } catch { return { kind: "bad_output" }; }
  const list = Array.isArray(parsed) ? parsed : parsed && parsed.students;
  if (!Array.isArray(list)) return { kind: "bad_output" };
  return { kind: "ok", students: normalizeStudents(list) };
}

// ---------- slug যাচাই ----------
// slug থাকলে token-এর প্রতিষ্ঠানের সঙ্গে মিলতে হবে, নইলে app ভুল
// প্রতিষ্ঠানের প্রসঙ্গে তালিকা বসাতে পারে। নতুন RPC ছাড়াই consume-এর
// আগে যাচাই সম্ভব: বিদ্যমান verifyAdminToken (session → প্রতিষ্ঠান id)
// ও madrasaIdBySlug (slug → id) দুটোই service-role DB পড়া।
//   'match'    → এগোনো যাবে
//   'mismatch' → 403, quota খরচের আগেই থামা
//   'unknown'  → token অন্য ধরনের/ভুল, বা env নেই — সিদ্ধান্ত
//                ai_scan_consume-এর (401/503 সেখান থেকেই আসবে),
//                তারপর ফেরত slug দিয়ে আবার মেলানো হবে।
async function slugPreCheck(d, token, slug) {
  try {
    const [auth, slugId] = await Promise.all([
      d.verifyAdminToken(token),
      d.madrasaIdBySlug(slug)
    ]);
    if (!auth || !auth.madrasaId) return "unknown";
    if (!slugId) return "mismatch";
    return String(auth.madrasaId) === String(slugId)
      ? "match" : "mismatch";
  } catch {
    return "unknown";
  }
}

// ---------- handler (test-এর জন্য dependency injection) ----------

const DEFAULT_DEPS = {
  rpc, loadSettings, activeKeys, rateLimited, clientIp, cors,
  verifyAdminToken, madrasaIdBySlug,
  fetch: (...args) => fetch(...args),
  timeoutMs: GEMINI_TIMEOUT_MS,
  rateLimit: RATE_LIMIT_PER_MINUTE,
  env: process.env
};

function createHandler(deps) {
  const d = { ...DEFAULT_DEPS, ...(deps || {}) };

  return async (req, res) => {
    if (d.cors(req, res)) return;
    if (req.method !== "POST") {
      return fail(res, 405, "method_not_allowed", ERR.method);
    }
    // Gemini খরচের অপব্যবহার ঠেকাতে হালকা IP সীমা (মিনিটে ১০);
    // আসল দৈনিক সীমা backend-এর ai_scan_consume-এ।
    if (d.rateLimited("ai-scan:" + d.clientIp(req), d.rateLimit, 60 * 1000)) {
      return fail(res, 429, "rate_limited", ERR.rateLimited);
    }

    const parsedBody = parseBody(req);
    if (!parsedBody.body) {
      return fail(res, parsedBody.status, parsedBody.code, parsedBody.error);
    }
    const body = parsedBody.body;

    const token = pickToken(body);
    if (!UUID_RE.test(token)) {
      return fail(res, 401, "unauthorized", ERR.unauthorized);
    }

    // ছবি যাচাই quota খরচের আগে — ভুল ছবিতে দৈনিক সীমা কমবে না
    const image = validateImage(body);
    if (!image.base64) {
      return fail(res, image.status, image.code, image.error);
    }

    // slug optional (app পাঠায়)। থাকলে আগে আকার, তারপর সম্ভব হলে
    // quota খরচের আগেই প্রতিষ্ঠান মেলানো — মিল না হলে 403 slug_mismatch।
    let slug = null;
    if (body.slug !== undefined && body.slug !== null && body.slug !== "") {
      slug = typeof body.slug === "string"
        ? cleanSlug(body.slug.trim().toLowerCase()) : null;
      if (!slug) {
        return fail(res, 403, "slug_mismatch", ERR.slugMismatch);
      }
      if (await slugPreCheck(d, token, slug) === "mismatch") {
        return fail(res, 403, "slug_mismatch", ERR.slugMismatch);
      }
    }

    // key যাচাই quota খরচের আগে (step71, audit ১৩): key না থাকলে/
    // settings পড়া না গেলে consume ডাকাই হয় না, দৈনিক সীমা অক্ষত।
    let settings = null;
    try { settings = await d.loadSettings(); } catch { settings = null; }
    let keys = [];
    try { keys = d.activeKeys(settings, "institute") || []; } catch { keys = []; }
    if (!Array.isArray(keys) || keys.length === 0) {
      return fail(res, 503, "not_configured", ERR.notConfigured);
    }
    const model = pickModel(settings, d.env);

    // module/duty/দৈনিক সীমা যাচাই + quota খরচ এক RPC-তে (service-role)
    let consume;
    try {
      consume = await d.rpc("ai_scan_consume", { p_token: token });
    } catch (e) {
      // service-role env না থাকলে fail-closed (anon-এ ফেরা নয়)
      if (e && e.message === "service_role_missing") {
        return fail(res, 503, "not_configured", ERR.notConfigured);
      }
      return fail(res, 502, "upstream", ERR.upstream);
    }
    if (!consume || typeof consume !== "object") {
      return fail(res, 502, "upstream", ERR.upstream);
    }
    if (consume.ok !== true) {
      const { usage, present } = pickUsage(consume);
      const extra = present ? { usage, ...usage } : undefined;
      switch (consume.code) {
        case "unauthorized":
          return fail(res, 401, "unauthorized",
            rpcErrorText(consume, ERR.unauthorized), extra);
        case "module_off":
          return fail(res, 403, "module_off",
            rpcErrorText(consume, ERR.moduleOff), extra);
        case "duty_required":
          return fail(res, 403, "duty_required",
            rpcErrorText(consume, ERR.dutyRequired), extra);
        case "daily_limit":
          return fail(res, 429, "daily_limit",
            rpcErrorText(consume, ERR.dailyLimit), extra);
        default:
          return fail(res, 502, "upstream", ERR.upstream);
      }
    }
    // consume-এর ফেরত slug দিয়েও মেলানো (আগের যাচাই 'unknown' হলে
    // এটাই শেষ রক্ষা; তখন quota ইতিমধ্যে খরচ হয়ে গেছে — সীমা)।
    // ফেরতে slug না থাকলে token-বাঁধা backend-ই কর্তৃপক্ষ ধরা হয়।
    if (slug && typeof consume.slug === "string" && consume.slug.trim()) {
      if (cleanSlug(consume.slug.trim().toLowerCase()) !== slug) {
        const { usage, present } = pickUsage(consume);
        return fail(res, 403, "slug_mismatch", ERR.slugMismatch,
          present ? { usage, ...usage } : undefined);
      }
    }
    const { usage } = pickUsage(consume);

    // key fallback: HTTP/network ব্যর্থতায় পরের key, কিন্তু মোট সময়
    // একটাই deadline (৪৫s) — timeout হলে আরেক key দিয়ে আবার পুরো
    // সময় নয়, সঙ্গে সঙ্গে ai_timeout। ভুল JSON/schema key-এর দোষ নয়
    // (একই ছবি/মডেলে আবার চেষ্টায় খরচই বাড়বে), তাই সেখানে থামা হয়;
    // আংশিক data কখনো ফেরত যায় না।
    const deadline = Date.now() + d.timeoutMs;
    for (const key of keys) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        return fail(res, 502, "ai_timeout", ERR.aiTimeout);
      }
      const controller = new AbortController();
      let timer = null;
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const err = new Error("ai_timeout");
          err.code = "ai_timeout";
          reject(err);
        }, remaining);
      });
      let result;
      try {
        result = await Promise.race([
          askGeminiVision(d.fetch, key, model, image, controller.signal),
          timeoutPromise
        ]);
      } catch (e) {
        if (e && (e.code === "ai_timeout" || e.name === "AbortError")) {
          return fail(res, 502, "ai_timeout", ERR.aiTimeout);
        }
        continue; // network ব্যর্থতা — পরের key (সময় বাকি থাকলে)
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (result.kind === "ok") {
        const out = { ok: true, students: result.students, usage };
        if (result.students.length === 0) out.message = ERR.noStudents;
        return send(res, 200, out);
      }
      if (result.kind === "bad_output") {
        return fail(res, 502, "ai_failed", ERR.aiFailed);
      }
      // kind === 'http' — পরের key দিয়ে চেষ্টা
    }
    if (Date.now() >= deadline) {
      return fail(res, 502, "ai_timeout", ERR.aiTimeout);
    }
    return fail(res, 502, "ai_failed", ERR.aiFailed);
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
// test hook — production আচরণে এর কোনো ভূমিকা নেই
module.exports._internals = {
  validateImage, normalizeStudents, normalizeMobile, pickModel,
  RESPONSE_SCHEMA, SCAN_PROMPT,
  MAX_IMAGE_BYTES, MAX_BASE64_CHARS, MAX_BODY_CHARS, MAX_STUDENTS
};
