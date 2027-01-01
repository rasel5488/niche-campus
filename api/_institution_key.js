// প্রতিষ্ঠানের নিজের Gemini API key — শেয়ার্ড সার্ভার লাইব্রেরি
// (step79, ২০২৭-০১-০১; ব্রাউজারে যায় না)
//
// নিয়ম (রাসেল ভাই): প্রতিষ্ঠানের সহকারী (চ্যাট+ভয়েস) ও
// অভিভাবক AI কল চলবে ওই প্রতিষ্ঠানের নিজের key/quota-তে।
// PathAngon-এর shared key দিয়ে প্রতিষ্ঠানের কাজ চলবে না —
// key না থাকলে সৎ বার্তা, নীরব fallback নয়। দোকানের
// (pathangon.com) সহকারী আগের মতোই PathAngon-এর key-তে।
//
// Key রাখা: institution_ai_keys টেবিলে AES-256-GCM এনক্রিপ্ট
// করে (company_settings-এর একই SETTINGS_SECRET ধাঁচ)।
// টেবিল শুধু service_role; key কখনো ব্রাউজার/অ্যাপে ফেরত
// যায় না — শুধু আছে/নেই ও শেষ পরীক্ষার ফল।

const { encryptText, decryptText } = require("./_settings");
const { fetchWithTimeout, madrasaIdBySlug } = require("./_institute");

const INSTITUTE_SUPABASE_URL =
  process.env.INSTITUTE_SUPABASE_URL ||
  process.env.LEAD_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co";

// মডেল: text Flash Lite (HM-এর AI Studio-তে 500/day),
// Live gemini-3.8-live (Unlimited RPM/RPD, 65K TPM তালিকায়;
// Gemini Live 1 মাত্র 20/day — ওটা নয়)। env দিয়ে বদলানো যায়।
const TEXT_MODEL =
  process.env.GEMINI_INSTITUTE_TEXT_MODEL || "gemini-3.5-flash-lite";
const LIVE_MODEL =
  process.env.GEMINI_INSTITUTE_LIVE_MODEL || "gemini-3.8-live";

const NO_KEY_MESSAGE =
  "এই প্রতিষ্ঠানের সহকারী এখনো চালু হয়নি। প্রতিষ্ঠানের " +
  "অ্যাডমিন প্যানেল থেকে নিজের Gemini API key বসালে সহকারী " +
  "চালু হবে।";

function serviceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}

async function sb(path, options) {
  const key = serviceKey();
  if (!key) throw new Error("service_role_missing");
  const r = await fetchWithTimeout(
    INSTITUTE_SUPABASE_URL.replace(/\/$/, "") + path,
    {
      ...(options || {}),
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        ...((options && options.headers) || {})
      }
    },
    10000
  );
  return r;
}

// প্রতিষ্ঠানের key সার্ভারেই খুলে আনা (decrypt)। না থাকলে null।
async function loadInstitutionKey(madrasaId) {
  if (!madrasaId) return null;
  const r = await sb(
    "/rest/v1/institution_ai_keys?madrasa_id=eq." +
      encodeURIComponent(madrasaId) +
      "&select=key_enc,last_check_ok"
  );
  if (!r.ok) throw new Error("key_read_failed_" + r.status);
  const rows = await r.json();
  const row = Array.isArray(rows) && rows[0];
  if (!row || !row.key_enc) return null;
  return decryptText(row.key_enc);
}

async function loadInstitutionKeyBySlug(slug) {
  const madrasaId = await madrasaIdBySlug(slug);
  if (!madrasaId) return { madrasaId: null, key: null };
  const key = await loadInstitutionKey(madrasaId);
  return { madrasaId, key };
}

// key পরীক্ষা: Gemini models তালিকা ডাকা হয় (generation নয়,
// তাই quota প্রায় খরচ হয় না)। Text ও Live মডেল দুটোই
// তালিকায় আছে কিনা দেখা হয়; না থাকলেও key চলতে পারে
// (তালিকা বদলায়), তাই সেটা সতর্কতা, বাতিল নয়।
async function validateGeminiKey(apiKey, fetchImpl) {
  const f = fetchImpl || fetchWithTimeout;
  let r;
  try {
    r = await f(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
      { headers: { "x-goog-api-key": apiKey } },
      10000
    );
  } catch {
    return { ok: false, code: "network",
      message_bn: "Gemini-তে পৌঁছানো যায়নি। আবার চেষ্টা করুন।" };
  }
  if (!r.ok) {
    // Google-এর আসল কারণ পড়া (key কখনো log/ফেরত নয়):
    // ভুল key, API বন্ধ, quota — আলাদা বাংলা বার্তা।
    let gStatus = "", gMsg = "";
    try {
      const e = await r.json();
      gStatus = String((e && e.error && e.error.status) || "");
      gMsg = String((e && e.error && e.error.message) || "");
    } catch { /* body না থাকলে status দিয়েই */ }
    if (/API_KEY_INVALID|API key not valid/i.test(gStatus + " " + gMsg) ||
        r.status === 401) {
      return { ok: false, code: "bad_key",
        message_bn: "এই API key ঠিক নয়। Google AI Studio থেকে " +
          "key-টা আবার কপি করে বসান।" };
    }
    if (r.status === 403 ||
        /PERMISSION_DENIED|SERVICE_DISABLED|has not been used/i
          .test(gStatus + " " + gMsg)) {
      return { ok: false, code: "key_no_permission",
        message_bn: "key ঠিক আছে, কিন্তু এই key-র project-এ " +
          "Gemini API চালু নেই। Google AI Studio-তে key বানানো " +
          "project-এ Gemini API enable করে আবার চেষ্টা করুন।" };
    }
    if (r.status === 429 || /RESOURCE_EXHAUSTED/i.test(gStatus)) {
      return { ok: false, code: "key_quota",
        message_bn: "key ঠিক আছে, কিন্তু এখন quota শেষ/সীমা " +
          "ছাড়িয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।" };
    }
    return { ok: false, code: "upstream_" + r.status,
      message_bn: "key পরীক্ষা করা যায়নি (Gemini " + r.status +
        (gStatus ? ", " + gStatus : "") + ")। আবার চেষ্টা করুন।" };
  }
  let names = [];
  try {
    const data = await r.json();
    names = (data.models || []).map((m) =>
      String(m.name || "").replace(/^models\//, ""));
  } catch { names = []; }
  const hasText = names.includes(TEXT_MODEL);
  const hasLive = names.includes(LIVE_MODEL);
  return {
    ok: true,
    hasText,
    hasLive,
    note: hasText && hasLive
      ? "key ঠিক আছে; চ্যাট ও ভয়েস মডেল দুটোই পাওয়া গেছে।"
      : "key ঠিক আছে" +
        (!hasText ? "; চ্যাট মডেল তালিকায় দেখা যায়নি" : "") +
        (!hasLive ? "; ভয়েস মডেল তালিকায় দেখা যায়নি" : "") +
        " — কল/চ্যাটে সমস্যা হলে AI Studio-তে মডেল চালু আছে কিনা দেখুন।"
  };
}

// key আকার যাচাই (Google AI Studio key সাধারণত AIza... বা
// নতুন AQ. ধাঁচের; কঠোর আকার বেঁধে আসল key আটকানো নয়)।
function keyShapeOk(apiKey) {
  const k = String(apiKey || "").trim();
  return k.length >= 20 && k.length <= 200 &&
    !/\s/.test(k);
}

async function saveInstitutionKey(madrasaId, apiKey, check, userId) {
  const r = await sb("/rest/v1/institution_ai_keys", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      madrasa_id: madrasaId,
      key_enc: encryptText(apiKey),
      last_check_ok: !!(check && check.ok),
      last_check_at: new Date().toISOString(),
      last_check_note: (check && check.note) || "",
      updated_at: new Date().toISOString(),
      updated_by: userId || null
    })
  });
  if (!r.ok) throw new Error("key_save_failed_" + r.status);
}

async function deleteInstitutionKey(madrasaId) {
  const r = await sb(
    "/rest/v1/institution_ai_keys?madrasa_id=eq." +
      encodeURIComponent(madrasaId),
    { method: "DELETE" }
  );
  if (!r.ok) throw new Error("key_delete_failed_" + r.status);
}

module.exports = {
  TEXT_MODEL,
  LIVE_MODEL,
  NO_KEY_MESSAGE,
  loadInstitutionKey,
  loadInstitutionKeyBySlug,
  validateGeminiKey,
  keyShapeOk,
  saveInstitutionKey,
  deleteInstitutionKey
};
