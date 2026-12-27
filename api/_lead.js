// লিড সংরক্ষণ — ফর্ম, চ্যাট ও ভয়েস সহকারী সবাই একই পথে
// Institute Supabase-এর pathangon_leads টেবিলে জমা হয়, super admin-এ দেখা যায়।
const LEAD_SUPABASE_URL = process.env.LEAD_SUPABASE_URL || "https://tqrtftnqtpiawfcqqgqz.supabase.co";
const LEAD_SUPABASE_ANON_KEY =
  process.env.LEAD_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRxcnRmdG5xdHBpYXdmY3FxZ3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NzI0MjAsImV4cCI6MjExMzM0ODQyMH0.3f9ZK-FQ-hglFMCzmdf4rBBNPiVCT6QUreAQO342tkU"; // anon key fallback, Institute config.js-এর একই

// অপব্যবহার ঠেকাতে IP প্রতি ঘণ্টায় সীমা (instance-ভিত্তিক হালকা সুরক্ষা)
const RATE_LIMIT = 5;
const rateMap = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (rateMap.get(ip) || []).filter((t) => t > now - 60 * 60 * 1000);
  if (list.length >= RATE_LIMIT) { rateMap.set(ip, list); return true; }
  list.push(now);
  rateMap.set(ip, list);
  if (rateMap.size > 5000) rateMap.clear();
  return false;
}

// বাংলা সংখ্যা, +880, স্পেস/ড্যাশ — সব স্বাভাবিক 01... রূপে
function normalizePhone(phone) {
  let p = String(phone || "").replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
  p = p.replace(/[^0-9+]/g, "");
  if (p.startsWith("+880")) p = "0" + p.slice(4);
  else if (p.startsWith("880")) p = "0" + p.slice(3);
  return p;
}

function cleanLead(input) {
  const name = String((input && input.name) || "").trim().slice(0, 100);
  const institution = String((input && input.institution) || "").trim().slice(0, 150);
  const phone = normalizePhone(input && input.phone);
  if (!name || !institution || !/^01[3-9][0-9]{8}$/.test(phone)) return null;
  const type = ["school", "madrasa"].includes(input.type) ? input.type : String(input.type || "").slice(0, 50);
  // উৎস template ঘরে থাকে, যাতে super admin-এ বোঝা যায় লিড কোথা থেকে এল
  const template = String(input.template || input.source || "").slice(0, 120);
  return { name, institution, phone, type, template };
}

async function saveLead(input, ip) {
  const lead = cleanLead(input);
  if (!lead) return { ok: false, error: "invalid" };
  if (ip && rateLimited(ip)) return { ok: false, error: "rate_limited" };
  let stored = false;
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
  const webhook = process.env.LEAD_WEBHOOK_URL;
  if (webhook) {
    try {
      await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...lead, at: new Date().toISOString() })
      });
      stored = true;
    } catch (e) { /* webhook ব্যর্থ হলে stored আগের অবস্থাতেই */ }
  }
  return stored ? { ok: true, lead } : { ok: false, error: "not_stored" };
}

module.exports = { saveLead, cleanLead, normalizePhone, rateLimited };
