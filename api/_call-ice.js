// অভিভাবক অনলাইন কলের ICE সার্ভার (Vercel Serverless, step60)
//
// ডাক: POST /api/call-ice { token, call_id } (rewrite হয়ে lead দিয়ে)
// token = অ্যাডমিন (muhtamim/teacher/accountant) বা অভিভাবকের
// সেশন token; call_id = চলমান কলের id। প্রথমে Supabase RPC
// call_ice_authorize দিয়ে যাচাই হয় ডাককারী সত্যিই ওই কলের
// অংশগ্রহণকারী কিনা — যাচাই ছাড়া TURN credential কাউকে দেওয়া
// হয় না (নইলে যে কেউ আমাদের TURN খরচে যত খুশি ব্যবহার করত)।
//
// দরকারি env (Vercel shop project-এ বসাতে হবে, কোডে নয়):
//   CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_KEY_API_TOKEN
//   (বিকল্প নাম TURN_KEY_ID + TURN_KEY_API_TOKEN-ও চলবে)
// দুটো থাকলে Cloudflare থেকে ১ ঘণ্টার TURN credential এনে
// iceServers হুবহু ফেরত যায়, turn_configured:true সহ।
// Env না থাকলে শুধু public STUN যায়, turn_configured:false —
// কল তখনও চেষ্টা হবে, তবে কঠিন নেটওয়ার্কে (CGNAT) নাও লাগতে
// পারে। Secret কখনো response/log-এ যায় না।

const crypto = require("crypto");
const { rpc, parseBody, rateLimited, clientIp, cors } =
  require("./_institute");

const STUN_SERVERS = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" }
];

function fail(res, status, error, message_bn, extra) {
  return res.status(status).json(
    Object.assign({ ok: false, error, message_bn }, extra || {}));
}

// parseBody token বের করে (p-wrapper/বিকল্প নামসহ); call_id ওতে
// নেই বলে একই ধাঁচে এখানে আলাদা করে তোলা হয়।
function callIdOf(req) {
  let b = (req && req.body) || {};
  if (typeof b === "string") {
    try { b = JSON.parse(b); } catch (_) { b = {}; }
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
  const inner = (b.p && typeof b.p === "object" && !Array.isArray(b.p))
    ? b.p : {};
  for (const n of ["call_id", "p_call_id", "callId", "id"]) {
    const v = b[n] !== undefined && b[n] !== null && b[n] !== ""
      ? b[n] : inner[n];
    if (v !== undefined && v !== null && v !== "") return String(v).trim();
  }
  return "";
}

function turnEnv() {
  const id = String(process.env.CLOUDFLARE_TURN_KEY_ID ||
    process.env.TURN_KEY_ID || "").trim();
  const secret = String(process.env.CLOUDFLARE_TURN_KEY_API_TOKEN ||
    process.env.TURN_KEY_API_TOKEN || "").trim();
  return id && secret ? { id, secret } : null;
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    return fail(res, 405, "method_not_allowed",
      "এই ঠিকানায় শুধু POST চলবে।");
  }
  const { token } = parseBody(req);
  const callId = callIdOf(req);
  if (!token || typeof token !== "string" || token.length > 200 ||
      !callId || callId.length > 100 ||
      !/^[A-Za-z0-9_-]+$/.test(callId)) {
    return fail(res, 400, "bad_request",
      "কলের তথ্য ঠিকমতো আসেনি। আবার চেষ্টা করুন।");
  }
  // IP + token দুই দিকেই সীমা: TURN credential খরচের জিনিস,
  // এক কলেই বারবার চাওয়ার দরকার পড়ে না (মিনিটে ২০ বার যথেষ্ট)।
  const tokenKey = crypto.createHash("sha256")
    .update(token).digest("hex").slice(0, 16);
  if (rateLimited("call-ice-ip:" + clientIp(req), 60, 60 * 1000) ||
      rateLimited("call-ice-token:" + tokenKey, 20, 60 * 1000)) {
    return fail(res, 429, "rate_limited",
      "অনেকবার চেষ্টা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পরে আবার চেষ্টা করুন।");
  }

  // অংশগ্রহণকারী যাচাই — backend-এর কথাই শেষ কথা।
  let auth;
  try {
    auth = await rpc("call_ice_authorize",
      { p_token: token, p_call_id: callId });
  } catch (_) {
    return fail(res, 502, "authorize_failed",
      "কল সংযোগের তথ্য আনা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
  }
  if (!auth || auth.ok !== true) {
    return fail(res, 403, (auth && auth.code) || "not_authorized",
      (auth && auth.error) ||
        "এই কলে যোগ দেওয়ার অনুমতি নেই।",
      auth && auth.code ? { code: auth.code } : null);
  }

  const turn = turnEnv();
  if (!turn) {
    return res.status(200).json({
      ok: true, iceServers: STUN_SERVERS, turn_configured: false
    });
  }
  try {
    const r = await fetch(
      "https://rtc.live.cloudflare.com/v1/turn/keys/" +
        encodeURIComponent(turn.id) +
        "/credentials/generate-ice-servers",
      {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + turn.secret
        },
        body: JSON.stringify({ ttl: 3600 })
      });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data || !data.iceServers) {
      throw new Error("turn_" + r.status);
    }
    // Cloudflare-এর iceServers হুবহু (object বা array যেমন আসে);
    // client দুই আকারই সামলায়।
    return res.status(200).json({
      ok: true, iceServers: data.iceServers, turn_configured: true
    });
  } catch (_) {
    // TURN আনা না গেলে কল একেবারে আটকে না রেখে STUN দিয়ে
    // চেষ্টা চলুক; turn_configured:false মানে TURN পাওয়া যায়নি।
    return res.status(200).json({
      ok: true, iceServers: STUN_SERVERS, turn_configured: false
    });
  }
};
