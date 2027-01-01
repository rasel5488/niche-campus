// প্রতিষ্ঠানের নিজের Gemini API key বসানো/বদলানো/মোছা
// (step79; Vercel Serverless)
//
// শুধু ওই প্রতিষ্ঠানের মুহতামিম (token সার্ভারে যাচাই)।
// Key এখানে এসে Gemini দিয়ে পরীক্ষা হয়, তারপর এনক্রিপ্ট
// করে রাখা হয়। Key কখনো ফেরত পাঠানো হয় না, log-এও নয়।
// ডেমোতে এই অপশন দেখানো হয় না (ডেমো প্যানেল এই endpoint
// ডাকেই না; তবু token যাচাই ছাড়া কিছু হয় না)।
//
// body: { token, action: "save"|"delete"|"test", apiKey? }
// উত্তর: { ok, key_set, message_bn } — key কখনো নয়।

const {
  jsonBody, badJson, cors, rateLimited, clientIp,
  verifyAdminToken
} = require("./_institute");
const {
  validateGeminiKey, keyShapeOk, saveInstitutionKey,
  deleteInstitutionKey, loadInstitutionKey
} = require("./_institution_key");

function fail(res, status, error, message_bn) {
  return res.status(status).json({ ok: false, error, message_bn });
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const body = parsed.body || {};
  const token = typeof body.token === "string"
    ? body.token.trim() : "";
  const action = String(body.action || "save");
  if (!/^[0-9a-f-]{36}$/i.test(token)) {
    return fail(res, 400, "bad_token",
      "Login token ঠিকমতো আসেনি। আবার login করে চেষ্টা করুন।");
  }
  if (!["save", "delete", "test"].includes(action)) {
    return fail(res, 400, "bad_action", "কাজটা ঠিক আসেনি।");
  }
  // key বসানো বারবার চেষ্টা আটকানো (ঘণ্টায় ২০)
  if (rateLimited("aikey:" + clientIp(req), 20, 60 * 60 * 1000)) {
    return fail(res, 429, "rate_limited",
      "একটু বেশি চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।");
  }

  let admin;
  try {
    admin = await verifyAdminToken(token);
  } catch (e) {
    if (e && e.message === "service_role_missing") {
      return fail(res, 503, "not_configured",
        "এখন key বসানো যাচ্ছে না। পরে চেষ্টা করুন।");
    }
    // আসল কারণ code-এ (token/key নয়): supabase_403 মানে
    // সার্ভারের table অনুমতি/config সমস্যা, key-র দোষ নয়।
    const code = (e && /^supabase_\d+$/.test(e.message || ""))
      ? e.message : "upstream";
    return fail(res, 502, code,
      "সার্ভার থেকে যাচাই করা যাচ্ছে না (" + code + ")। " +
      "এটা API key-র সমস্যা নয়; পাঠাঙ্গনকে জানান।");
  }
  if (!admin || admin.role !== "muhtamim" || !admin.madrasaId) {
    return fail(res, 403, "not_admin",
      "শুধু প্রতিষ্ঠানের মুহতামিম API key বসাতে/বদলাতে পারবেন।");
  }

  try {
    if (action === "delete") {
      await deleteInstitutionKey(admin.madrasaId);
      return res.status(200).json({
        ok: true, key_set: false,
        message_bn: "API key মুছে ফেলা হয়েছে। এখন সহকারী ও " +
          "AI কল বন্ধ থাকবে; নতুন key বসালে আবার চালু হবে।"
      });
    }
    if (action === "test") {
      // রাখা key আবার পরীক্ষা (key দেখানো হয় না)
      const existing = await loadInstitutionKey(admin.madrasaId);
      if (!existing) {
        return fail(res, 404, "no_key",
          "এখনো কোনো API key বসানো হয়নি।");
      }
      const check = await validateGeminiKey(existing);
      if (!check.ok) {
        return fail(res, 400, check.code, check.message_bn);
      }
      await saveInstitutionKey(
        admin.madrasaId, existing, check, admin.userId);
      return res.status(200).json({
        ok: true, key_set: true, message_bn: check.note
      });
    }
    // save / replace
    const apiKey = typeof body.apiKey === "string"
      ? body.apiKey.trim() : "";
    if (!keyShapeOk(apiKey)) {
      return fail(res, 400, "bad_key_shape",
        "API key ঠিকমতো আসেনি। Google AI Studio থেকে পুরো " +
        "key-টা কপি করে বসান।");
    }
    const check = await validateGeminiKey(apiKey);
    if (!check.ok) {
      return fail(res, 400, check.code, check.message_bn);
    }
    await saveInstitutionKey(
      admin.madrasaId, apiKey, check, admin.userId);
    return res.status(200).json({
      ok: true, key_set: true,
      message_bn: "API key সংরক্ষণ হয়েছে। " + check.note +
        " এখন থেকে সহকারী ও AI কল এই key দিয়েই চলবে।"
    });
  } catch (e) {
    if (e && e.message === "service_role_missing") {
      return fail(res, 503, "not_configured",
        "এখন key বসানো যাচ্ছে না। পরে চেষ্টা করুন।");
    }
    const code = (e && /^(key_(save|delete|read)_failed_\d+|supabase_\d+)$/
      .test(e.message || "")) ? e.message : "upstream";
    return fail(res, 502, code,
      "সংরক্ষণ করা যায়নি (" + code + ")। " +
      "এটা API key-র সমস্যা নয়; পাঠাঙ্গনকে জানান।");
  }
};
