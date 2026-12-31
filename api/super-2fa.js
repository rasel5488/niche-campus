// সব অ্যাডমিনের লগইনের ইমেইল কোড পাঠানো (Vercel Serverless, step44)
// সুপার + মুহতামিম/হিসাবরক্ষক/শিক্ষক; কোড শুধু ওই অ্যাডমিনের
// নিজের সংরক্ষিত ইমেইলেই যায় (DB মিলিয়ে দেখে)।
// রাসেলের নির্দেশ ২০২৬-১২-২৯: নম্বর + পাসওয়ার্ড মিললে ইমেইল
// চাইবে, ইমেইল দিলে ওই ইমেইলে ৬ সংখ্যার কোড যাবে।
//
// ডাক: POST /api/super-2fa { challenge_id, email }
// challenge আসে app_login (লগইন) বা super_2fa_enroll_start
// (প্যানেল থেকে চালু করা) থেকে। কোড বানায় DB-র
// super_2fa_issue — শুধু service_role ডাকতে পারে, তাই এই
// endpoint ছাড়া কেউ কোড পাবে না। ইমেইল সংরক্ষিত ইমেইলের
// সঙ্গে না মিললে DB কোডই বানাবে না।
//
// দরকারি env (Vercel niche-campus project-এ, কোডে নয়):
//   INSTITUTE_SUPABASE_SERVICE_ROLE_KEY — আগেই বসানো আছে
//     (hajira-voice-এর জন্য)।
//   RESEND_API_KEY অথবা BREVO_API_KEY — যেকোনো একটা।
//   MAIL_FROM — পাঠানোর ঠিকানা, যেমন
//     "পাঠাঙ্গন <no-reply@pathangon.com>" (Resend-এ ডোমেইন
//     যাচাই করা লাগবে) অথবা Brevo-তে যাচাই করা নিজের ইমেইল।
// env না থাকলে কোড বানানোর আগেই 503 ফেরত যাবে, যাতে
// সেটআপ শেষ না হওয়া পর্যন্ত কেউ লগইনে আটকে না যায়।

const { rateLimited, clientIp, cors, jsonBody, badJson } =
  require("./_institute");

const SUPABASE_URL = (
  process.env.INSTITUTE_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co"
).replace(/\/$/, "");

function serviceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}

function mailConfig() {
  const from = String(process.env.MAIL_FROM || "").trim();
  if (!from) return null;
  if (process.env.RESEND_API_KEY)
    return { provider: "resend", key: process.env.RESEND_API_KEY, from };
  if (process.env.BREVO_API_KEY)
    return { provider: "brevo", key: process.env.BREVO_API_KEY, from };
  return null;
}

function parseFrom(from) {
  const m = from.match(/^\s*(.*?)\s*<\s*([^>]+)\s*>\s*$/);
  if (m) return { name: m[1] || "পাঠাঙ্গন", email: m[2].trim() };
  return { name: "পাঠাঙ্গন", email: from.trim() };
}

function mailBody(code, purpose) {
  const subject = "পাঠাঙ্গন লগইনের কোড: " + code;
  const lines = [
    "আসসালামু আলাইকুম।",
    "",
    purpose === "enroll"
      ? "পাঠাঙ্গনে ইমেইল কোড চালু করার কোড:"
      : "পাঠাঙ্গন লগইনের কোড:",
    "",
    code,
    "",
    "কোডটির মেয়াদ ১০ মিনিট। কোডটি কাউকে বলবেন না।",
    "আপনি লগইন না করে থাকলে এই ইমেইলটি উপেক্ষা করুন এবং",
    "নিজের পাসওয়ার্ড বদলে ফেলুন।",
    "",
    "— পাঠাঙ্গন (pathangon.com)"
  ];
  return { subject, text: lines.join("\n") };
}

async function sendMail(cfg, to, code, purpose) {
  const { subject, text } = mailBody(code, purpose);
  if (cfg.provider === "resend") {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + cfg.key
      },
      body: JSON.stringify({ from: cfg.from, to: [to], subject, text })
    });
    if (!r.ok) throw new Error("resend_" + r.status);
    return;
  }
  const sender = parseFrom(cfg.from);
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "api-key": cfg.key
    },
    body: JSON.stringify({
      sender, to: [{ email: to }], subject, textContent: text
    })
  });
  if (!r.ok) throw new Error("brevo_" + r.status);
}

async function issueCode(challengeId, email) {
  const key = serviceKey();
  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/super_2fa_issue", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      Authorization: "Bearer " + key
    },
    body: JSON.stringify({ p_challenge_id: challengeId, p_email: email })
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { /* ignore */ }
  if (!r.ok) throw new Error("supabase_" + r.status);
  return data;
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST")
    return res.status(405).json({ ok: false, error: "method" });
  if (rateLimited("super2fa:" + clientIp(req), 10, 15 * 60 * 1000))
    return res.status(429).json({
      ok: false, code: "rate_limited",
      error: "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।"
    });
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const body = parsed.body;
  const challengeId = String(body.challenge_id || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !email)
    return res.status(400).json({
      ok: false, code: "bad_request",
      error: "ইমেইল ঠিকানা দিন।"
    });
  const cfg = mailConfig();
  if (!cfg || !serviceKey())
    return res.status(503).json({
      ok: false, code: "email_not_configured",
      error: "ইমেইল পাঠানো এখনো চালু হয়নি। সেটআপ শেষ হলে কোড যাবে।"
    });
  let issued;
  try {
    issued = await issueCode(challengeId, email);
  } catch (_) {
    return res.status(502).json({
      ok: false, code: "upstream",
      error: "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।"
    });
  }
  if (!issued || issued.ok !== true)
    return res.status(400).json({
      ok: false, code: (issued && issued.code) || "rejected",
      error: (issued && issued.error) || "কোড পাঠানো যায়নি।"
    });
  try {
    await sendMail(cfg, issued.email, issued.code, issued.purpose);
  } catch (_) {
    return res.status(502).json({
      ok: false, code: "mail_failed",
      error: "ইমেইল পাঠানো যায়নি। এক মিনিট পর আবার কোড পাঠান।"
    });
  }
  return res.status(200).json({ ok: true, sent: true });
};

// টেস্টের জন্য
module.exports.mailConfig = mailConfig;
module.exports.parseFrom = parseFrom;
module.exports.mailBody = mailBody;
