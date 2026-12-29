// push পাঠানো (Vercel Serverless, step50 — ২০২৬-১২-২৯)
// DB trigger outbox-এ ঘটনা বসায়; এই endpoint সেখান থেকে
// নিয়ে Firebase (FCM HTTP v1) দিয়ে ফোনে পাঠায়।
//
// কে ডাকতে পারবে (যেকোনো একটা):
//   ১) অ্যাডমিন/শিক্ষকের সেশন token (body {token}) — হাজিরা
//      সেভের পর অ্যাপ/ওয়েব ping দিলে সঙ্গে সঙ্গে যাবে
//      (hajira-voice-এর একই ধাঁচ)।
//   ২) header x-push-secret = env PUSH_DISPATCH_SECRET —
//      বাইরের scheduler/cron-এর জন্য (মিনিটে মিনিটে ডাকলে
//      ping ছাড়াও সব যাবে)।
//   ৩) Vercel Cron: Authorization: Bearer <CRON_SECRET>।
//
// Firebase key (FIREBASE_SERVICE_ACCOUNT_JSON) না বসানো
// থাকলে 503 not_configured — outbox ছোঁয়া হয় না, সারি
// pending থাকে, হাজিরার polling আগের মতোই চলে।
// INSTITUTE_SUPABASE_SERVICE_ROLE_KEY-ও লাগবে (claim/mark RPC
// শুধু service_role)।

const crypto = require("crypto");
const { rateLimited, clientIp, cors, verifyAdminToken } =
  require("./_institute");
const push = require("./_push");

const SUPABASE_URL = (
  process.env.INSTITUTE_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co"
).replace(/\/$/, "");

function serviceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}

async function rpc(name, args) {
  const key = serviceKey();
  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      Authorization: "Bearer " + key
    },
    body: JSON.stringify(args || {})
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { /* ignore */ }
  if (!r.ok) {
    throw new Error("supabase_" + r.status + ": " +
      ((data && (data.message || data.error)) || text.slice(0, 200)));
  }
  return data;
}

function secretOk(given, expected) {
  if (!given || !expected) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function authorized(req) {
  const h = req.headers || {};
  if (secretOk(h["x-push-secret"], process.env.PUSH_DISPATCH_SECRET)) {
    return true;
  }
  const auth = String(h.authorization || "");
  if (auth.startsWith("Bearer ") &&
      secretOk(auth.slice(7), process.env.CRON_SECRET)) {
    return true;
  }
  const token = (req.body || {}).token;
  if (token) {
    const admin = await verifyAdminToken(token);
    if (admin) return true;
  }
  return false;
}

// একসঙ্গে অল্প কয়েকটা পাঠানো (FCM-কে চাপ না দিয়ে)
async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let i = 0;
  async function worker() {
    while (i < list.length) {
      const at = i++;
      out[at] = await fn(list[at]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (rateLimited("push-send:" + clientIp(req), 120, 60 * 1000)) {
    return res.status(429).json({ error: "rate_limited" });
  }
  let okAuth = false;
  try {
    okAuth = await authorized(req);
  } catch (e) {
    if (e && e.message === "service_role_missing") {
      return res.status(503).json({ error: "not_configured" });
    }
    return res.status(502).json({ error: "upstream" });
  }
  if (!okAuth) return res.status(401).json({ error: "not_logged_in" });
  if (!serviceKey()) {
    return res.status(503).json({ error: "not_configured" });
  }
  const sa = push.loadServiceAccount();
  if (!sa || !sa.projectId) {
    // key এখনো বসানো হয়নি — outbox ছোঁয়া হবে না
    return res.status(503).json({ error: "not_configured" });
  }

  let batch;
  try {
    batch = await rpc("push_claim_batch", { p_limit: 20 });
  } catch (e) {
    console.error("push-send claim failed", e && e.message);
    return res.status(502).json({ error: "upstream" });
  }
  const items = Array.isArray(batch) ? batch : [];
  if (items.length === 0) {
    return res.status(200).json({ ok: true, claimed: 0, sent: 0 });
  }

  let token;
  try {
    token = await push.accessToken(sa);
  } catch (e) {
    console.error("push-send firebase token failed", e && e.message);
    // claim করা সারি processing-এ আছে; ১০ মিনিট পর আবার
    // claim হবে (push_claim_batch-এর stale নিয়ম)
    return res.status(502).json({ error: "upstream" });
  }

  let sent = 0, failed = 0;
  for (const item of items) {
    const devices = Array.isArray(item.devices) ? item.devices : [];
    await mapLimit(devices, 10, async (device) => {
      let result;
      try {
        result = await push.sendOne(sa, token, item, device);
      } catch (_) {
        result = { ok: false, errorCode: "network" };
      }
      if (result.ok) sent++; else failed++;
      try {
        await rpc("push_mark_delivery", {
          p_delivery_id: device.delivery_id,
          p_ok: result.ok,
          p_message_id: result.messageId || "",
          p_error_code: result.errorCode || ""
        });
      } catch (e) {
        console.error("push-send mark failed", e && e.message);
      }
    });
    try {
      await rpc("push_finish_outbox", { p_id: item.id });
    } catch (e) {
      console.error("push-send finish failed", e && e.message);
    }
  }
  return res.status(200).json({
    ok: failed === 0, claimed: items.length, sent, failed
  });
};
