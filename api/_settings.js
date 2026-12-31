// কোম্পানি সেটিংস — সার্ভার-সাইড শেয়ার্ড লাইব্রেরি (ব্রাউজারে যায় না)
// স্টোরেজ: madrasa-system প্রজেক্টের company_settings টেবিলে
// row id='company-settings'। মাইগ্রেশনের সময় পুরোনো school-system-এর
// app_state row শুধু fallback/mirror হিসেবে থাকে (school এখনো মোছা হয়নি)।
// API key AES-256-GCM দিয়ে এনক্রিপ্ট করে রাখা হয়; পাসওয়ার্ড scrypt হ্যাশ।
// এনক্রিপশন সিক্রেট: শুধু SETTINGS_SECRET environment variable থেকে আসবে।
// কোডে কোনো fallback সিক্রেট নেই — env না বসালে এনক্রিপশন/সেশন কাজ করবে না।

const crypto = require("crypto");
const { fetchWithTimeout } = require("./_institute");

// step49: primary URL pinned to madrasa-system; a stale
// SETTINGS_SUPABASE_URL pointing at school-system is ignored.
const PRIMARY_SUPABASE_URL = "https://tqrtftnqtpiawfcqqgqz.supabase.co";
const SUPABASE_URL = PRIMARY_SUPABASE_URL;
const LEGACY_SUPABASE_URL = (process.env.LEGACY_SETTINGS_SUPABASE_URL ||
  "https://pdvulhzpuhxxfpafqbgj.supabase.co").replace(/\/$/, "");
// সেটিংস row-তে পাসওয়ার্ড হ্যাশ ও এনক্রিপ্ট করা Gemini key থাকে, তাই
// anon/publishable key দিয়ে পড়া/লেখা সম্পূর্ণ বন্ধ (অডিট 2026-12-29)।
// মূল key: madrasa-system-এর INSTITUTE_SUPABASE_SERVICE_ROLE_KEY।
// পুরোনো school-system key SETTINGS_SUPABASE_SERVICE_ROLE_KEY শুধু
// মাইগ্রেশন fallback/mirror-এর জন্য; মূল জায়গায় ওটা ব্যবহার হয় না।
function settingsServiceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}
function legacySettingsServiceKey() {
  return process.env.SETTINGS_SUPABASE_SERVICE_ROLE_KEY || "";
}
function hasSettingsServiceKey() {
  return !!settingsServiceKey();
}
const ROW_ID = "company-settings";

function serverSecret() {
  const secret = process.env.SETTINGS_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "SETTINGS_SECRET environment variable is not set (or shorter than 32 characters). " +
        "Set it in Vercel project settings before using super admin / AI support keys."
    );
  }
  return secret;
}

function hasSettingsSecret() {
  const secret = process.env.SETTINGS_SECRET;
  return !!secret && secret.length >= 32;
}

function encKey() {
  return crypto.createHash("sha256").update("niche-campus:" + serverSecret()).digest();
}

function encryptText(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(".");
}

function decryptText(stored) {
  try {
    const [v, ivB, tagB, dataB] = String(stored).split(".");
    if (v !== "v1") return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", encKey(), Buffer.from(ivB, "base64"));
    decipher.setAuthTag(Buffer.from(tagB, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(dataB, "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, stored) {
  if (!stored || !stored.salt || !stored.hash) return false;
  const hash = crypto.scryptSync(password, stored.salt, 64);
  const expected = Buffer.from(stored.hash, "hex");
  return hash.length === expected.length && crypto.timingSafeEqual(hash, expected);
}

// সেশন টোকেন: পাসওয়ার্ড হ্যাশ থেকে derived secret দিয়ে HMAC সাইন করা।
// পাসওয়ার্ড বদলালে পুরনো সেশন নিজে থেকেই অকার্যকর হয়ে যায়।
function sessionSecret(settings) {
  return crypto
    .createHash("sha256")
    .update("session:" + serverSecret() + ":" + (settings.password?.hash || ""))
    .digest();
}

function makeSessionToken(settings) {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000; // ৭ দিন
  const payload = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", sessionSecret(settings)).update(payload).digest("base64url");
  return payload + "." + sig;
}

function verifySessionToken(token, settings) {
  if (!token || !settings.password || !hasSettingsSecret()) return false;
  const [payload, sig] = String(token).split(".");
  if (!payload || !sig) return false;
  const expected = crypto.createHmac("sha256", sessionSecret(settings)).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
}

function defaultSettings() {
  return {
    password: null, // {salt, hash} — HM প্রথমবার নিজে সেট করবেন
    supportEnabled: true,
    model: "gemini-3.5-flash-lite",
    // Pro অ্যাকাউন্টের তালিকা — সংখ্যার কোনো সীমা নেই, "Add Account" দিয়ে বাড়ানো যায়।
    // প্রতিটি: {id, label, enabled, keyEnc, last4}
    accounts: []
  };
}

async function sbFetch(baseUrl, key, path, options = {}) {
  if (!key) throw new Error("settings_service_role_missing");
  // timeout (step71): settings পড়া chat/teach/voice/ai-scan-এর
  // quota-র আগের ধাপ — ঝুলে থাকলে পুরো অনুরোধ আটকে থাকে।
  return fetchWithTimeout(baseUrl + path, {
    ...options,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  }, 10000);
}

async function loadRaw(baseUrl, key, table) {
  const r = await sbFetch(baseUrl, key,
    `/rest/v1/${table}?id=eq.${ROW_ID}&select=data`);
  if (!r.ok) throw new Error("storage_read_failed_" + r.status);
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows[0].data || {};
}

async function saveRaw(baseUrl, key, table, settings) {
  const r = await sbFetch(baseUrl, key, `/rest/v1/${table}`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id: ROW_ID, data: settings, updated_at: new Date().toISOString()
    })
  });
  if (!r.ok) throw new Error("storage_write_failed_" + r.status);
}

// সেটিংস পড়া। মূল madrasa-system row না থাকলে পুরোনো school-system
// row পড়ে মূল জায়গায় কপি করা হয় (একবারের মাইগ্রেশন)। দুই জায়গাতেই
// row না থাকলে null (প্রথম সেটআপ বাকি)।
async function loadSettings() {
  let data = null;
  let primaryError = null;
  if (settingsServiceKey()) {
    try {
      data = await loadRaw(SUPABASE_URL, settingsServiceKey(),
        "company_settings");
    } catch (e) { primaryError = e; }
  }
  const primaryUsable = !!(data && data.password && data.password.hash);
  if (!primaryUsable && legacySettingsServiceKey()) {
    const legacy = await loadRaw(LEGACY_SUPABASE_URL,
      legacySettingsServiceKey(), "app_state");
    if (legacy && legacy.password && legacy.password.hash) {
      data = legacy;
      if (settingsServiceKey() && !primaryError) {
        // কপি ব্যর্থ হলেও (যেমন SQL এখনো চালানো হয়নি) পুরোনো row
        // দিয়েই চলবে; পরের load/save-এ আবার চেষ্টা হবে।
        try {
          await saveRaw(SUPABASE_URL, settingsServiceKey(),
            "company_settings", legacy);
        } catch {}
      }
    }
  }
  if (!data || !data.password || !data.password.hash) {
    if (primaryError && !legacySettingsServiceKey()) throw primaryError;
    return null;
  }
  const base = defaultSettings();
  // পুরনো slots ফরম্যাট থাকলে accounts-এ রূপান্তর
  let accounts = Array.isArray(data.accounts) ? data.accounts : null;
  if (!accounts && Array.isArray(data.slots)) {
    accounts = data.slots
      .filter((s) => s && s.keyEnc)
      .map((s, i) => ({
        id: "acc-" + (i + 1),
        label: s.label || "অ্যাকাউন্ট " + (i + 1),
        enabled: s.enabled !== false,
        keyEnc: s.keyEnc,
        last4: s.last4 || null
      }));
  }
  return { ...base, ...data, accounts: accounts || [] };
}

async function saveSettings(settings) {
  // মূল জায়গায় সেভ বাধ্যতামূলক; ব্যর্থ হলে সৎ error।
  await saveRaw(SUPABASE_URL, settingsServiceKey(),
    "company_settings", settings);
  // Rollback নিরাপত্তা: পুরোনো school-system-এ mirror (best-effort)।
  // school মুছে ফেলার পর এই ধাপ নিজে থেকেই ব্যর্থ হয়ে উপেক্ষিত হবে;
  // তখন SETTINGS_SUPABASE_SERVICE_ROLE_KEY env-ও সরিয়ে দেওয়া যাবে।
  if (legacySettingsServiceKey()) {
    try {
      await saveRaw(LEGACY_SUPABASE_URL, legacySettingsServiceKey(),
        "app_state", settings);
    } catch {}
  }
}

// ব্রাউজারে পাঠানোর মতো নিরাপদ রূপ — আসল key কখনো যায় না, শুধু শেষ ৪ অক্ষর।
function publicSettings(settings) {
  return {
    supportEnabled: settings.supportEnabled !== false,
    model: settings.model || "gemini-3.5-flash-lite",
    accounts: (settings.accounts || []).map((a) => ({
      id: a.id,
      label: a.label,
      enabled: a.enabled !== false,
      hasKey: !!a.keyEnc,
      last4: a.last4 || null
    }))
  };
}

// চ্যাটের জন্য সক্রিয় key-গুলো (সার্ভারেই থাকে): চালু অ্যাকাউন্টগুলোর key
// তালিকার ক্রমে (প্রথমটা ব্যর্থ হলে পরেরটা fallback), শেষে env fallback।
// scope: "shop" (দোকানের সহকারী) হলে supportEnabled বন্ধ মানে সব বন্ধ —
// env key দিয়েও চলবে না। "institute" (প্রতিষ্ঠানের সহকারী/হাজিরা ভয়েস)
// হলে দোকানের সুইচে প্রতিষ্ঠান বন্ধ হবে না; প্রতিষ্ঠানের নিজের
// active/quota যাচাই কলারই করে। settings পড়া না গেলে (null) শুধু
// env fallback থাকে, যাতে স্টোরেজ ডাউন হলেও সহকারী পুরো না মরে।
function activeKeys(settings, scope) {
  if (settings && scope !== "institute" &&
      settings.supportEnabled === false) {
    return [];
  }
  const keys = [];
  if (settings) {
    for (const account of settings.accounts || []) {
      if (account.enabled !== false && account.keyEnc) {
        const key = decryptText(account.keyEnc);
        if (key) keys.push(key);
      }
    }
  }
  if (process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  return keys;
}

module.exports = {
  hasSettingsSecret,
  hasSettingsServiceKey,
  encryptText,
  decryptText,
  hashPassword,
  verifyPassword,
  makeSessionToken,
  verifySessionToken,
  defaultSettings,
  loadSettings,
  saveSettings,
  publicSettings,
  activeKeys
};
