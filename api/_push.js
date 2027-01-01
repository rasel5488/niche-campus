// Firebase push (FCM HTTP v1) — শেয়ার্ড সার্ভার লাইব্রেরি
// (step50, ২০২৬-১২-২৯; ব্রাউজারে যায় না)
//
// দরকারি env (Vercel shop project-এ, কোডে নয়):
//   FIREBASE_SERVICE_ACCOUNT_JSON — Firebase console থেকে নামানো
//     service account JSON পুরোটা (বা তার base64 রূপ)। এটা
//     গোপন key; অ্যাপে/google-services.json-এ থাকে না।
//   FIREBASE_PROJECT_ID — ঐচ্ছিক; না দিলে JSON-এর project_id।
// Key না থাকলে configured() false — push-send 503 দেবে আর
// outbox-এর সারি pending-ই থাকবে (কিছু হারাবে না, polling
// আগের মতো চলবে)। Key বসালেই জমে থাকা সারি যাবে, তবে
// পুরোনো হাজিরা-কল যাতে দেরিতে না বাজে সেজন্য push-send
// ৩০ মিনিটের পুরোনো hajira_call বাদ দেয় (ওখানে দেখুন)।
//
// বাইরের প্যাকেজ নেই: Node-এর crypto দিয়ে RS256 JWT বানিয়ে
// Google OAuth token নেওয়া হয় (firebase-admin লাগে না)।

const crypto = require("crypto");

function parseServiceAccount(raw) {
  let text = String(raw || "").trim();
  if (!text) return null;
  // env-এ ভুল করে উদ্ধৃতি ("...") সহ বসালে খুলে নেওয়া
  if (text.length > 1 &&
      ((text[0] === '"' && text.endsWith('"')) ||
       (text[0] === "'" && text.endsWith("'")))) {
    text = text.slice(1, -1).trim();
  }
  let json = text;
  if (!text.startsWith("{")) {
    // base64 / base64url, মাঝে newline থাকলেও চলবে
    const compact = text.replace(/\s+/g, "")
      .replace(/-/g, "+").replace(/_/g, "/");
    try { json = Buffer.from(compact, "base64").toString("utf8"); }
    catch (_) { return null; }
  }
  let sa;
  try { sa = JSON.parse(json); } catch (_) { return null; }
  if (!sa || !sa.client_email || !sa.private_key) return null;
  const privateKey = String(sa.private_key).replace(/\\n/g, "\n");
  if (!privateKey.includes("BEGIN PRIVATE KEY")) return null;
  const projectId = String(
    process.env.FIREBASE_PROJECT_ID || sa.project_id || "").trim();
  // project id-তে অদ্ভুত অক্ষর থাকলে URL ভাঙবে — আগেই বাদ
  if (projectId && !/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/
      .test(projectId)) return null;
  // token_uri শুধু Google-এর হলেই বিশ্বাস; নইলে নির্দিষ্টটা
  const uri = String(sa.token_uri || "");
  return {
    projectId,
    clientEmail: String(sa.client_email).trim(),
    privateKey,
    tokenUri: /^https:\/\/oauth2\.googleapis\.com\//.test(uri)
      ? uri : "https://oauth2.googleapis.com/token"
  };
}

function loadServiceAccount() {
  return parseServiceAccount(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
}

function b64url(input) {
  return Buffer.from(input).toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// service account JWT (RS256) — Google token endpoint-এর জন্য
function makeJwt(sa, nowSec) {
  const now = nowSec || Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({
    iss: sa.clientEmail,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: sa.tokenUri,
    iat: now,
    exp: now + 3600
  }));
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(head + "." + body);
  const sig = signer.sign(sa.privateKey)
    .toString("base64").replace(/\+/g, "-")
    .replace(/\//g, "_").replace(/=+$/, "");
  return head + "." + body + "." + sig;
}

let tokenCache = { value: "", expiresAt: 0, email: "" };
// FCM 401 দিলে (token বাতিল/মেয়াদ) cache ফেলে নতুন নিতে হয়,
// নইলে outbox retry-ও একই মরা token দিয়ে ব্যর্থ হবে
function clearTokenCache() {
  tokenCache = { value: "", expiresAt: 0, email: "" };
}
async function accessToken(sa, fetchFn) {
  const f = fetchFn || fetch;
  if (tokenCache.value && tokenCache.email === sa.clientEmail &&
      tokenCache.expiresAt > Date.now() + 60 * 1000) {
    return tokenCache.value;
  }
  const r = await f(sa.tokenUri, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=" +
      encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") +
      "&assertion=" + encodeURIComponent(makeJwt(sa))
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data || !data.access_token) {
    throw new Error("firebase_token_" + r.status);
  }
  tokenCache = {
    value: data.access_token,
    expiresAt: Date.now() +
      (Number(data.expires_in) || 3600) * 1000,
    email: sa.clientEmail
  };
  return tokenCache.value;
}

// FCM data-র সব মান string হতে হয়
function stringData(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v === null || v === undefined) continue;
    out[String(k)] = typeof v === "string" ? v : String(v);
  }
  return out;
}

// এক ফোনের FCM বার্তা। hajira_call, guardian_call ও ai_call
// data-only high priority: অ্যাপ বন্ধ/ঘুমন্ত থাকলেও জেগে রিং
// বাজাবে; notification payload থাকলে Android নিজে দেখিয়ে
// অ্যাপকে জাগাত না। guardian_call-এ data {type:'call',
// related_id, caller_name, student_name} backend-ই দেয়,
// এখানে হুবহু থাকে; কল মাত্র ৪৫ সেকেন্ড বাজে বলে ttl-ও ৪৫s —
// দেরিতে পৌঁছানো কল যাতে পরে হঠাৎ না বাজে। ai_call-এর job
// ৬০ সেকেন্ড ringing থাকে বলে ttl ৬০s, collapse key job-ভিত্তিক
// (related_id) — একই job-এর পুরোনো push নতুনটাকে ঠেকাবে না,
// আর মেয়াদ পেরোনো job হঠাৎ বাজবে না।
// হাজিরা ring-ও ৬০ সেকেন্ডের বেশি বাঁচবে না (আগে 600s
// ছিল — দেরিতে পৌঁছানো পুরোনো ring রিসিভের পরও হঠাৎ
// বাজতে পারত), আর collapse key call_key-ভিত্তিক
// (আগে student+date একই ছিল বলে offline ফোনে একটার
// ওপর আরেকটা মিশে যেত; এখন প্রতিবার আলাদা seq)।
// বাকি সব notification + data (ট্যাপ করলে অ্যাপ ওই পেজ খুলবে)।
function buildMessage(item, device) {
  const data = stringData(item.data);
  data.outbox_id = String(item.id || "");
  data.event_type = String(item.event_type || "");
  const hajira = item.event_type === "hajira_call";
  const guardianCall = item.event_type === "guardian_call";
  const aiCall = item.event_type === "ai_call";
  const dataOnly = hajira || guardianCall || aiCall;
  const msg = {
    token: device.fcm_token,
    data,
    android: {
      priority: "high",
      // অভিভাবক কল ৪৫ সেকেন্ড, AI কল ও হাজিরা ring
      // ৬০ সেকেন্ড, নোটিশ ১ দিন
      ttl: guardianCall ? "45s" : aiCall || hajira ? "60s"
        : "86400s",
      collapse_key: guardianCall
        ? "guardian_call_" + (data.related_id || data.call_id || "")
        : aiCall
          ? "ai_call_" + (data.related_id || data.job_id ||
              String(item.id || ""))
          : hajira
            ? data.call_key
              ? "hajira_" +
                String(data.call_key).replace(/[^A-Za-z0-9_-]/g, "_")
              : "hajira_" + (data.student_id || "") + "_" +
                (data.date || "")
            : String(item.id || "")
    }
  };
  if (!dataOnly) {
    msg.notification = {
      title: String(item.title || "পাঠাঙ্গন").slice(0, 200),
      body: String(item.body || "").slice(0, 500)
    };
    msg.android.notification = {
      channel_id: "pathangon_notice_v2",
      click_action: "FLUTTER_NOTIFICATION_CLICK"
    };
  }
  return { message: msg };
}

// FCM ভুলের কোড বের করা (token মরা কিনা বোঝার জন্য)
function errorCode(status, data) {
  const err = data && data.error;
  const details = (err && err.details) || [];
  for (const d of details) {
    if (d && d.errorCode) return String(d.errorCode);
  }
  if (err && err.status) return String(err.status);
  return "http_" + status;
}

async function sendOne(sa, token, item, device, fetchFn) {
  const f = fetchFn || fetch;
  const url = "https://fcm.googleapis.com/v1/projects/" +
    encodeURIComponent(sa.projectId) + "/messages:send";
  const r = await f(url, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token
    },
    body: JSON.stringify(buildMessage(item, device))
  });
  const data = await r.json().catch(() => null);
  if (r.ok && data && data.name) {
    return { ok: true, messageId: String(data.name) };
  }
  const code = errorCode(r.status, data);
  return {
    ok: false,
    errorCode: code,
    status: r.status,
    // আবার চেষ্টায় লাভ হতে পারে এমন ভুল (outbox retry-র জন্য)
    retryable: r.status === 429 || r.status >= 500 ||
      code === "QUOTA_EXCEEDED" || code === "UNAVAILABLE" ||
      code === "INTERNAL"
  };
}

module.exports = {
  parseServiceAccount, loadServiceAccount, makeJwt, accessToken,
  clearTokenCache, stringData, buildMessage, errorCode, sendOne
};
