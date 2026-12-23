// যোগাযোগ/লিড ফর্ম — সার্ভার-সাইড এন্ডপয়েন্ট
// ঐচ্ছিক: Vercel-এ LEAD_WEBHOOK_URL বসালে লিড সেখানে পাঠানো হবে
// (যেমন Google Sheet webhook / নিজের সার্ভার)। না বসালে শুধু গ্রহণ করে।

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const { name, institution, phone, type, template } = req.body || {};
  if (!name || !institution || !phone) return res.status(400).json({ error: "missing_fields" });

  const lead = {
    name: String(name).slice(0, 100),
    institution: String(institution).slice(0, 150),
    phone: String(phone).slice(0, 30),
    type: String(type || "").slice(0, 50),
    template: String(template || "").slice(0, 120),
    at: new Date().toISOString()
  };

  const webhook = process.env.LEAD_WEBHOOK_URL;
  if (webhook) {
    try {
      await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(lead)
      });
    } catch (e) { /* webhook ব্যর্থ হলেও লিড গ্রহণ দেখানো হবে, লগে থাকবে */ }
  }
  console.log("NEW_LEAD", JSON.stringify(lead));
  return res.status(200).json({ ok: true });
};
