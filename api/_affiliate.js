// Affiliate panel API (step90) — lead.js dispatcher দিয়ে চলে,
// আলাদা serverless function নয় (Hobby ১২ সীমা)।
// সব RPC service_role; PIN browser-এ ফেরত যায় না।
const { rpc, rateLimited, clientIp, cors, jsonBody, badJson } =
  require("./_institute");

function fail(res, status, error) {
  return res.status(status).json({ ok: false, error });
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") return fail(res, 405, "ভুল অনুরোধ।");
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const b = parsed.body;
  const action = String(b.action || "");
  const ip = clientIp(req);
  try {
    if (action === "signup") {
      if (rateLimited("affsignup:" + ip, 10, 60 * 60 * 1000))
        return fail(res, 429, "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।");
      const out = await rpc("affiliate_signup", { p: {
        name: String(b.name || ""), mobile: String(b.mobile || ""),
        email: String(b.email || ""), bkash_number: String(b.bkash_number || ""),
        pin: String(b.pin || "") } });
      return res.status(out && out.ok ? 200 : 400).json(out);
    }
    if (action === "login") {
      if (rateLimited("afflogin:" + ip, 20, 15 * 60 * 1000))
        return fail(res, 429, "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।");
      const out = await rpc("affiliate_login",
        { p_mobile: String(b.mobile || ""), p_pin: String(b.pin || "") });
      return res.status(out && out.ok ? 200 : 400).json(out);
    }
    const token = String(b.token || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(token))
      return fail(res, 401, "লগইন মেয়াদ শেষ। আবার লগইন করুন।");
    if (action === "dashboard") {
      const out = await rpc("affiliate_dashboard", { p_token: token });
      return res.status(out && out.ok ? 200 : 401).json(out);
    }
    if (action === "update_bkash") {
      const out = await rpc("affiliate_update_bkash",
        { p_token: token, p_bkash: String(b.bkash_number || "") });
      return res.status(out && out.ok ? 200 : 400).json(out);
    }
    if (action === "withdraw") {
      if (rateLimited("affwithdraw:" + token, 5, 60 * 60 * 1000))
        return fail(res, 429, "অনেকবার চেষ্টা হয়েছে।");
      const amt = Number(b.amount) > 0 ? Math.floor(Number(b.amount)) : null;
      const out = await rpc("affiliate_withdraw",
        { p_token: token, p_amount: amt });
      return res.status(out && out.ok ? 200 : 400).json(out);
    }
    return fail(res, 400, "ভুল অনুরোধ।");
  } catch (_) {
    return fail(res, 502, "এখন করা যাচ্ছে না। আবার চেষ্টা করুন।");
  }
};
