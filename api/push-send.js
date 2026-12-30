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
    signal: AbortSignal.timeout(15000),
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

function bodyOf(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try { return JSON.parse(req.body); } catch (_) { return {}; }
  }
  return {};
}

async function authorized(req) {
  const h = req.headers || {};
  const given = h["x-push-secret"];
  if (given) {
    // পুরোনো env পথ (backward compat; বাধ্যতামূলক নয়)
    if (secretOk(given, process.env.PUSH_DISPATCH_SECRET) ||
        secretOk(given, process.env.PUSH_DISPATCH_SECRET_OLD)) {
      return true;
    }
    // DB-তৈরি secret: service-role RPC hash মিলিয়ে দেখে।
    // RPC এখনো live না হলে/ভুল secret হলে false -> 401;
    // secret value log/response-এ যায় না।
    if (serviceKey()) {
      try {
        const ok = await rpc("push_dispatch_secret_verify",
          { p_secret: String(given) });
        if (ok === true) return true;
      } catch (_) { /* নিচে admin ping/cron চেষ্টা চলবে */ }
    }
  }
  const auth = String(h.authorization || "");
  if (auth.startsWith("Bearer ") &&
      secretOk(auth.slice(7), process.env.CRON_SECRET)) {
    return true;
  }
  const token = bodyOf(req).token;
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

  // Firebase token claim-এর আগেই: auth ব্যর্থ হলে outbox-এর
  // সারি processing-এ আটকে ১০ মিনিট বসে থাকবে না
  let token;
  try {
    token = await push.accessToken(sa);
  } catch (e) {
    console.error("push-send firebase token failed", e && e.message);
    return res.status(502).json({ error: "upstream" });
  }
  // FCM 401 দিলে একবার নতুন token নিয়ে আবার (সবার জন্য একটাই
  // refresh, একসঙ্গে অনেকগুলো নয়)
  let refreshPromise = null;
  async function sendWithRefresh(item, device) {
    let result = await push.sendOne(sa, token, item, device);
    if (!result.ok && result.status === 401) {
      if (!refreshPromise) {
        push.clearTokenCache();
        refreshPromise = push.accessToken(sa)
          .then((t) => { token = t; return t; })
          .finally(() => { refreshPromise = null; });
      }
      await refreshPromise;
      result = await push.sendOne(sa, token, item, device);
    }
    return result;
  }

  // এক ডাকেই জমে থাকা সব পাঠানো (সময়-বাজেট পর্যন্ত):
  // সকালে ২০০ হাজিরা একসঙ্গে এলে মিনিটে ২০ করে গেলে
  // শেষেরগুলো ৩০ মিনিট পেরিয়ে বাতিল হয়ে যেত।
  const startedAt = Date.now();
  const TIME_BUDGET_MS = 50000;
  let claimed = 0, sent = 0, failed = 0, batches = 0;
  for (;;) {
    let batch;
    try {
      batch = await rpc("push_claim_batch", { p_limit: 50 });
    } catch (e) {
      console.error("push-send claim failed", e && e.message);
      if (batches === 0) {
        return res.status(502).json({ error: "upstream" });
      }
      break;
    }
    const items = Array.isArray(batch) ? batch : [];
    if (items.length === 0) break;
    batches++;
    claimed += items.length;
    // সব item-এর সব ফোন একসঙ্গে (সীমা ২০), তারপর finish
    const jobs = [];
    for (const item of items) {
      const devices = Array.isArray(item.devices) ? item.devices : [];
      for (const device of devices) jobs.push({ item, device });
    }
    await mapLimit(jobs, 20, async ({ item, device }) => {
      let result;
      try {
        result = await sendWithRefresh(item, device);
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
    await mapLimit(items, 10, async (item) => {
      try {
        await rpc("push_finish_outbox", { p_id: item.id });
      } catch (e) {
        console.error("push-send finish failed", e && e.message);
      }
    });
    if (items.length < 50) break;
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
  }
  return res.status(200).json({
    ok: failed === 0, claimed, sent, failed, batches
  });
};
