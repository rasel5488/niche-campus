// পাঠাঙ্গন যোগাযোগ/লিড — ফর্ম ও ভয়েস সহকারী দুটোই এখানে আসে
const { saveLead } = require("./_lead");

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const result = await saveLead(req.body || {}, ip);
  if (!result.ok) {
    const status = result.error === "invalid" ? 400 : result.error === "rate_limited" ? 429 : 502;
    return res.status(status).json({ error: result.error });
  }
  return res.status(200).json({ ok: true });
};
