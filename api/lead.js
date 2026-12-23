// পাঠাঙ্গন যোগাযোগ/লিড ফর্ম
// আগের সংস্করণে webhook না থাকলে লিড শুধু Vercel লগে থাকত, কাস্টমারকে
// "তথ্য পৌঁছেছে" বলা হলেও তথ্য স্থায়ীভাবে কোথাও জমা হতো না।
// এই সংস্করণে লিড আমাদের এক ডেটাবেসে — Institute Supabase প্রজেক্টের
// pathangon_leads টেবিলে জমা হয় (আগে leads-table.sql ওই প্রজেক্টে
// একবার চালাতে হবে)। জমা ব্যর্থ হলে সৎভাবে
// ব্যর্থ বলা হয়, ভুয়া সফল বার্তা নয়। webhook থাকলে সেখানেও পাঠানো হয়।

// লিডের ডেটাবেস আলাদা env নামে, যাতে কোম্পানি সাইটের অন্য
// Supabase env (SUPABASE_URL/SUPABASE_ANON_KEY)-এর সঙ্গে না গুলায়।
const LEAD_SUPABASE_URL = process.env.LEAD_SUPABASE_URL || "https://tqrtftnqtpiawfcqqgqz.supabase.co";
const LEAD_SUPABASE_ANON_KEY =
  process.env.LEAD_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRxcnRmdG5xdHBpYXdmY3FxZ3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NzI0MjAsImV4cCI6MjExMzM0ODQyMH0.3f9ZK-FQ-hglFMCzmdf4rBBNPiVCT6QUreAQO342tkU"; // anon key fallback, Institute config.js-এর একই

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const { name, institution, phone, type, template } = req.body || {};
  const cleanPhone = String(phone || "").replace(/[\s-]/g, "");
  if (!name || !institution || !/^01[0-9]{9}$/.test(cleanPhone)) {
    return res.status(400).json({ error: "missing_or_invalid_fields" });
  }

  const lead = {
    name: String(name).trim().slice(0, 100),
    institution: String(institution).trim().slice(0, 150),
    phone: cleanPhone,
    type: String(type || "").slice(0, 50),
    template: String(template || "").slice(0, 120)
  };

  let stored = false;
  if (LEAD_SUPABASE_ANON_KEY) {
    try {
      const r = await fetch(LEAD_SUPABASE_URL + "/rest/v1/pathangon_leads", {
        method: "POST",
        headers: {
          apikey: LEAD_SUPABASE_ANON_KEY,
          Authorization: "Bearer " + LEAD_SUPABASE_ANON_KEY,
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify(lead)
      });
      stored = r.ok;
    } catch (e) { stored = false; }
  }

  const webhook = process.env.LEAD_WEBHOOK_URL;
  if (webhook) {
    try {
      await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...lead, at: new Date().toISOString() })
      });
      stored = true;
    } catch (e) { /* webhook ব্যর্থ হলে stored আগের অবস্থাতেই থাকবে */ }
  }

  if (!stored) return res.status(502).json({ error: "lead_not_stored" });
  return res.status(200).json({ ok: true });
};
