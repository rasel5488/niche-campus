// সুপার অ্যাডমিন এন্ডপয়েন্ট — লগইন, প্রথম সেটআপ, API key সেভ/মুছা, সাপোর্ট অন/অফ
// পাসওয়ার্ড HM নিজে প্রথমবার সেট করেন; এখানে কোনো পাসওয়ার্ড হার্ডকোড নেই।
// API key ব্রাউজারে ফেরত যায় না — শুধু শেষ ৪ অক্ষর দেখানো হয়।

const {
  hasSettingsSecret,
  encryptText,
  hashPassword,
  verifyPassword,
  makeSessionToken,
  verifySessionToken,
  defaultSettings,
  loadSettings,
  saveSettings,
  publicSettings,
  hasSettingsServiceKey
} = require("./_settings");
const { rateLimited, clientIp, jsonBody, badJson } =
  require("./_institute");

const COOKIE = "nc_super_admin";

function getCookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function setSessionCookie(res, token) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`
  );
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!hasSettingsSecret()) {
    return res.status(503).json({
      error: "settings_secret_missing",
      message:
        "SETTINGS_SECRET environment variable বসানো হয়নি। Vercel প্রজেক্ট সেটিংসে কমপক্ষে ৩২ অক্ষরের একটি সিক্রেট বসিয়ে আবার ডিপ্লয় করুন।"
    });
  }
  if (!hasSettingsServiceKey()) {
    return res.status(503).json({
      error: "settings_service_role_missing",
      message:
        "INSTITUTE_SUPABASE_SERVICE_ROLE_KEY environment variable বসানো হয়নি। " +
        "Vercel প্রজেক্ট সেটিংসে madrasa-system Supabase-এর service-role key বসিয়ে আবার ডিপ্লয় করুন।"
    });
  }
  let settings;
  try {
    settings = await loadSettings();
  } catch {
    return res.status(503).json({
      error: "storage_unavailable",
      message: "স্টোরেজে পৌঁছানো যাচ্ছে না। Supabase সেটআপ ঠিক আছে কিনা দেখুন (README দেখুন)।"
    });
  }

  const setupDone = !!(settings && settings.password);
  const loggedIn = setupDone && verifySessionToken(getCookie(req, COOKIE), settings);

  if (req.method === "GET") {
    return res.status(200).json({
      setupDone,
      loggedIn,
      settings: loggedIn ? publicSettings(settings) : null
    });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });

  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const body = parsed.body;
  const action = body.action;

  try {
    // brute-force সুরক্ষা: লগইন/সেটআপ/পাসওয়ার্ড বদল — IP প্রতি
    // ১৫ মিনিটে ১০ চেষ্টা (instance-ভিত্তিক; ভুল চেষ্টায় বাড়তি দেরি
    // আগের মতোই আছে)
    if (action === "login" || action === "setup" ||
        action === "change_password") {
      if (rateLimited("super-auth:" + clientIp(req), 10, 15 * 60 * 1000)) {
        return res.status(429).json({
          error: "rate_limited",
          message: "অনেকবার চেষ্টা হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।"
        });
      }
    }

    // ---- প্রথম সেটআপ: HM নিজের পাসওয়ার্ড বসান ----
    if (action === "setup") {
      if (setupDone) return res.status(400).json({ error: "already_setup", message: "পাসওয়ার্ড আগেই সেট করা আছে। লগইন করুন।" });
      const password = String(body.password || "");
      if (password.length < 12)
        return res.status(400).json({ error: "weak_password", message: "পাসওয়ার্ড কমপক্ষে ১২ অক্ষরের দিন।" });
      settings = settings || defaultSettings();
      settings.password = hashPassword(password);
      await saveSettings(settings);
      setSessionCookie(res, makeSessionToken(settings));
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    // ---- লগইন ----
    if (action === "login") {
      if (!setupDone) return res.status(400).json({ error: "not_setup", message: "আগে পাসওয়ার্ড সেট করুন।" });
      const password = String(body.password || "");
      if (!verifyPassword(password, settings.password)) {
        await new Promise((r) => setTimeout(r, 800)); // ভুল চেষ্টা ধীর করা
        return res.status(401).json({ error: "wrong_password", message: "পাসওয়ার্ড মেলেনি।" });
      }
      setSessionCookie(res, makeSessionToken(settings));
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    if (action === "logout") {
      clearSessionCookie(res);
      return res.status(200).json({ ok: true });
    }

    // ---- এর পরের সব কাজে লগইন লাগবে ----
    if (!loggedIn) return res.status(401).json({ error: "not_logged_in", message: "আগে লগইন করুন।" });

    // ---- নতুন Pro অ্যাকাউন্ট যোগ (সংখ্যার সীমা নেই) ----
    if (action === "add_account") {
      const label = String(body.label || "").trim().slice(0, 80);
      const key = String(body.key || "").trim();
      if (!label)
        return res.status(400).json({ error: "bad_label", message: "অ্যাকাউন্টের নাম দিন।" });
      if (key.length < 10)
        return res.status(400).json({ error: "bad_key", message: "API key ঠিকমতো বসান।" });
      settings.accounts.push({
        id: "acc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
        label,
        enabled: true,
        keyEnc: encryptText(key),
        last4: key.slice(-4)
      });
      await saveSettings(settings);
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    // ---- অ্যাকাউন্টের key বদলানো ----
    if (action === "replace_key") {
      const account = settings.accounts.find((a) => a.id === body.id);
      const key = String(body.key || "").trim();
      if (!account) return res.status(404).json({ error: "not_found", message: "অ্যাকাউন্ট পাওয়া যায়নি।" });
      if (key.length < 10)
        return res.status(400).json({ error: "bad_key", message: "API key ঠিকমতো বসান।" });
      account.keyEnc = encryptText(key);
      account.last4 = key.slice(-4);
      account.enabled = true;
      await saveSettings(settings);
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    // ---- অ্যাকাউন্ট মুছে ফেলা ----
    if (action === "remove_account") {
      const before = settings.accounts.length;
      settings.accounts = settings.accounts.filter((a) => a.id !== body.id);
      if (settings.accounts.length === before)
        return res.status(404).json({ error: "not_found", message: "অ্যাকাউন্ট পাওয়া যায়নি।" });
      await saveSettings(settings);
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    if (action === "update") {
      if (typeof body.supportEnabled === "boolean") settings.supportEnabled = body.supportEnabled;
      if (typeof body.model === "string" && body.model.trim())
        settings.model = body.model.trim().slice(0, 100);
      // প্রতিটি অ্যাকাউন্টের চালু/বন্ধ ও নাম বদল
      if (body.accountId) {
        const account = settings.accounts.find((a) => a.id === body.accountId);
        if (account) {
          if (typeof body.enabled === "boolean") account.enabled = body.enabled;
          if (typeof body.label === "string" && body.label.trim())
            account.label = body.label.trim().slice(0, 80);
        }
      }
      await saveSettings(settings);
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    if (action === "change_password") {
      const current = String(body.currentPassword || "");
      const next = String(body.newPassword || "");
      if (!verifyPassword(current, settings.password)) {
        await new Promise((r) => setTimeout(r, 800));
        return res.status(401).json({ error: "wrong_password", message: "বর্তমান পাসওয়ার্ড মেলেনি।" });
      }
      if (next.length < 12)
        return res.status(400).json({ error: "weak_password", message: "নতুন পাসওয়ার্ড কমপক্ষে ১২ অক্ষরের দিন।" });
      settings.password = hashPassword(next);
      await saveSettings(settings);
      setSessionCookie(res, makeSessionToken(settings));
      return res.status(200).json({ ok: true, settings: publicSettings(settings) });
    }

    return res.status(400).json({ error: "unknown_action" });
  } catch {
    return res.status(503).json({
      error: "storage_unavailable",
      message: "সেভ করা যায়নি। স্টোরেজ সেটআপ দেখুন (README দেখুন)।"
    });
  }
};
