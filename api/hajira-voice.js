// step86: হাজিরা সেভ করা অডিও আবার চালু (HM নির্দেশ
// 2027-01-01 রাত)। step70-তে ring-only করে এই endpoint
// বন্ধ ছিল; পুরনো নকশা (step33/42/43) ফিরিয়ে আনা হলো।
//
// POST {madrasa_id} → ওই প্রতিষ্ঠানের pending/failed
// variant (shared/v2/present.wav, shared/v2/absent.wav)
// Gemini TTS (gemini-2.5-flash-preview-tts, voice Kore,
// দোকানের সহকারীর একই key — সেটিংস/env থেকে; প্রতিষ্ঠানের
// নিজের key নয়, পুরনো নকশাই এমন ছিল) দিয়ে বানিয়ে WAV
// করে hajira-voice bucket-এ তোলে, সারি ready করে।
// Shared ফাইল আগে থেকে bucket-এ থাকলে নতুন করে বানায় না,
// ওই path-এর সব প্রতিষ্ঠানের সারি ready করে (markPathReady)।
// একবার বানানোই cache; প্রতি কলে খরচ নেই।
// লাগবে env INSTITUTE_SUPABASE_SERVICE_ROLE_KEY; না থাকলে
// not_configured, বাকি সব চলবে। IP প্রতি ঘণ্টায় ২০ বার সীমা।

const { loadSettings, activeKeys } = require("./_settings");

const SUPABASE_URL = (
  process.env.INSTITUTE_SUPABASE_URL ||
  process.env.LEAD_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co"
).replace(/\/$/, "");
const BUCKET = "hajira-voice";
const TTS_MODEL =
  process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
const TTS_VOICE = process.env.GEMINI_TTS_VOICE || "Kore";

function serviceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 20;
}

async function sb(path, options) {
  const key = serviceKey();
  const r = await fetch(SUPABASE_URL + path, {
    ...options,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      ...(options && options.headers ? options.headers : {}),
    },
  });
  return r;
}

async function markPathReady(storagePath) {
  // shared ফাইল: ওই path-এর সব প্রতিষ্ঠানের সারি একসঙ্গে ready।
  await sb(
    "/rest/v1/hajira_voice_files?storage_path=eq." +
      encodeURIComponent(storagePath),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        status: "ready",
        error: "",
        generated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    }
  );
}

async function fileExists(storagePath) {
  const r = await fetch(
    SUPABASE_URL + "/storage/v1/object/public/" + BUCKET + "/" + storagePath,
    { method: "HEAD" }
  );
  return r.ok;
}

// Gemini TTS PCM (24kHz, mono, 16-bit) → WAV।
function pcmToWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function generateWav(apiKey, text) {
  const r = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      TTS_MODEL + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: TTS_VOICE } },
          },
        },
      }),
    }
  );
  if (!r.ok) throw new Error("tts_" + r.status);
  const j = await r.json();
  const part =
    j && j.candidates && j.candidates[0] &&
    j.candidates[0].content && j.candidates[0].content.parts &&
    j.candidates[0].content.parts.find((p) => p.inlineData && p.inlineData.data);
  if (!part) throw new Error("tts_no_audio");
  const mime = part.inlineData.mimeType || "";
  const rateMatch = /rate=(\d+)/.exec(mime);
  const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  return pcmToWav(Buffer.from(part.inlineData.data, "base64"), rate);
}

async function uploadWav(storagePath, wav) {
  const r = await sb("/storage/v1/object/" + BUCKET + "/" + storagePath, {
    method: "POST",
    headers: { "Content-Type": "audio/wav", "x-upsert": "true" },
    body: wav,
  });
  if (!r.ok) throw new Error("upload_" + r.status);
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, code: "method_not_allowed" });
  }
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    (req.socket && req.socket.remoteAddress) || "unknown";
  if (rateLimited(ip)) {
    return res.status(429).json({ ok: false, code: "rate_limited" });
  }
  if (!serviceKey()) {
    return res.status(503).json({ ok: false, code: "not_configured" });
  }
  const body = typeof req.body === "string"
    ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })()
    : (req.body || {});
  const madrasaId = String(body.madrasa_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(madrasaId)) {
    return res.status(400).json({ ok: false, code: "bad_madrasa_id" });
  }

  const listRes = await sb(
    "/rest/v1/hajira_voice_files?madrasa_id=eq." +
      encodeURIComponent(madrasaId) +
      "&select=variant,text_content,storage_path,status"
  );
  if (!listRes.ok) {
    return res.status(502).json({ ok: false, code: "list_failed" });
  }
  const rows = await listRes.json();

  let generated = 0, reused = 0;
  const failed = [];
  let keys = null;

  for (const row of rows) {
    if (row.status === "ready") { reused++; continue; }
    try {
      if (await fileExists(row.storage_path)) {
        await markPathReady(row.storage_path);
        reused++;
        continue;
      }
      if (!keys) {
        let settings = null;
        try { settings = await loadSettings(); } catch { settings = null; }
        keys = activeKeys(settings, "institute") || [];
        if (!keys.length && process.env.GEMINI_API_KEY) {
          keys = [process.env.GEMINI_API_KEY];
        }
      }
      if (!keys.length) throw new Error("no_tts_key");
      let wav = null, lastErr = null;
      for (const key of keys) {
        try { wav = await generateWav(key, row.text_content); break; }
        catch (e) { lastErr = e; }
      }
      if (!wav) throw lastErr || new Error("tts_failed");
      await uploadWav(row.storage_path, wav);
      await markPathReady(row.storage_path);
      generated++;
    } catch (e) {
      failed.push({ variant: row.variant, error: String(e && e.message || e) });
      try {
        await sb(
          "/rest/v1/hajira_voice_files?madrasa_id=eq." +
            encodeURIComponent(madrasaId) +
            "&variant=eq." + encodeURIComponent(row.variant),
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
            body: JSON.stringify({
              status: "failed",
              error: String(e && e.message || e),
              updated_at: new Date().toISOString(),
            }),
          }
        );
      } catch { /* সারি failed করা না গেলেও উত্তর যাবে */ }
    }
  }

  const remaining = rows.filter(
    (r) => r.status !== "ready" &&
      !failed.some((f) => f.variant === r.variant)
  ).length - generated - reused;
  return res.status(200).json({
    ok: true,
    disabled: false,
    ring_only: false,
    voice_enabled: true,
    generated,
    reused,
    failed,
    remaining: Math.max(0, remaining),
  });
};

// test-এর জন্য
module.exports._internals = { pcmToWav, rateLimited };
