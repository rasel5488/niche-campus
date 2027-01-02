// পাঠাঙ্গন যোগাযোগ/লিড — ফর্ম ও ভয়েস সহকারী দুটোই এখানে আসে
// Vercel Hobby-তে serverless function সীমা ১২টি, তাই registration
// (step57) ও call-ice (step60) handler আলাদা function না করে
// _registration.js/_call-ice.js helper থেকে এখান দিয়েই চালানো হয়।
// পুরনো ঠিকানা /api/registration ও /api/call-ice vercel.json
// rewrite দিয়ে এখানেই আসে, আচরণ হুবহু একই।
const { saveLead } = require("./_lead");
const { clientIp, jsonBody, badJson } = require("./_institute");
const registration = require("./_registration");
const callIce = require("./_call-ice");
const affiliate = require("./_affiliate");

const REGISTRATION_ACTIONS = ["request_code", "resend_code", "verify_code"];

module.exports = async (req, res) => {
  const parsed = jsonBody(req);
  if (req.method === "POST" && !parsed.ok) return badJson(res);
  const body = parsed.body;
  const kind = String((req.query && req.query.kind) || "");
  if (kind === "registration" ||
      REGISTRATION_ACTIONS.indexOf(String(body.action || "")) !== -1)
    return registration(req, res);
  if (kind === "call-ice") return callIce(req, res);
  if (kind === "affiliate") return affiliate(req, res);
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const ip = clientIp(req);
  const result = await saveLead(body, ip);
  if (!result.ok) {
    const status = result.error === "invalid" ? 400 : result.error === "rate_limited" ? 429 : 502;
    return res.status(status).json({ error: result.error });
  }
  return res.status(200).json({ ok: true });
};
