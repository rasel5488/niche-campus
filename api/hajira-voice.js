// হাজিরা কলের ভয়েস বানানো (Vercel Serverless, step33+step35)
// প্রতিষ্ঠানপ্রতি মাত্র দুইটা variant (present/absent) একবারই বানানো হয় (Gemini TTS,
// সহকারীর একই key), Supabase storage-এর hajira-voice bucket-এ
// cache থাকে। পরে কল গেলে অ্যাপ ওই ফাইলটাই বাজায়, নতুন করে
// বানানো হয় না। নাম বদলালে DB-তে variant আবার pending হয়,
// তখন এই endpoint আবার ডাকলেই নতুন ফাইল তৈরি হবে।
//
// ডাক: POST /api/hajira-voice { madrasa_id }
// শুধু ওই প্রতিষ্ঠানের pending/failed variant বানায়; ready
// থাকলে কিছু করে না (idempotent)। অ্যাডমিন সেটিংস পেজ বা অ্যাপ
// voice.status='pending' দেখলে এই endpoint-এ ping দেবে।
//
// দরকারি env (Vercel shop project-এ বসাতে হবে, কোডে নয়):
// INSTITUTE_SUPABASE_SERVICE_ROLE_KEY — Institute Supabase-এর
// service-role key; storage-এ লেখা ও hajira_voice_files আপডেট
// শুধু এ দিয়েই হয়। Gemini key আগের মতোই সেটিংস/env থেকে।

const { loadSettings, activeKeys } = require("./_settings");
const { rateLimited, clientIp, cors } = require("./_institute");

const SUPABASE_URL = (
  process.env.INSTITUTE_SUPABASE_URL ||
  "https://tqrtftnqtpiawfcqqgqz.supabase.co"
).replace(/\/$/, "");
const TTS_MODEL =
  process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
const TTS_VOICE = process.env.GEMINI_TTS_VOICE || "Kore";
const BUCKET = "hajira-voice";

function serviceKey() {
  return process.env.INSTITUTE_SUPABASE_SERVICE_ROLE_KEY || "";
}

async function sb(path, options) {
  const r = await fetch(SUPABASE_URL + path, {
    ...options,
    headers: {
      apikey: serviceKey(),
      Authorization: "Bearer " + serviceKey(),
      ...(options && options.headers ? options.headers : {})
    }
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

// Gemini TTS দেয় raw PCM (16-bit, 24kHz, mono) — WAV মোড়ক লাগিয়ে
// দিলে সব ফোন/ব্রাউজার সরাসরি বাজাতে পারে।
function wavWrap(pcm, sampleRate) {
  const rate = sampleRate || 24000;
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write("WAVE", 8);
  head.write("fmt ", 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);          // PCM
  head.writeUInt16LE(1, 22);          // mono
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);   // byte rate
  head.writeUInt16LE(2, 32);          // block align
  head.writeUInt16LE(16, 34);         // bits
  head.write("data", 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

async function ttsWav(key, text) {
  const r = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      TTS_MODEL + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: TTS_VOICE } }
          }
        }
      })
    }
  );
  const data = await r.json().catch(() => null);
  const part = data && data.candidates && data.candidates[0] &&
    data.candidates[0].content && data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0];
  const b64 = part && part.inlineData && part.inlineData.data;
  if (!r.ok || !b64) {
    throw new Error("tts_" + r.status + ": " +
      JSON.stringify((data && data.error) || {}).slice(0, 200));
  }
  const mime = (part.inlineData && part.inlineData.mimeType) || "";
  const m = /rate=(\d+)/.exec(mime);
  return wavWrap(Buffer.from(b64, "base64"), m ? Number(m[1]) : 24000);
}

module.exports = async (req, res) => {
  if (cors(req, res)) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const madrasaId = String((req.body || {}).madrasa_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(madrasaId)) {
    return res.status(400).json({ error: "bad_madrasa_id" });
  }
  if (rateLimited("hajira-voice:" + clientIp(req), 20, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "rate_limited" });
  }
  if (!serviceKey()) {
    return res.status(503).json({ error: "not_configured" });
  }
  let settings = null;
  try { settings = await loadSettings(); } catch { settings = null; }
  const keys = activeKeys(settings);
  if (keys.length === 0) {
    return res.status(503).json({ error: "not_configured" });
  }

  let rows;
  try {
    rows = await sb(
      "/rest/v1/hajira_voice_files?madrasa_id=eq." + madrasaId +
        "&variant=in.(present,absent)" +
        "&status=in.(pending,failed)" +
        "&select=id,variant,text_content,storage_path",
      { method: "GET" });
  } catch (e) {
    return res.status(502).json({ error: "upstream", detail: e.message });
  }
  if (!rows || rows.length === 0) {
    return res.status(200).json({ ok: true, generated: 0, remaining: 0 });
  }

  let generated = 0;
  const failed = [];
  for (const row of rows) {
    try {
      let wav = null, lastErr = null;
      for (const key of keys) {
        try { wav = await ttsWav(key, row.text_content); break; }
        catch (e) { lastErr = e; }
      }
      if (!wav) throw lastErr || new Error("tts_failed");
      await sb("/storage/v1/object/" + BUCKET + "/" + row.storage_path, {
        method: "POST",
        headers: { "Content-Type": "audio/wav", "x-upsert": "true" },
        body: wav
      });
      await sb("/rest/v1/hajira_voice_files?id=eq." + row.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ready", error: "",
          generated_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
      });
      generated++;
    } catch (e) {
      failed.push(row.variant);
      try {
        await sb("/rest/v1/hajira_voice_files?id=eq." + row.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "failed", error: String(e.message).slice(0, 300),
            updated_at: new Date().toISOString()
          })
        });
      } catch (_) { /* পরের চেষ্টায় আবার হবে */ }
    }
  }
  return res.status(200).json({
    ok: failed.length === 0, generated, failed,
    remaining: failed.length
  });
};
module.exports.wavWrap = wavWrap;
