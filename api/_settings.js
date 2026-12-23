// কোম্পানি সেটিংস — সার্ভার-সাইড শেয়ার্ড লাইব্রেরি (ব্রাউজারে যায় না)
// স্টোরেজ: HM-এর Supabase "school-system" প্রজেক্টের app_state টেবিলে
// আলাদা row id='company-settings' (স্কুলের id='main' row-এ হাত দেওয়া হয় না)।
// API key AES-256-GCM দিয়ে এনক্রিপ্ট করে রাখা হয়; পাসওয়ার্ড scrypt হ্যাশ।
// এনক্রিপশন সিক্রেট: শুধু SETTINGS_SECRET environment variable থেকে আসবে।
// কোডে কোনো fallback সিক্রেট নেই — env না বসালে এনক্রিপশন/সেশন কাজ করবে না।

const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://pdvulhzpuhxxfpafqbgj.supabase.co";
// Publishable (anon) key — এটি পাবলিক key, স্কুল সাইটেও আছে; service-role নয়।
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY || "sb_publishable_1RU_7PaJq-4cSceBtEl3bw_Kj6MrwLY";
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

async function sbFetch(path, options = {}) {
  return fetch(SUPABASE_URL + path, {
    ...options,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: "Bearer " + SUPABASE_ANON_KEY,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
}

// সেটিংস পড়া। row না থাকলে null (প্রথম সেটআপ বাকি)।
// স্টোরেজে পৌঁছানো না গেলে error throw করে — কলার সৎ বার্তা দেখাবে।
async function loadSettings() {
  const r = await sbFetch(`/rest/v1/app_state?id=eq.${ROW_ID}&select=data`);
  if (!r.ok) throw new Error("storage_read_failed_" + r.status);
  const rows = await r.json();
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const data = rows[0].data || {};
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
  const r = await sbFetch(`/rest/v1/app_state`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: ROW_ID, data: settings, updated_at: new Date().toISOString() })
  });
  if (!r.ok) throw new Error("storage_write_failed_" + r.status);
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
function activeKeys(settings) {
  const keys = [];
  if (settings && settings.supportEnabled !== false) {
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
