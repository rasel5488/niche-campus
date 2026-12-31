// পাঠাঙ্গন অনলাইন পেমেন্ট (বিকাশ, SMS-ডিটেক্ট যাচাই)
// ধাঁচ api/lead.js-এর মতোই: একই Institute Supabase প্রজেক্ট, একই env নাম
// (LEAD_SUPABASE_URL / LEAD_SUPABASE_ANON_KEY) + একই fallback।
// আসল কাজ ডেটাবেসের RPC ফাংশনে হয়, এখানে শুধু ইনপুট যাচাই করে ডাকা হয়:
//   payment_lookup_institution(p_code)
//     -> { found, institution_name, institution_type, public_code }
//   payment_create_order(p_institution, p_contact, p_phone, p_package, p_billing,
//                        p_product, p_institution_code)
//     -> { order_id, order_code, amount }
//        p_product: 'website' | 'app' | 'both' (দাম একই, পছন্দটাই অর্ডারে যায়)
//        p_institution_code: রিনিউ হলে প্রতিষ্ঠানের আইডি (যেমন PA-1001), নইলে null
//   payment_submit_trx(p_order_id, p_trx_id, p_sender_number, p_method)
//     নম্বর + TrxID + পরিমাণ + মাধ্যম চারটাই SMS-এর সঙ্গে মিললেই matched
//     -> { status, message_bn }
//   payment_order_status(p_order_id)
//     -> { status, message_bn }   (ডেটাবেস ওয়ার্কারের কাছে এই নামেই চাওয়া হয়েছে)
// ব্যর্থ হলে সৎভাবে ব্যর্থ বলা হয়, ভুয়া সফল বার্তা নয়।

const LEAD_SUPABASE_URL = process.env.LEAD_SUPABASE_URL || "https://tqrtftnqtpiawfcqqgqz.supabase.co";
const LEAD_SUPABASE_ANON_KEY =
  process.env.LEAD_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRxcnRmdG5xdHBpYXdmY3FxZ3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NzI0MjAsImV4cCI6MjExMzM0ODQyMH0.3f9ZK-FQ-hglFMCzmdf4rBBNPiVCT6QUreAQO342tkU"; // anon key fallback, lead.js-এর একই

const { rateLimited, clientIp, fetchWithTimeout, jsonBody, badJson } =
  require("./_institute");

const PACKAGES = ["small", "medium", "large"];
const BILLINGS = ["monthly", "half_yearly", "yearly"];
const PRODUCTS = ["website", "app", "both"];

// প্রতিষ্ঠানের আইডি স্বাভাবিক করা (যেমন pa-1001 -> PA-1001); ভুল আকার হলে ""
function cleanCode(code) {
  const c = String(code || "").trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{2,31}$/.test(c) ? c : "";
}

// মোবাইল নম্বর স্বাভাবিক করা: +8801… / 8801… এলে 01… করা হয় (lead.js-এর মতো ১১ ডিজিট)
function cleanPhone(phone) {
  let p = String(phone || "")
    .replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d))
    .replace(/[\s-]/g, "");
  if (p.startsWith("+880")) p = "0" + p.slice(4);
  else if (p.startsWith("880") && p.length === 13) p = "0" + p.slice(3);
  return p;
}

// Supabase RPC ডাকা; উত্তর object, এক-সারির array বা scalar — সবই সামলানো হয়
async function callRpc(fn, params) {
  const r = await fetchWithTimeout(LEAD_SUPABASE_URL + "/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: {
      apikey: LEAD_SUPABASE_ANON_KEY,
      Authorization: "Bearer " + LEAD_SUPABASE_ANON_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(params)
  }, 15000);
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!r.ok) {
    // বিস্তারিত শুধু সার্ভার লগে, গ্রাহককে কাঁচা ডেটাবেস এরর দেখানো হয় না
    console.error("payment rpc failed", fn, r.status, String(text).slice(0, 300));
    const err = new Error("rpc_failed");
    err.status = r.status;
    // ডেটাবেসের নিজের বার্তা ধরে রাখা হয়: বাংলা বার্তা হলে (যেমন
    // "এই TrxID ইতিমধ্যে অন্য অর্ডারে ব্যবহৃত হয়েছে।") catch সেটাই
    // কাস্টমারকে দেখায়; ইংরেজি/কারিগরি এরর সাধারণ বার্তায় ঢাকা থাকে।
    if (data && typeof data.message === "string") err.dbMessage = data.message;
    throw err;
  }
  if (Array.isArray(data)) data = data.length ? data[0] : null;
  return data;
}

function fail(res, code, messageBn) {
  return res.status(code).json({ error: "payment_failed", message_bn: messageBn });
}

// অপব্যবহারের সীমা (IP প্রতি, instance-ভিত্তিক): PA-1001 খুঁজে বের
// করা, অর্ডার স্প্যাম ও TrxID অনুমান ঠেকাতে। status polling স্বাভাবিক
// (২০ সেকেন্ডে একবার, সর্বোচ্চ ১৫ বার) বলে সেটার সীমা বেশি।
const ACTION_LIMITS = {
  lookup: 30, create: 10, submit_trx: 20, status: 120, check_coupon: 60
};
function paymentRateLimited(req, action, body) {
  const limit = ACTION_LIMITS[action];
  if (!limit) return false;
  const ip = clientIp(req);
  if (rateLimited("pay-" + action + ":" + ip, limit, 60 * 60 * 1000)) {
    return true;
  }
  // একই অর্ডারে TrxID অনুমানের আলাদা সীমা (IP বদলালেও)
  if (action === "submit_trx" && body && body.order_id != null &&
      rateLimited("pay-trx-order:" + String(body.order_id).slice(0, 64),
                  10, 60 * 60 * 1000)) {
    return true;
  }
  return false;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const parsed = jsonBody(req);
  if (!parsed.ok) return badJson(res);
  const body = parsed.body;
  const action = String(body.action || "");
  if (paymentRateLimited(req, action, body)) {
    return res.status(429).json({
      error: "rate_limited",
      message_bn: "অনেকবার চেষ্টা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পরে আবার চেষ্টা করুন।"
    });
  }

  try {
    if (action === "lookup") {
      // লগইন ছাড়া রিনিউ: আইডি দিয়ে প্রতিষ্ঠানের নাম দেখানো হয়, যাতে
      // নাম মিলিয়ে নিশ্চিত না করে কেউ ভুল প্রতিষ্ঠানে টাকা না পাঠায়।
      const code = cleanCode(body.code || body.institution_code);
      if (!code) {
        return res.status(400).json({
          error: "missing_or_invalid_fields",
          message_bn: "প্রতিষ্ঠানের আইডি ঠিকমতো লিখুন — যেমন: PA-1001।"
        });
      }
      const row = await callRpc("payment_lookup_institution", { p_code: code });
      if (!row || row.found !== true) {
        return res.status(200).json({
          ok: true,
          found: false,
          message_bn: "এই আইডিতে কোনো প্রতিষ্ঠান পাওয়া যায়নি। আইডিটি ঠিক আছে কিনা দেখে আবার চেষ্টা করুন — নাম না মিললে রিনিউ এগোনো যাবে না।"
        });
      }
      if (!row.institution_name) {
        return fail(res, 502, "দুঃখিত, প্রতিষ্ঠানের নাম জানা যায়নি। অনুগ্রহ করে কিছুক্ষণ পরে আবার চেষ্টা করুন।");
      }
      return res.status(200).json({
        ok: true,
        found: true,
        institution_name: String(row.institution_name),
        institution_type: row.institution_type ? String(row.institution_type) : "",
        public_code: row.public_code ? String(row.public_code) : code
      });
    }

    if (action === "check_coupon") {
      const row = await callRpc("payment_coupon_check", { p_code: String(body.coupon||"").trim().toUpperCase(), p_package: String(body.package||"small"), p_billing: String(body.billing||"monthly") });
      return res.status(200).json(row || { ok:false, message_bn:"Coupon ঠিক নয়।" });
    }
    if (action === "create") {
      const institution = String(body.institution || "").trim().slice(0, 150);
      const contact = String(body.contact || "").trim().slice(0, 100);
      const phone = cleanPhone(body.phone);
      const pkg = String(body.package || "");
      const billing = String(body.billing || "");
      // পণ্যের পছন্দ: না পাঠালে আগের মতোই দুটোই ধরা হয়; ভুল মান এলে অর্ডার নয়
      const product = body.product == null || body.product === "" ? "both" : String(body.product);
      // রিনিউ হলে প্রতিষ্ঠানের আইডি, নতুন কাস্টমার হলে null
      const rawCode = body.institution_code == null ? "" : String(body.institution_code).trim();
      const institutionCode = rawCode ? cleanCode(rawCode) : null;
      if (!institution || !contact || !/^01[3-9][0-9]{8}$/.test(phone) ||
          PACKAGES.indexOf(pkg) < 0 || BILLINGS.indexOf(billing) < 0 ||
          PRODUCTS.indexOf(product) < 0 || (rawCode && !institutionCode)) {
        return res.status(400).json({
          error: "missing_or_invalid_fields",
          message_bn: "অনুগ্রহ করে প্রতিষ্ঠানের নাম, যোগাযোগের নাম ও সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন, আর প্যাকেজ বেছে নিন।"
        });
      }
      let institutionName = institution;
      if (institutionCode) {
        // রিনিউ: সার্ভারেও আইডি যাচাই করা হয় — প্রতিষ্ঠান না মিললে অর্ডার তৈরি হয় না,
        // আর অর্ডারে ডেটাবেসের আসল নামটাই যায় (ব্রাউজার থেকে বদলানো নাম নয়)।
        const found = await callRpc("payment_lookup_institution", { p_code: institutionCode });
        if (!found || found.found !== true || !found.institution_name) {
          return res.status(400).json({
            error: "institution_not_found",
            message_bn: "এই আইডিতে কোনো প্রতিষ্ঠান পাওয়া যায়নি, তাই রিনিউ অর্ডার তৈরি করা হয়নি। আইডি ও প্রতিষ্ঠানের নাম মিলিয়ে আবার চেষ্টা করুন।"
          });
        }
        institutionName = String(found.institution_name).slice(0, 150);
      }
      const order = await callRpc("payment_create_order", {
        p_institution: institutionName,
        p_contact: contact,
        p_phone: phone,
        p_package: pkg,
        p_billing: billing,
        p_product: product,
        p_institution_code: institutionCode,
        p_coupon: String(body.coupon || "").trim().toUpperCase() || null
      });
      if (!order || order.order_id == null || order.amount == null) {
        return fail(res, 502, "দুঃখিত, অর্ডার তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন, অথবা যোগাযোগ ফর্মে তথ্য দিন — আমরা ফোন করব।");
      }
      return res.status(200).json({
        ok: true,
        order_id: order.order_id,
        order_code: order.order_code || "",
        amount: Number(order.amount)
      });
    }

    if (action === "submit_trx" || action === "status") {
      const orderId = body.order_id;
      const orderIdOk =
        (typeof orderId === "number" && Number.isFinite(orderId)) ||
        (typeof orderId === "string" && /^[A-Za-z0-9-]{1,64}$/.test(orderId));
      if (!orderIdOk) {
        return res.status(400).json({
          error: "missing_or_invalid_fields",
          message_bn: "অর্ডারের তথ্য পাওয়া যায়নি। অনুগ্রহ করে পেজটি আবার খুলে চেষ্টা করুন।"
        });
      }

      if (action === "status") {
        const st = await callRpc("payment_order_status", { p_order_id: orderId });
        const row = (st && typeof st === "object") ? st : { status: st };
        if (!row || !row.status) {
          return fail(res, 502, "দুঃখিত, অর্ডারের অবস্থা জানা যায়নি। কিছুক্ষণ পরে আবার চেক করুন।");
        }
        return res.status(200).json({
          ok: true,
          status: String(row.status),
          message_bn: row.message_bn ? String(row.message_bn) : "",
          order_code: row.order_code || "",
          amount: row.amount != null ? Number(row.amount) : null
        });
      }

      const trxId = String(body.trx_id || "").replace(/\s/g, "").toUpperCase();
      if (!/^[A-Z0-9]{6,20}$/.test(trxId)) {
        return res.status(400).json({
          error: "missing_or_invalid_fields",
          message_bn: "ট্রানজেকশন আইডি ঠিকমতো লিখুন — বিকাশের SMS-এ থাকা আইডিটি হুবহু বসান।"
        });
      }
      // মাধ্যম: ক্লায়েন্ট পাঠায়, এখানে যাচাই হয়, তারপর DB-র
      // ৪-আর্গুমেন্ট payment_submit_trx-এ p_method হিসেবে যায়
      // (step71, audit ৯) — বিকাশ বেছে নগদের SMS দিলে আর match নয়।
      // রকেটের নম্বর এখনো চালু নয় — রকেট বেছে জমা দিলে ফিরিয়ে
      // দেওয়া হয় (নম্বর চালু হলে এখানেও যোগ করতে হবে)। মাধ্যম না
      // পাঠালে (পুরনো ক্যাশের পেজ) p_method null যায়, তখন মাধ্যম
      // মেলানো হয় না — বাকি তিনটি মিললেই আগের মতো চলবে।
      const method = String(body.method || "").trim().toLowerCase();
      if (method === "rocket") {
        return res.status(400).json({
          error: "method_coming_soon",
          message_bn: "রকেট মাধ্যমে পেমেন্ট শীঘ্রই আসছে। অনুগ্রহ করে বিকাশ বা নগদ বেছে টাকা পাঠান।"
        });
      }
      if (method && method !== "bkash" && method !== "nagad") {
        return res.status(400).json({
          error: "invalid_method",
          message_bn: "পেমেন্টের মাধ্যম ঠিকমতো বেছে নিন — বিকাশ বা নগদ।"
        });
      }
      const senderNumber = cleanPhone(body.sender_number);
      if (!/^01[3-9][0-9]{8}$/.test(senderNumber)) {
        return res.status(400).json({
          error: "missing_or_invalid_fields",
          message_bn: "যে নম্বর থেকে টাকা পাঠিয়েছেন সেই সঠিক মোবাইল নম্বর দিন — 01 দিয়ে শুরু, ১১ সংখ্যা।"
        });
      }
      const result = await callRpc("payment_submit_trx", {
        p_order_id: orderId,
        p_trx_id: trxId,
        p_sender_number: senderNumber,
        p_method: method || null
      });
      const row = (result && typeof result === "object") ? result : { status: result };
      if (!row || !row.status) {
        return fail(res, 502, "দুঃখিত, ট্রানজেকশন আইডি জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।");
      }
      return res.status(200).json({
        ok: true,
        status: String(row.status),
        message_bn: row.message_bn ? String(row.message_bn) : ""
      });
    }

    return res.status(400).json({ error: "unknown_action" });
  } catch (e) {
    // ডেটাবেস বাংলা বার্তাসহ exception দিলে আসল কারণটাই কাস্টমারকে
    // দেখানো হয় (যেমন TrxID আগে ব্যবহৃত); ইংরেজি/কারিগরি এরর কাঁচা
    // দেখানো হয় না, সাধারণ বার্তায় ঢাকা থাকে।
    const dbMessage = e && typeof e.dbMessage === "string" ? e.dbMessage.trim() : "";
    if (dbMessage && /[ঀ-৿]/.test(dbMessage)) {
      return fail(res, 400, dbMessage.slice(0, 300));
    }
    // RPC এখনো তৈরি না থাকলে (404) বা ডেটাবেসে সমস্যা হলে সৎ ব্যর্থ বার্তা
    return fail(res, 502, "দুঃখিত, পেমেন্ট ব্যবস্থায় এখন সমস্যা হচ্ছে। অনুগ্রহ করে কিছুক্ষণ পরে আবার চেষ্টা করুন, অথবা যোগাযোগ ফর্মে তথ্য দিন — আমরা ফোন করব।");
  }
};
