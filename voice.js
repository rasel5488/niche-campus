// ওয়েবসাইট ভয়েস AI — আলাদা অংশ (চ্যাট app.js থেকে স্বতন্ত্র, পরে বদলানো/সরানো সহজ)
// প্যানেল খুললে চ্যাটই মূল; চ্যাট ফর্মের উপরে "কথা বলুন" বোতাম থাকে।
// শব্দ: মাইক 16kHz PCM পাঠানো, AI-এর 24kHz PCM বাজানো, মাঝখানে থামিয়ে কথা (barge-in) চলবে।
(function () {
  "use strict";
  var panel = document.getElementById("chat-panel");
  var form = document.getElementById("chat-form");
  var body = document.getElementById("chat-body");
  if (!panel || !form) return;

  var bar = document.createElement("div");
  bar.className = "voice-bar";
  bar.innerHTML =
    '<button type="button" class="voice-btn" id="voice-start">' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 19v3"/></svg>' +
    "<span>কথা বলুন</span></button>" +
    '<span class="voice-status" id="voice-status" role="status"></span>' +
    '<button type="button" class="voice-stop" id="voice-stop" hidden>বন্ধ করুন</button>';
  form.parentNode.insertBefore(bar, form);

  var startBtn = bar.querySelector("#voice-start");
  var stopBtn = bar.querySelector("#voice-stop");
  var statusEl = bar.querySelector("#voice-status");

  var ws = null, stream = null, audioCtx = null, processor = null, sourceNode = null;
  var playCtx = null, nextPlayTime = 0, playing = [];
  var active = false, timer = null, modelName = "";

  function setStatus(text) { statusEl.textContent = text || ""; }
  function addBubble(text, cls) {
    if (!body || !text) return;
    var div = document.createElement("div");
    div.className = "msg " + cls; div.textContent = text;
    body.appendChild(div); body.scrollTop = body.scrollHeight;
  }
  function b64FromBuffer(buf) {
    var bytes = new Uint8Array(buf), bin = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }
  function bufferFromB64(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function stopPlayback() {
    playing.forEach(function (s) { try { s.stop(); } catch (e) {} });
    playing = []; nextPlayTime = 0;
  }
  function playPcm24k(arrayBuffer) {
    if (!playCtx) playCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    if (playCtx.state === "suspended") playCtx.resume();
    var int16 = new Int16Array(arrayBuffer);
    var float32 = new Float32Array(int16.length);
    for (var i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
    var buffer = playCtx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    var src = playCtx.createBufferSource();
    src.buffer = buffer; src.connect(playCtx.destination);
    var startAt = Math.max(playCtx.currentTime, nextPlayTime);
    src.start(startAt);
    nextPlayTime = startAt + buffer.duration;
    playing.push(src);
    src.onended = function () { playing = playing.filter(function (s) { return s !== src; }); };
    setStatus("বলছি…");
  }

  function cleanup() {
    active = false;
    if (timer) { clearTimeout(timer); timer = null; }
    stopPlayback();
    if (processor) { try { processor.disconnect(); } catch (e) {} processor = null; }
    if (sourceNode) { try { sourceNode.disconnect(); } catch (e) {} sourceNode = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    if (audioCtx) { audioCtx.close().catch(function () {}); audioCtx = null; }
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    startBtn.hidden = false; stopBtn.hidden = true;
  }
  function stopVoice(message) {
    var was = active;
    cleanup();
    setStatus(message || "");
    if (was && message) addBubble(message, "bot");
  }

  function handleToolCall(calls) {
    var responses = [];
    var dest = null;
    (calls || []).forEach(function (call) {
      if (call.name === "open_payment_page") dest = "/payment";
      if (call.name === "open_page" && call.args && call.args.page) dest = "/" + call.args.page;
      responses.push({ id: call.id, name: call.name, response: { result: "ok" } });
    });
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
    if (dest) {
      setStatus("পেজ খুলে দিচ্ছি…");
      setTimeout(function () { cleanup(); location.href = dest; }, 1600);
    }
  }

  function onServerMessage(event) {
    var msg;
    try { msg = JSON.parse(event.data); } catch (e) { return; }
    if (msg.setupComplete) {
      setStatus("শুনছি…");
      ws.send(JSON.stringify({
        clientContent: {
          turns: [{ role: "user", parts: [{ text: "আসসালামু আলাইকুম। কথা শুরু করুন।" }] }],
          turnComplete: true
        }
      }));
      return;
    }
    if (msg.toolCall) { handleToolCall(msg.toolCall.functionCalls); return; }
    var sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) { stopPlayback(); setStatus("শুনছি…"); }
    var parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    parts.forEach(function (p) {
      if (p.inlineData && p.inlineData.data) playPcm24k(bufferFromB64(p.inlineData.data));
    });
    if (sc.outputTranscription && sc.outputTranscription.text && sc.turnComplete) {
      addBubble(sc.outputTranscription.text, "bot");
    }
    if (sc.inputTranscription && sc.inputTranscription.text && sc.turnComplete) {
      addBubble(sc.inputTranscription.text, "user");
    }
    if (sc.turnComplete) setStatus("শুনছি…");
  }

  function startCapture() {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    sourceNode = audioCtx.createMediaStreamSource(stream);
    processor = audioCtx.createScriptProcessor(4096, 1, 1);
    var ratio = audioCtx.sampleRate / 16000;
    processor.onaudioprocess = function (e) {
      if (!active || !ws || ws.readyState !== WebSocket.OPEN) return;
      var input = e.inputBuffer.getChannelData(0);
      var outLen = Math.floor(input.length / ratio);
      var pcm = new Int16Array(outLen);
      for (var i = 0; i < outLen; i++) {
        var s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      ws.send(JSON.stringify({
        realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: b64FromBuffer(pcm.buffer) } }
      }));
    };
    sourceNode.connect(processor);
    processor.connect(audioCtx.destination);
  }

  function startVoice() {
    if (active) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      addBubble("দুঃখিত, এই ব্রাউজারে মাইক ব্যবহার করা যাচ্ছে না। লিখে প্রশ্ন করুন।", "bot");
      return;
    }
    active = true;
    startBtn.hidden = true; stopBtn.hidden = false;
    setStatus("যুক্ত হচ্ছে…");
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      .then(function (s) {
        stream = s;
        return fetch("/api/voice-token", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }); })
      .then(function (res) {
        if (!active) return;
        if (res.status === 429) return stopVoice("একটু বেশি চেষ্টা হয়ে গেছে। কিছুক্ষণ পরে আবার কথা বলুন, অথবা লিখে প্রশ্ন করুন।");
        if (res.status !== 200 || !res.data.token) {
          return stopVoice("দুঃখিত, ভয়েস এখন চালু করা যাচ্ছে না। লিখে প্রশ্ন করুন, অথবা যোগাযোগ ফর্মে তথ্য দিন।");
        }
        modelName = res.data.model || "";
        ws = new WebSocket(res.data.wsUrl + "?access_token=" + encodeURIComponent(res.data.token));
        ws.onopen = function () {
          ws.send(JSON.stringify({ setup: { model: "models/" + modelName } }));
          startCapture();
        };
        ws.onmessage = onServerMessage;
        ws.onerror = function () { if (active) stopVoice("দুঃখিত, সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।"); };
        ws.onclose = function () { if (active) stopVoice("কথা শেষ হয়েছে। আবার বলতে চাইলে \"কথা বলুন\" চাপুন।"); };
        timer = setTimeout(function () {
          stopVoice("সময় শেষ হয়েছে। আবার কথা বলতে চাইলে \"কথা বলুন\" চাপুন।");
        }, (res.data.maxSeconds || 300) * 1000);
      })
      .catch(function () {
        stopVoice("মাইকের অনুমতি পাওয়া যায়নি। অনুমতি দিয়ে আবার চেষ্টা করুন, অথবা লিখে প্রশ্ন করুন।");
      });
  }

  startBtn.addEventListener("click", startVoice);
  stopBtn.addEventListener("click", function () { stopVoice("কথা বন্ধ করা হয়েছে।"); });
  // প্যানেল বন্ধ করলে ভয়েসও বন্ধ
  new MutationObserver(function () { if (panel.hidden && active) stopVoice(""); })
    .observe(panel, { attributes: true, attributeFilter: ["hidden"] });
})();
