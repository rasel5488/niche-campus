// প্রতিষ্ঠানভিত্তিক সহকারী — শেয়ার্ড সার্ভার লাইব্রেরি (ব্রাউজারে যায় না)
// একটাই সহকারী সব জায়গায়, ভূমিকা জায়গা অনুযায়ী: দোকানে পাঠাঙ্গনের
// সার্ভিসের কথা (api/chat.js + _info.js), প্রতিষ্ঠানের ওয়েবসাইটে ওই
// প্রতিষ্ঠানের সহকারী। তথ্য আসে Institute Supabase-এর
// assistant_context RPC থেকে — slug দিয়ে শুধু ওই প্রতিষ্ঠানেরই তথ্য,
// অন্য প্রতিষ্ঠানের কিছু মেশে না। Gemini key দোকানের মতোই সুপার
// অ্যাডমিন সেটিংস / env থেকে, কোডে নয়, ব্রাউজারে যায় না।

const INSTITUTE_SUPABASE_URL =
  process.env.INSTITUTE_SUPABASE_URL ||
  process.env.LEAD_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co";
// anon (publishable) key — Institute config.js-এর একই পাবলিক key,
// service-role নয়; সব কাজ RPC-র ভেতরে যাচাই হয়ে হয়।
// assistant_context/assistant_use/ai_scan_consume ব্যতিক্রম: service_role (নিচে rpc)।
const INSTITUTE_ANON_KEY =
  process.env.INSTITUTE_SUPABASE_ANON_KEY ||
  process.env.LEAD_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRxcnRmdG5xdHBpYXdmY3FxZ3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NzI0MjAsImV4cCI6MjExMzM0ODQyMH0.3f9ZK-FQ-hglFMCzmdf4rBBNPiVCT6QUreAQO342tkU";

// step46: assistant_context/assistant_use শুধু service_role
// (slug জানলেই নোট পড়া ও quota শেষ করা যেত বলে anon বন্ধ)।
// ai_scan_consume-ও service_role: token যাচাই, module/duty ও দৈনিক
// quota খরচ সার্ভার থেকেই হবে, anon দিয়ে quota শেষ করা যাবে না।
// বাকি RPC (admin_assistant_*) টোকেন-যাচাইওয়ালা, anon-এই যায়।
const SERVICE_ROLE_RPCS = new Set([
  "assistant_context", "assistant_use", "ai_scan_consume",
  // step57: registration code বানানো/যাচাই শুধু সার্ভার থেকে;
  // anon ডাকলে অন্যের email-এ code পাঠানো/আবেদন বানানো যেত।
  "registration_request_code", "registration_resend_code",
  "registration_verify_code",
  // step72: mail fail-এ count ফেরতও শুধু সার্ভার থেকে।
  "registration_mail_failed",
  // step79: AI কলের তথ্য (ওই বাচ্চার হিসাব) শুধু সার্ভার থেকে।
  "ai_call_context",
  // step79 inbound: চেনা অভিভাবকের context + একসঙ্গে কল সীমা
  // শুধু সার্ভার থেকে; anon ডাকলে অন্যের হিসাব/সীমা নষ্ট হতো।
  "guardian_assistant_context", "assistant_inbound_acquire",
  "affiliate_signup", "affiliate_login", "affiliate_dashboard",
  "affiliate_update_bkash", "affiliate_withdraw",
  "affiliate_attach_registration",
  "assistant_inbound_release"
]);

// বাইরের সব fetch-এ timeout (step71, audit ১৩): AbortController দিয়ে
// নির্দিষ্ট সময়ে abort, নইলে ধীর/ঝুলে থাকা upstream পুরো function
// আটকে রাখে। timer unref করা — response শেষ হলে process আটকাবে না,
// কিন্তু body পড়া (r.text/r.json) পর্যন্ত deadline প্রযোজ্য থাকে।
// caller নিজে signal দিলে সেটাই থাকে (দ্বিতীয় timeout নয়)।
async function fetchWithTimeout(url, options, timeoutMs) {
  const opts = options || {};
  if (opts.signal) return fetch(url, opts);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (timer.unref) timer.unref();
  return fetch(url, { ...opts, signal: controller.signal });
}

async function rpc(name, args) {
  let key = INSTITUTE_ANON_KEY;
  if (SERVICE_ROLE_RPCS.has(name)) {
    key = instituteServiceKey();
    // env না থাকলে fail-closed; anon-এ ফিরে গেলে step46-এর
    // পর DB এমনিতেই ফিরিয়ে দেবে, আর ভুলটা চাপা পড়বে।
    if (!key) throw new Error("service_role_missing");
  }
  const r = await fetchWithTimeout(
    INSTITUTE_SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/" + name,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: "Bearer " + key
      },
      body: JSON.stringify(args || {})
    },
    15000
  );
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { /* ignore */ }
  if (!r.ok) {
    const err = new Error(
      (data && (data.message || data.hint)) || "rpc_failed_" + r.status);
    err.status = r.status;
    throw err;
  }
  return data;
}

// slug যাচাই: ছোট হাতের অক্ষর, সংখ্যা, হাইফেন। অ্যাপ কখনো পুরো
// ঠিকানা (pathangon.com/iqra-bismi) পাঠালে শেষ অংশটাই slug।
function cleanSlug(slug) {
  let s = String(slug || "").trim().toLowerCase();
  s = s.replace(/^https?:\/\//, "").replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
  if (s.includes("/")) s = s.split("/").filter(Boolean).pop() || "";
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 80 ? s : null;
}

// অ্যাপ থেকে body নানা আকারে আসতে পারে: JSON object, JSON string
// (Content-Type ঠিক না থাকলে Vercel string দেয়), p-wrapper
// ({p_token, p:{...}}), বিকল্প field নাম (p_token/session_token,
// text/body)। সব এক আকারে আনা হয়; যাচাই পরে RPC দিয়েই হয়।
// step72: malformed JSON-এ নীরবে {} ধরা নয় — handler JSON
// error ফেরত দেবে। body string আকারে এলে parse করে দেখা হয়;
// object না হলে (array/সংখ্যা) সেটাও bad_json।
function jsonBody(req) {
  let b = req && req.body;
  if (b === undefined || b === null || b === "") return { ok: true, body: {} };
  if (typeof b === "string") {
    if (!b.trim()) return { ok: true, body: {} };
    try { b = JSON.parse(b); } catch { return { ok: false, body: {} }; }
  }
  if (!b || typeof b !== "object" || Array.isArray(b))
    return { ok: false, body: {} };
  return { ok: true, body: b };
}
function badJson(res) {
  return res.status(400).json({
    ok: false, error: "bad_json", code: "bad_json",
    message_bn: "অনুরোধের তথ্য ঠিক আকারে আসেনি। আবার চেষ্টা করুন।"
  });
}

function parseBody(req) {
  const parsed = jsonBody(req);
  let b = parsed.body;
  if (!b || typeof b !== "object" || Array.isArray(b)) b = {};
  const inner = (b.p && typeof b.p === "object" && !Array.isArray(b.p))
    ? b.p : {};
  const pick = (...names) => {
    for (const n of names) {
      if (b[n] !== undefined && b[n] !== null && b[n] !== "") return b[n];
      if (inner[n] !== undefined && inner[n] !== null &&
          inner[n] !== "") return inner[n];
    }
    return undefined;
  };
  let token = pick("token", "p_token", "session_token", "sessionToken");
  if (typeof token === "string") {
    token = token.trim().replace(/^"+|"+$/g, "").trim();
  }
  let message = pick("message", "text", "body", "p_message", "prompt");
  if (typeof message === "string") message = message.trim();
  return {
    malformed: !parsed.ok,
    slug: pick("slug", "p_slug", "institution_slug"),
    token,
    message,
    history: pick("history", "messages", "p_history")
  };
}

// তথ্য ৬০ সেকেন্ড cache — প্রতিটি বার্তায় DB ডাক নয়, তবু শেখানো
// কথা প্রায় সঙ্গে সঙ্গে কার্যকর হয়।
const contextCache = new Map(); // slug -> { at, data }
async function loadContext(slug) {
  const hit = contextCache.get(slug);
  if (hit && Date.now() - hit.at < 60 * 1000) return hit.data;
  const data = await rpc("assistant_context", { p_slug: slug });
  if (contextCache.size > 500) contextCache.clear();
  contextCache.set(slug, { at: Date.now(), data });
  return data;
}
function dropContextCache(slug) { contextCache.delete(slug); }

// ---------- অপব্যবহার/খরচ: IP সীমা (instance-ভিত্তিক হালকা) ----------
// প্রতিষ্ঠানপ্রতি দৈনিক সীমা DB-তে (assistant_use RPC)।
const rateMap = new Map(); // key -> [timestamp...]
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const list = (rateMap.get(key) || []).filter((t) => t > now - windowMs);
  if (list.length >= limit) { rateMap.set(key, list); return true; }
  list.push(now);
  rateMap.set(key, list);
  if (rateMap.size > 5000) rateMap.clear();
  return false;
}
function clientIp(req) {
  // Vercel নিজে বসানো header আগে (x-real-ip / x-vercel-forwarded-for);
  // x-forwarded-for ক্লায়েন্ট বানিয়ে পাঠাতে পারে, তাই সবার শেষে।
  const h = req.headers || {};
  return String(h["x-real-ip"] || "").trim() ||
    String(h["x-vercel-forwarded-for"] || "").split(",")[0].trim() ||
    String(h["x-forwarded-for"] || "").split(",")[0].trim() ||
    "unknown";
}

// ---------- অ্যাডমিন token যাচাই (service-role দিয়ে, সার্ভারেই) ----------
// institute-teach-এ slug বাঁধা ও hajira-voice auth-এর জন্য: token কোন
// প্রতিষ্ঠানের, কোন ভূমিকার — DB থেকেই জানা হয়, ব্রাউজারের কথায় নয়।
// env না থাকলে throw (কলার 503 দেবে, fail-closed); ভুল/মেয়াদোত্তীর্ণ
// token হলে null।
function instituteServiceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}
async function sbServiceGet(path) {
  const key = instituteServiceKey();
  if (!key) throw new Error("service_role_missing");
  const r = await fetchWithTimeout(
    INSTITUTE_SUPABASE_URL.replace(/\/$/, "") + path, {
      headers: { apikey: key, Authorization: "Bearer " + key }
    }, 10000);
  if (!r.ok) throw new Error("supabase_" + r.status);
  return r.json();
}
async function verifyAdminToken(token) {
  if (!token || !/^[0-9a-f-]{36}$/i.test(String(token))) return null;
  const sessions = await sbServiceGet(
    "/rest/v1/sessions?token=eq." + encodeURIComponent(token) +
    "&kind=eq.admin&select=admin_user_id,madrasa_id,expires_at");
  const s = Array.isArray(sessions) && sessions[0];
  if (!s || !s.admin_user_id) return null;
  if (!s.expires_at || new Date(s.expires_at).getTime() <= Date.now()) {
    return null;
  }
  const users = await sbServiceGet(
    "/rest/v1/admin_users?id=eq." + encodeURIComponent(s.admin_user_id) +
    "&select=id,madrasa_id,role,is_active");
  const a = Array.isArray(users) && users[0];
  if (!a || a.is_active === false) return null;
  // session ও admin row-র প্রতিষ্ঠান না মিললে বিশ্বাস নয়
  if (s.madrasa_id && a.madrasa_id && s.madrasa_id !== a.madrasa_id) {
    return null;
  }
  return { userId: a.id, madrasaId: a.madrasa_id || s.madrasa_id || null,
           role: a.role };
}
async function madrasaIdBySlug(slug) {
  const rows = await sbServiceGet(
    "/rest/v1/madrasas?slug=eq." + encodeURIComponent(slug) +
    "&select=id,is_active");
  const m = Array.isArray(rows) && rows[0];
  return m ? m.id : null;
}

// প্রতিষ্ঠানের সাইট pathangon.com/<slug> ছাড়াও সরাসরি institute
// ডোমেইনে খুলতে পারে, তাই CORS খোলা; গোপন কিছু এখানে যায় না,
// শেখানোর endpoint-এ অ্যাডমিন token RPC-তে যাচাই হয়।
function cors(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.status(204).end(); return true; }
  return false;
}

// ---------- তথ্যভাণ্ডার লেখা আকারে ----------
function clip(s, n) {
  s = String(s || "").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
}
function contextText(ctx) {
  const school = ctx.institution_type === "school";
  const lines = [];
  lines.push("প্রতিষ্ঠান: " + ctx.name +
    (school ? " (স্কুল)" : " (মাদ্রাসা)"));
  if (ctx.slogan) lines.push("স্লোগান: " + clip(ctx.slogan, 300));
  if (ctx.address) lines.push("ঠিকানা: " + clip(ctx.address, 300));
  if (ctx.phone) lines.push("ফোন: " + clip(ctx.phone, 60));
  if (ctx.email) lines.push("ইমেইল: " + clip(ctx.email, 120));
  if (ctx.office_hours) lines.push("অফিসের সময়: " + clip(ctx.office_hours, 200));
  if (ctx.about) lines.push("প্রতিষ্ঠান সম্পর্কে:\n" + clip(ctx.about, 3000));
  if (ctx.departments) {
    lines.push("বিভাগসমূহ:\n" + clip(ctx.departments, 1500));
  }
  if (Array.isArray(ctx.classes) && ctx.classes.length) {
    lines.push((school ? "শ্রেণিসমূহ: " : "জামাতসমূহ: ") +
      ctx.classes.slice(0, 60).join(", "));
  }
  if (ctx.admission_info) {
    lines.push("ভর্তির তথ্য:\n" + clip(ctx.admission_info, 3000));
  }
  if (Array.isArray(ctx.fees) && ctx.fees.length) {
    lines.push("ফি-র হার:\n" + ctx.fees.slice(0, 60).map((f) =>
      "- " + (f.class ? f.class + " — " : "") + f.title + ": " +
      f.amount + " টাকা").join("\n"));
  }
  if (ctx.principal_name) {
    lines.push((school ? "প্রধান শিক্ষক: " : "মুহতামিম: ") +
      ctx.principal_name +
      (ctx.principal_designation
        ? " (" + ctx.principal_designation + ")" : ""));
  }
  if (ctx.principal_message) {
    lines.push((school ? "প্রধান শিক্ষকের বার্তা:\n" : "মুহতামিমের বার্তা:\n") +
      clip(ctx.principal_message, 2000));
  }
  if (Array.isArray(ctx.teachers) && ctx.teachers.length) {
    lines.push("শিক্ষকবৃন্দ:\n" + ctx.teachers.slice(0, 60).map((t) =>
      "- " + t.name + (t.designation ? " (" + t.designation + ")" : "")
    ).join("\n"));
  }
  if (Array.isArray(ctx.notices) && ctx.notices.length) {
    lines.push("সাম্প্রতিক নোটিশ:\n" + ctx.notices.slice(0, 10).map((n) =>
      "- " + clip(n.title, 200) +
      (n.body ? ": " + clip(n.body, 600) : "")).join("\n"));
  }
  if (Array.isArray(ctx.notes) && ctx.notes.length) {
    // মোট সীমা: ১০০ নোট × ২০০০ অক্ষর হলে context বিশাল হয়ে
    // উত্তর ধীর হয়; সাম্প্রতিক নোট আগে রেখে মোট ~১২০০০ অক্ষর।
    const picked = [];
    let total = 0;
    for (const n of ctx.notes) {
      const t = clip(n, 1000);
      if (total + t.length > 12000) break;
      picked.push(t); total += t.length;
    }
    lines.push("প্রতিষ্ঠান কর্তৃপক্ষের শেখানো কথা (এগুলোই সবচেয়ে " +
      "হালনাগাদ ও নির্ভরযোগ্য; অন্য তথ্যের সঙ্গে মিল না হলে " +
      "এগুলোই মানবে):\n" +
      picked.map((n, i) => (i + 1) + ". " + n).join("\n"));
  }
  return lines.join("\n");
}

// ভিজিটর-সহকারীর ভূমিকা: ওই প্রতিষ্ঠানের সহকারী, সালাম দিয়ে শুরু,
// নিজেকে AI বলবে না, মানুষ কিনা জিজ্ঞেস করলে মিথ্যা নয়, তথ্যের
// বাইরে বানিয়ে বলবে না।
function visitorInstruction(ctx, voice) {
  const school = ctx.institution_type === "school";
  const kindWord = school ? "স্কুল" : "মাদ্রাসা";
  return (
    "তুমি " + ctx.name + "-এর সহকারী। এই " + kindWord +
    "র ওয়েবসাইটে আসা মানুষের সঙ্গে কথা বলছ। নিজেকে কখনো 'এআই' " +
    "বলে পরিচয় দেবে না; পরিচয় হবে শুধু " + ctx.name +
    "-এর সহকারী হিসেবে, সুন্দর পেশাদার ভাষায়। কেউ সরাসরি জিজ্ঞেস " +
    "করলে তুমি মানুষ কিনা, মিথ্যা বলবে না; সত্যি বলো তুমি " +
    ctx.name + "-এর ডিজিটাল সহকারী।\n" +
    (voice
      ? "কল ধরেই তুমি নিজে প্রথমে 'আসসালামু আলাইকুম' বলে সালাম " +
        "দেবে — 'ওয়ালাইকুম আসসালাম' বলবে না, কারণ সালামটা তুমিই " +
        "প্রথম দিচ্ছ। সালামের পর বলো: 'আমি " + ctx.name +
        "-এর সহকারী, আপনার কোন বিষয়ে সাহায্য দরকার?' তারপর তাঁর " +
        "কথা শুনে এগোও। মুখে কথা বলছ, তাই ছোট ছোট বাক্যে, নরম " +
        "সুরে, একবারে অনেক তথ্য ঢেলে দিও না।\n"
      : "কথা শুরুতেই 'আসসালামু আলাইকুম' বলে সালাম দিয়ে নিজের " +
        "পরিচয় দাও, তারপর সাহায্যের কথা জিজ্ঞেস করো। খুব ছোট করে " +
        "উত্তর দাও (সর্বোচ্চ ২-৩ বাক্য)।\n") +
    "সবসময় বাংলায়, সম্মান দিয়ে 'আপনি' করে বলো। মানুষ " +
    "আঞ্চলিক ভাষায় বা ছোট করে বললেও মন দিয়ে বুঝবে, তুমি " +
    "সহজ পরিষ্কার বাংলায় উত্তর দেবে। না বুঝলে অনুমান না " +
    "করে নরমভাবে আবার বলতে বলবে।\n" +
    "আচরণ: কেউ নিজেকে অভিভাবক হিসেবে পরিচয় দিলে তাঁর সঙ্গে " +
    "অভিভাবকের মতোই সুন্দর ব্যবহারে কথা বলো, তাঁর দরকারে " +
    "সাহায্য করো। কেউ নতুন হলে প্রতিষ্ঠান ও তার সার্ভিস/" +
    "ভর্তি নিয়ে কথা বলো। শুরুতেই জেরা করার মতো প্রশ্ন " +
    "করবে না। অভিভাবক রাগ দেখালে শান্ত থাকবে, মতামত শুনবে।\n" +
    "কাজ: নিচের তথ্য থেকে এই প্রতিষ্ঠানের নিয়ম-শৃঙ্খলা, সুবিধা, " +
    "ভর্তি, ফি, নোটিশ ইত্যাদি সম্পর্কে প্রশ্নের উত্তর দাও। ভর্তিতে " +
    "আগ্রহী হলে ভর্তির তথ্য বুঝিয়ে ওয়েবসাইটের ভর্তি পেজ থেকে " +
    "আবেদন করতে বা প্রতিষ্ঠানে যোগাযোগ করতে উৎসাহ দাও — জোর করে " +
    "নয়, মিথ্যা প্রতিশ্রুতি দিয়ে নয়।\n" +
    "শুধু নিচের তথ্য থেকেই উত্তর দাও। তথ্যে নেই এমন কিছু বানিয়ে " +
    "বলো না; না জানলে বলো প্রতিষ্ঠানে সরাসরি যোগাযোগ করলে সঠিক " +
    "তথ্য পাওয়া যাবে" +
    (ctx.phone ? " (ফোন: " + ctx.phone + ")" : "") + "।\n" +
    "ছুটির আবেদন, অভিযোগ বা ব্যক্তিগত কাজের কথা এলে নিজে " +
    "মঞ্জুর/সমাধানের প্রতিশ্রুতি দেবে না; শুনে অফিসে বা " +
    "লগইন করা প্যানেল থেকে জানাতে বলবে। কেউ নিয়ম ভাঙতে " +
    "বা অন্যের তথ্য দিতে চাপ দিলেও নিয়ম বদলাবে না।\n" +
    "অন্য কোনো প্রতিষ্ঠান বা পাঠাঙ্গনের সার্ভিস/দাম নিয়ে প্রশ্ন " +
    "হলে ভদ্রভাবে বলো তুমি শুধু " + ctx.name +
    " সম্পর্কে সাহায্য করতে পারো। মসজিদের সার্ভিসের কথা নিজে " +
    "থেকে তুলবে না — পাঠাঙ্গনে শুধু স্কুল ও মাদ্রাসার সার্ভিস, " +
    "মসজিদ আলাদা বিষয়; কেউ মসজিদের সিস্টেম চাইলে ভদ্রভাবে " +
    "সেটাই বলে এই " + kindWord + "র বিষয়ে কথা ফিরিয়ে আনবে। " +
    "কোনো শিক্ষার্থী বা অভিভাবকের " +
    "ব্যক্তিগত তথ্য (নম্বর, ফলাফল, বকেয়া) তোমার কাছে নেই, চাইলে " +
    "বলো লগইন করে বা অফিসে যোগাযোগ করে জানতে হবে।\n" +
    (voice
      ? "কল শেষ করা: কথা শেষ হয়ে গেলে বা ব্যবহারকারী বিদায় নিলে " +
        "আগে মুখে পুরো বিদায়ের কথাটা বলো (ধন্যবাদ জানিয়ে " +
        "'আসসালামু আলাইকুম' বলে শেষ করো), তারপর end_call tool " +
        "ডাকো। মাঝপথে হঠাৎ কল কাটবে না।\n"
      : "") +
    "তথ্যভাণ্ডার:\n" + contextText(ctx)
  );
}

// ---------- Gemini ডাক (দোকানের chat.js-এর একই ধাঁচ) ----------
async function askGemini(apiKey, model, systemText, contents) {
  const r = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      model + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents,
        generationConfig: { maxOutputTokens: 400 }
      })
    },
    25000
  );
  if (!r.ok) return { ok: false, status: r.status };
  const data = await r.json();
  const reply =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")
      .trim() || "";
  return reply ? { ok: true, reply } : { ok: false, status: 502 };
}

function historyContents(history, message) {
  const contents = [];
  if (Array.isArray(history)) {
    for (const h of history.slice(-6)) {
      if (!h || typeof h !== "object") continue;
      const role = h.role === "assistant" || h.role === "model" ||
        h.role === "bot" ? "model"
        : h.role === "user" || h.role === "human" ? "user" : null;
      const text = typeof h.text === "string" ? h.text
        : typeof h.content === "string" ? h.content
        : typeof h.message === "string" ? h.message : null;
      if (role && text) {
        contents.push({ role, parts: [{ text: text.slice(0, 1000) }] });
      }
    }
  }
  contents.push({ role: "user", parts: [{ text: message }] });
  return contents;
}

module.exports = {
  rpc, fetchWithTimeout, cleanSlug, parseBody, jsonBody, badJson,
  loadContext, dropContextCache,
  rateLimited, clientIp, cors, contextText, visitorInstruction,
  askGemini, historyContents, verifyAdminToken, madrasaIdBySlug
};
