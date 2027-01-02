// প্রতিষ্ঠান registration — email code (Vercel Serverless, step57)
// Rasel-এর নিয়ম ২০২৬-১২-৩০: form submit হলে দেওয়া email-এ
// code যাবে, code বসালে তবেই আবেদন কর্তৃপক্ষের কাছে পৌঁছাবে,
// ভুয়া registration আটকাতে। এই ধাপে প্রতিষ্ঠান live/approve
// নয় — শুধু আবেদন জমা (pending), super-admin পরের ধাপে।
//
// ডাক: POST /api/lead (পুরনো /api/registration rewrite হয়ে আসে)
//   { action: "request_code", ...form field }  -> code email-এ
//   { action: "resend_code", registration_id } -> আবার code
//   { action: "verify_code", registration_id, code } -> আবেদন জমা
// Code বানায়/যাচাই করে DB-র registration_* RPC — শুধু
// service_role ডাকতে পারে। Code browser-এ কখনো ফেরত যায় না,
// PIN/code log হয় না, DB-তে দুটোই hash হয়ে থাকে।
// Email যায় step44-এর একই ব্যবস্থায়: RESEND_API_KEY অথবা
// BREVO_API_KEY + MAIL_FROM (no-reply@pathangon.com)।

const { rpc, rateLimited, clientIp, cors, jsonBody, badJson } =
  require("./_institute");

const FIELDS = [
  "institution_name", "institution_type", "district", "upazila",
  "address", "student_count", "head_name", "mobile", "email",
  "template", "pin"
];

function mailConfig() {
  const from = String(process.env.MAIL_FROM || "").trim() ||
    "পাঠাঙ্গন <no-reply@pathangon.com>";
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

function mailBody(code) {
  const subject = "পাঠাঙ্গন রেজিস্ট্রেশনের কোড: " + code;
  const lines = [
    "আসসালামু আলাইকুম।",
    "",
    "পাঠাঙ্গনে প্রতিষ্ঠান রেজিস্ট্রেশন সম্পূর্ণ করার কোড:",
    "",
    code,
    "",
    "কোডটি রেজিস্ট্রেশন পেজে বসান। কোডটির মেয়াদ ১০ মিনিট।",
    "কোডটি কাউকে বলবেন না।",
    "আপনি রেজিস্ট্রেশন না করে থাকলে এই ইমেইলটি উপেক্ষা করুন।",
    "",
    "— পাঠাঙ্গন (pathangon.com)"
  ];
  return { subject, text: lines.join("\n") };
}

async function sendMail(cfg, to, code) {
  const { subject, text } = mailBody(code);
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

function fail(res, status, code, error, extra) {
  return res.status(status).json(
    Object.assign({ ok: false, code, error }, extra || {}));
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST")
    return fail(res, 405, "method", "ভুল অনুরোধ।");
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const body = parsed.body;
  const action = String(body.action || "");
  const ip = clientIp(req);

  if (action === "verify_code") {
    if (rateLimited("regverify:" + ip, 20, 15 * 60 * 1000))
      return fail(res, 429, "rate_limited",
        "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।");
    const id = String(body.registration_id || "").trim();
    const code = String(body.code || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id) || !code)
      return fail(res, 400, "bad_request", "Email-এর কোডটি বসান।");
    let out;
    try {
      out = await rpc("registration_verify_code",
        { p_registration_id: id, p_code: code });
    } catch (_) {
      return fail(res, 502, "upstream",
        "যাচাই করা যায়নি। আবার চেষ্টা করুন।");
    }
    if (!out || out.ok !== true)
      return fail(res, 400, (out && out.code) || "rejected",
        (out && out.error) || "কোড মেলেনি।",
        out && out.attempts_left !== undefined
          ? { attempts_left: out.attempts_left } : null);
    return res.status(200).json({ ok: true, submitted: true });
  }

  if (action !== "request_code" && action !== "resend_code")
    return fail(res, 400, "bad_action", "ভুল অনুরোধ।");

  // code পাঠানো: IP + email/mobile দুই দিকেই সীমা, যাতে অন্যের
  // email-এ বারবার code পাঠিয়ে হয়রানি করা না যায়।
  const emailKey = String(body.email || "").trim().toLowerCase();
  const mobileKey = String(body.mobile || "").replace(/[^0-9]/g, "");
  if (rateLimited("regcode:ip:" + ip, 10, 60 * 60 * 1000) ||
      (emailKey && rateLimited("regcode:email:" + emailKey, 5, 60 * 60 * 1000)) ||
      (mobileKey && rateLimited("regcode:mobile:" + mobileKey, 5, 60 * 60 * 1000)))
    return fail(res, 429, "rate_limited",
      "অনেকবার কোড চাওয়া হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।");

  const cfg = mailConfig();
  if (!cfg)
    return fail(res, 503, "email_not_configured",
      "ইমেইল পাঠানো এখনো চালু হয়নি। কর্তৃপক্ষের সঙ্গে যোগাযোগ করুন।");

  let issued;
  try {
    if (action === "resend_code") {
      const id = String(body.registration_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(id))
        return fail(res, 400, "bad_request",
          "আবেদনটি পাওয়া যাচ্ছে না। আবার form পূরণ করুন।");
      issued = await rpc("registration_resend_code",
        { p_registration_id: id });
    } else {
      const payload = {};
      for (const f of FIELDS)
        payload[f] = body[f] === undefined ? "" : String(body[f]);
      issued = await rpc("registration_request_code", { p: payload });
    }
  } catch (_) {
    return fail(res, 502, "upstream",
      "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।");
  }
  if (!issued || issued.ok !== true)
    return fail(res, 400, (issued && issued.code) || "rejected",
      (issued && issued.error) || "কোড পাঠানো যায়নি।",
      issued && issued.registration_id
        ? { registration_id: issued.registration_id,
            email: issued.email,
            resumed: issued.resumed === true }
        : null);

  // step90: referral code থাকলে আবেদনে affiliate বসানো
  if (action === "request_code" && String(body.ref_code || "").trim()) {
    try { await rpc("affiliate_attach_registration",
      { p_registration_id: issued.registration_id,
        p_ref_code: String(body.ref_code).trim().toLowerCase() }); }
    catch (_) { /* affiliate বসানো ব্যর্থ হলে registration আটকাবে না */ }
  }
  try {
    await sendMail(cfg, issued.email, issued.code);
  } catch (_) {
    // step72: email যায়নি বলে code_send_count ফেরত — mail-এর
    // ব্যর্থতায় আবেদনকারীর সীমা পুড়বে না, সঙ্গে সঙ্গে আবার
    // পাঠানো যাবে। ফেরত ব্যর্থ হলেও mail_failed উত্তরই যাবে।
    try {
      await rpc("registration_mail_failed",
        { p_registration_id: issued.registration_id });
    } catch (_) { /* count ফেরত না হলেও উত্তর একই */ }
    return fail(res, 502, "mail_failed",
      "ইমেইল পাঠানো যায়নি। আবার কোড পাঠান।",
      { registration_id: issued.registration_id,
        email: issued.email,
        resumed: issued.resumed === true });
  }
  return res.status(200).json({
    ok: true, sent: true,
    registration_id: issued.registration_id, email: issued.email,
    // step71: অসমাপ্ত আগের আবেদনই চলছে কিনা UI জানবে
    resumed: issued.resumed === true
  });
};

// টেস্টের জন্য
module.exports.mailConfig = mailConfig;
module.exports.parseFrom = parseFrom;
module.exports.mailBody = mailBody;
