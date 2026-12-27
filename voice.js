// ওয়েবসাইট ভয়েস AI — আলাদা অংশ (চ্যাট app.js থেকে স্বতন্ত্র, পরে বদলানো/সরানো সহজ)
// প্যানেলের উপরে দুটো ট্যাব: "চ্যাট" আর "ভয়েস কল"। ভয়েস ট্যাবে অবতার কথা বলে।
// শব্দ: মাইক 16kHz PCM পাঠানো, AI-এর 24kHz PCM বাজানো, মাঝখানে থামিয়ে কথা (barge-in) চলবে।
(function () {
  "use strict";
  var panel = document.getElementById("chat-panel");
  var form = document.getElementById("chat-form");
  var body = document.getElementById("chat-body");
  if (!panel || !form) return;

  var head = panel.querySelector(".chat-head");
  var tabs = document.createElement("div");
  tabs.className = "support-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.innerHTML =
    '<button type="button" role="tab" class="support-tab is-active" id="tab-chat" aria-selected="true">চ্যাট</button>' +
    '<button type="button" role="tab" class="support-tab" id="tab-voice" aria-selected="false">' +
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.5 2.9.7a2 2 0 0 1 1.6 1.9z"/></svg>' +
    "<span>ভয়েস কল</span></button>";
  if (head && head.nextSibling) panel.insertBefore(tabs, head.nextSibling);
  else panel.insertBefore(tabs, panel.firstChild);

  var view = document.createElement("div");
  view.className = "voice-view";
  view.id = "voice-view";
  view.hidden = true;
  view.innerHTML =
    '<div class="voice-avatar" id="voice-avatar">' +
    '<span class="voice-ring ring-1"></span><span class="voice-ring ring-2"></span>' +
    '<img class="voice-photo photo-idle" src="/images/assistant-idle.webp" alt="পাঠাঙ্গন সহকারী" width="512" height="512">' +
    '<img class="voice-photo photo-speaking" src="/images/assistant-speaking.webp" alt="" aria-hidden="true" width="512" height="512"></div>' +
    '<p class="voice-name">পাঠাঙ্গন সহকারী</p>' +
    '<p class="voice-status" id="voice-status" role="status">কথা বলতে কল শুরু করুন</p>' +
    '<div class="voice-wave" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>' +
    '<div class="voice-controls">' +
    '<button type="button" class="voice-ctl" id="voice-mute" aria-pressed="false" title="মিউট করুন">' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 19v3"/></svg>' +
    "<span>মিউট করুন</span></button>" +
    '<label class="voice-vol"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>' +
    '<input type="range" id="voice-volume" min="0" max="100" value="80" aria-label="শব্দের মাত্রা"></label></div>' +
    '<button type="button" class="voice-call-btn" id="voice-start">' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.5 2.9.7a2 2 0 0 1 1.6 1.9z"/></svg>' +
    "<span>কল শুরু করুন</span></button>" +
    '<button type="button" class="voice-call-btn is-end" id="voice-stop" hidden>' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 13.3a16 16 0 0 1-3-3L9 9a2 2 0 0 0 .4-2.1C9.1 6 8.9 5 8.8 4A2 2 0 0 0 6.8 2.3h-3A2 2 0 0 0 1.8 4.5 19.8 19.8 0 0 0 5 13.1a19.5 19.5 0 0 0 6 6 19.8 19.8 0 0 0 8.6 3.1 2 2 0 0 0 2.2-2v-3a2 2 0 0 0-1.7-2c-1-.1-2-.4-2.9-.7a2 2 0 0 0-2.1.5l-1.3 1.3a16 16 0 0 1-3-3z" transform="rotate(135 12 12)"/></svg>' +
    "<span>কল শেষ করুন</span></button>";
  panel.insertBefore(view, body || form);

  var startBtn = view.querySelector("#voice-start");
  var stopBtn = view.querySelector("#voice-stop");
  var statusEl = view.querySelector("#voice-status");
  var avatarEl = view.querySelector("#voice-avatar");
  var muteBtn = view.querySelector("#voice-mute");
  var volumeEl = view.querySelector("#voice-volume");
  var tabChat = tabs.querySelector("#tab-chat");
  var tabVoice = tabs.querySelector("#tab-voice");

  function showTab(voice) {
    tabChat.classList.toggle("is-active", !voice);
    tabVoice.classList.toggle("is-active", voice);
    tabChat.setAttribute("aria-selected", voice ? "false" : "true");
    tabVoice.setAttribute("aria-selected", voice ? "true" : "false");
    view.hidden = !voice;
    if (body) body.hidden = voice;
    form.hidden = voice;
  }
  tabChat.addEventListener("click", function () { showTab(false); });
  tabVoice.addEventListener("click", function () { showTab(true); });

  function setState(name) {
    view.className = "voice-view" + (name ? " is-" + name : "");
    if (!name) { avatarEl.style.setProperty("--speak", "0"); avatarEl.style.setProperty("--level", "0"); }
  }

  var ws = null, stream = null, audioCtx = null, processor = null, sourceNode = null;
  var playCtx = null, nextPlayTime = 0, playing = [], analyser = null, gainNode = null, levelRaf = null, muted = false, volume = 0.8;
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
    if (!playCtx) {
      playCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
      analyser = playCtx.createAnalyser(); analyser.fftSize = 256;
      gainNode = playCtx.createGain(); gainNode.gain.value = volume;
      analyser.connect(gainNode); gainNode.connect(playCtx.destination);
    }
    if (playCtx.state === "suspended") playCtx.resume();
    var int16 = new Int16Array(arrayBuffer);
    var float32 = new Float32Array(int16.length);
    for (var i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;
    var buffer = playCtx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    var src = playCtx.createBufferSource();
    src.buffer = buffer; src.connect(analyser);
    var startAt = Math.max(playCtx.currentTime, nextPlayTime);
    src.start(startAt);
    nextPlayTime = startAt + buffer.duration;
    playing.push(src);
    src.onended = function () {
      playing = playing.filter(function (s) { return s !== src; });
      if (!playing.length && active) { setState("listening"); setStatus("শুনছি…"); }
    };
    setState("speaking"); setStatus("বলছি…"); watchLevel();
  }

  function watchLevel() {
    if (levelRaf || !analyser) return;
    var data = new Uint8Array(analyser.frequencyBinCount);
    (function tick() {
      if (!playing.length) { levelRaf = null; avatarEl.style.setProperty("--speak", "0"); avatarEl.style.setProperty("--level", "0"); return; }
      analyser.getByteTimeDomainData(data);
      var sum = 0;
      for (var i = 0; i < data.length; i++) { var v = (data[i] - 128) / 128; sum += v * v; }
      var rms = Math.min(1, Math.sqrt(sum / data.length) * 3.2);
      avatarEl.style.setProperty("--speak", String(Math.min(1, 0.25 + rms * 1.1)));
      avatarEl.style.setProperty("--level", String(rms));
      view.style.setProperty("--level", String(rms));
      levelRaf = requestAnimationFrame(tick);
    })();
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
    startBtn.hidden = false; stopBtn.hidden = true; setState("");
  }
  function stopVoice(message) {
    var was = active;
    cleanup();
    setStatus(message || "কথা বলতে কল শুরু করুন");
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
    var raw = event.data;
    if (raw instanceof ArrayBuffer) raw = new TextDecoder().decode(raw);
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (msg.setupComplete) {
      setState("listening"); setStatus("শুনছি…");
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
    if (sc.interrupted) { stopPlayback(); setState("listening"); setStatus("শুনছি…"); }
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
    if (sc.turnComplete && !playing.length) { setState("listening"); setStatus("শুনছি…"); }
  }

  function startCapture() {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    sourceNode = audioCtx.createMediaStreamSource(stream);
    processor = audioCtx.createScriptProcessor(4096, 1, 1);
    var ratio = audioCtx.sampleRate / 16000;
    processor.onaudioprocess = function (e) {
      if (!active || muted || !ws || ws.readyState !== WebSocket.OPEN) return;
      var input = e.inputBuffer.getChannelData(0);
      if (!playing.length) {
        var ms = 0;
        for (var j = 0; j < input.length; j += 16) ms += input[j] * input[j];
        var mic = Math.min(1, Math.sqrt(ms / (input.length / 16)) * 3);
        avatarEl.style.setProperty("--level", String(mic * 0.7));
        view.style.setProperty("--level", String(mic * 0.7));
      }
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
    setState("connecting"); setStatus("যুক্ত হচ্ছে…");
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
        ws.binaryType = "arraybuffer"; // Gemini বার্তা বাইনারি ফ্রেমে পাঠায়
        ws.onopen = function () {
          ws.send(JSON.stringify({ setup: { model: "models/" + modelName } }));
          startCapture();
        };
        ws.onmessage = onServerMessage;
        ws.onerror = function () { if (active) stopVoice("দুঃখিত, সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।"); };
        ws.onclose = function () { if (active) stopVoice("কথা শেষ হয়েছে। আবার বলতে চাইলে \"কল শুরু করুন\" চাপুন।"); };
        timer = setTimeout(function () {
          stopVoice("সময় শেষ হয়েছে। আবার কথা বলতে চাইলে \"কল শুরু করুন\" চাপুন।");
        }, (res.data.maxSeconds || 300) * 1000);
      })
      .catch(function () {
        stopVoice("মাইকের অনুমতি পাওয়া যায়নি। অনুমতি দিয়ে আবার চেষ্টা করুন, অথবা লিখে প্রশ্ন করুন।");
      });
  }

  startBtn.addEventListener("click", startVoice);
  stopBtn.addEventListener("click", function () { stopVoice("কল শেষ করা হয়েছে।"); });
  muteBtn.addEventListener("click", function () {
    muted = !muted;
    muteBtn.classList.toggle("is-muted", muted);
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    muteBtn.querySelector("span").textContent = muted ? "মিউট খুলুন" : "মিউট করুন";
    if (active && !playing.length) setStatus(muted ? "মিউট করা আছে" : "শুনছি…");
  });
  volumeEl.addEventListener("input", function () {
    volume = Number(volumeEl.value) / 100;
    if (gainNode && playCtx) gainNode.gain.setTargetAtTime(volume, playCtx.currentTime, 0.02);
  });
  // প্যানেল বন্ধ করলে ভয়েসও বন্ধ
  new MutationObserver(function () { if (panel.hidden && active) stopVoice(""); })
    .observe(panel, { attributes: true, attributeFilter: ["hidden"] });
})();
