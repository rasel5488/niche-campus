// ওয়েবসাইট ভয়েস AI — আলাদা অংশ (চ্যাট app.js থেকে স্বতন্ত্র, পরে বদলানো/সরানো সহজ)
// প্যানেলের উপরে দুটো ট্যাব: "চ্যাট" আর "ভয়েস কল"। ভয়েস ট্যাবে কারো ছবি নয়,
// শুধু শব্দের ঢেউ (বার) আসল শব্দের মাত্রা অনুযায়ী আপ-ডাউন করে।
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
    '<div class="voice-stage" id="voice-stage" aria-hidden="true">' +
    '<span class="voice-glow"></span><div class="voice-bars" id="voice-bars"></div></div>' +
    '<p class="voice-name">পাঠাঙ্গন সহকারী</p>' +
    '<p class="voice-status" id="voice-status" role="status">কথা বলতে কল শুরু করুন</p>' +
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
  var stageEl = view.querySelector("#voice-stage");
  var barsEl = view.querySelector("#voice-bars");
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

  /* শব্দের ঢেউ: সবুজ থেকে কমলা গ্রেডিয়েন্টের খাড়া বার।
     সহকারী বললে তার শব্দের মাত্রায়, শুনলে মাইকের শব্দে আপ-ডাউন করে;
     চুপ থাকলে ধীরে ধীরে নড়ে। */
  var BAR_COUNT = 31, bars = [], barHeights = [], waveLevel = 0, waveTarget = 0;
  for (var bi = 0; bi < BAR_COUNT; bi++) {
    var bar = document.createElement("span");
    // বামে সবুজ (150°) থেকে ডানে কমলা (28°)
    bar.style.setProperty("--hue", String(Math.round(150 - (122 * bi) / (BAR_COUNT - 1))));
    barsEl.appendChild(bar);
    bars.push(bar); barHeights.push(10);
  }
  function setWaveLevel(v) {
    waveTarget = Math.max(0, Math.min(1, v || 0));
    view.style.setProperty("--level", String(waveTarget));
  }
  (function waveTick(now) {
    requestAnimationFrame(waveTick);
    if (view.hidden) return;
    var t = (now || 0) / 1000;
    waveLevel += (waveTarget - waveLevel) * 0.35;
    if (waveTarget > 0) waveTarget *= 0.92; // নতুন শব্দ না এলে মাত্রা কমে আসে
    for (var i = 0; i < BAR_COUNT; i++) {
      var pos = i / (BAR_COUNT - 1);
      // মাঝখানে উঁচু, দুই ধারে ছোট — নমুনা ছবির মতো আকার
      var envelope = 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * pos), 0.8);
      var wobble = 0.55 + 0.45 * Math.sin(t * 9 + i * 1.7) * Math.sin(t * 5.3 + i * 0.6);
      var idle = 7 + 4 * (0.5 + 0.5 * Math.sin(t * 1.6 + i * 0.45)) * envelope;
      var target = idle + waveLevel * envelope * wobble * 82;
      barHeights[i] += (target - barHeights[i]) * 0.4;
      bars[i].style.height = Math.max(4, Math.min(96, barHeights[i])) + "%";
    }
  })(0);

  function setState(name) {
    view.className = "voice-view" + (name ? " is-" + name : "");
    if (!name) setWaveLevel(0);
  }

  var ws = null, stream = null, audioCtx = null, processor = null, sourceNode = null;
  var playCtx = null, nextPlayTime = 0, playing = [], analyser = null, gainNode = null, levelRaf = null, muted = false, volume = 0.8;
  var active = false, timer = null, modelName = "";
  var ringCtx = null, ringNodes = null, ringTimer = null, ringsPlayed = 0, setupReady = false, greetingSent = false;
  // সহকারী নিজে কল কাটা (end_call tool): বিদায়ের শব্দ বাজানো শেষ না হলে কাটা হয় না
  var endPending = false, endTimer = null, endDeadline = null, lastAudioAt = 0, endAwaitGoodbye = false;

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
    lastAudioAt = Date.now();
    if (endPending) endAwaitGoodbye = false; // বিদায়ের শব্দ আসা শুরু হয়েছে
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
      if (!playing.length && active) {
        if (endPending) maybeFinishEnd();
        else { setState("listening"); setStatus("শুনছি…"); }
      }
    };
    setState("speaking"); setStatus("বলছি…"); watchLevel();
  }

  function watchLevel() {
    if (levelRaf || !analyser) return;
    var data = new Uint8Array(analyser.frequencyBinCount);
    (function tick() {
      if (!playing.length) { levelRaf = null; setWaveLevel(0); return; }
      analyser.getByteTimeDomainData(data);
      var sum = 0;
      for (var i = 0; i < data.length; i++) { var v = (data[i] - 128) / 128; sum += v * v; }
      var rms = Math.min(1, Math.sqrt(sum / data.length) * 3.2);
      setWaveLevel(Math.min(1, 0.18 + rms));
      levelRaf = requestAnimationFrame(tick);
    })();
  }

  /* রিংটোন: কোড দিয়েই বানানো (আলাদা ফাইল নয়)। কল শুরুতে দুই-তিনবার
     রিং বাজবে, তারপর AI ধরবে — আসল ফোন কলের মতো লাগবে। */
  function ringOnce() {
    if (!active || !ringCtx) return;
    ringsPlayed++;
    var t = ringCtx.currentTime;
    var gain = ringCtx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.12 * volume + 0.02, t + 0.05);
    gain.gain.setValueAtTime(0.12 * volume + 0.02, t + 1.15);
    gain.gain.linearRampToValueAtTime(0, t + 1.3);
    gain.connect(ringCtx.destination);
    var oscs = [440, 480].map(function (f) {
      var o = ringCtx.createOscillator();
      o.type = "sine"; o.frequency.value = f;
      o.connect(gain); o.start(t); o.stop(t + 1.35);
      return o;
    });
    ringNodes = { gain: gain, oscs: oscs };
    // রিং শেষ হলে: সেটআপ তৈরি থাকলে AI ধরবে, নাহলে আবার রিং (সর্বোচ্চ ৩ বার)
    ringTimer = setTimeout(function () {
      if (!active) return;
      if (setupReady && ringsPlayed >= 2) { answerCall(); return; }
      if (ringsPlayed >= 3 && setupReady) { answerCall(); return; }
      ringTimer = setTimeout(ringOnce, 1400);
    }, 1350);
  }
  function startRing() {
    stopRing();
    ringsPlayed = 0; setupReady = false; greetingSent = false;
    try {
      ringCtx = ringCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (ringCtx.state === "suspended") ringCtx.resume();
    } catch (e) { ringCtx = null; return; }
    setStatus("রিং হচ্ছে…");
    ringOnce();
  }
  function stopRing() {
    if (ringTimer) { clearTimeout(ringTimer); ringTimer = null; }
    if (ringNodes) {
      ringNodes.oscs.forEach(function (o) { try { o.stop(); } catch (e) {} });
      try { ringNodes.gain.disconnect(); } catch (e) {}
      ringNodes = null;
    }
  }
  function answerCall() {
    stopRing();
    if (!active || greetingSent || !ws || ws.readyState !== WebSocket.OPEN) return;
    greetingSent = true;
    setState("listening"); setStatus("শুনছি…");
    ws.send(JSON.stringify({
      clientContent: {
        turns: [{ role: "user", parts: [{ text: "(কল যুক্ত হয়েছে। তুমিই প্রথমে সালাম দিয়ে কথা শুরু করো।)" }] }],
        turnComplete: true
      }
    }));
  }

  function cleanup() {
    active = false;
    stopRing(); setupReady = false; greetingSent = false;
    endPending = false; endAwaitGoodbye = false;
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    if (endDeadline) { clearTimeout(endDeadline); endDeadline = null; }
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

  /* সহকারী নিজে কল কাটবে (end_call tool)।
     বিদায়ের শব্দ বাজানো পুরোপুরি শেষ না হলে কাটা হয় না; শেষ শব্দের পর
     অল্প অপেক্ষা করা হয় যাতে পরের টুকরো এলে মাঝপথে না কাটে।
     বিদায় না বলেই tool এলে আগে বিদায় বলতে বলা হয়, তারপর কাটে। */
  function maybeFinishEnd() {
    if (!endPending || !active || endAwaitGoodbye) return;
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    if (playing.length) { endTimer = setTimeout(maybeFinishEnd, 400); return; }
    var sinceAudio = Date.now() - lastAudioAt;
    if (sinceAudio < 900) { endTimer = setTimeout(maybeFinishEnd, 900 - sinceAudio); return; }
    stopVoice("কল শেষ হয়েছে। ধন্যবাদ।");
  }
  function requestEndCall(needsGoodbye) {
    if (!active || endPending) return false;
    endPending = true;
    endAwaitGoodbye = !!needsGoodbye;
    setStatus("কল শেষ হচ্ছে…");
    // কোনো কারণে শব্দ আটকে গেলে ১২ সেকেন্ডে এমনিতেই কেটে যাবে
    endDeadline = setTimeout(function () {
      if (endPending && active) stopVoice("কল শেষ হয়েছে। ধন্যবাদ।");
    }, 12000);
    maybeFinishEnd();
    return true;
  }
  function cancelEndCall() {
    // ব্যবহারকারী মাঝখানে কথা বললে (barge-in) কল কাটা বাতিল
    if (!endPending) return;
    endPending = false; endAwaitGoodbye = false;
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    if (endDeadline) { clearTimeout(endDeadline); endDeadline = null; }
  }

  function handleToolCall(calls) {
    var dest = null;
    var jobs = (calls || []).map(function (call) {
      if (call.name === "end_call") {
        var spokeRecently = playing.length > 0 || (Date.now() - lastAudioAt) < 4000;
        requestEndCall(!spokeRecently);
        // বিদায়ের কথা বলা হয়ে থাকলে শব্দ শেষ হলেই কাটবে, জবাবের দরকার নেই।
        // বিদায় না বলা থাকলে আগে বিদায় বলতে বলা হয়; সেই শব্দ শেষ হলে কাটবে।
        if (spokeRecently) return Promise.resolve(null);
        return Promise.resolve({
          id: call.id, name: call.name,
          response: { result: "আগে মুখে সুন্দরভাবে বিদায় জানাও, তারপর কল শেষ হবে।" }
        });
      }
      if (call.name === "open_payment_page") {
        dest = "/payment" + (call.args && call.args.package ? "?package=" + encodeURIComponent(call.args.package) : "");
      }
      if (call.name === "open_page" && call.args && call.args.page) dest = "/" + call.args.page;
      if (call.name === "save_lead" && call.args) {
        // নাম-প্রতিষ্ঠান-নম্বর সার্ভারে সংরক্ষণ; ফলাফল AI-কে জানানো হয়
        return fetch("/api/lead", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: call.args.name, institution: call.args.institution,
            phone: call.args.phone, type: call.args.type || "",
            source: "assistant-voice"
          })
        }).then(function (r) {
          return { id: call.id, name: call.name, response: { result: r.ok ? "saved" : "failed" } };
        }).catch(function () {
          return { id: call.id, name: call.name, response: { result: "failed" } };
        });
      }
      return Promise.resolve({ id: call.id, name: call.name, response: { result: "ok" } });
    });
    Promise.all(jobs).then(function (responses) {
      responses = responses.filter(Boolean);
      if (responses.length && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
      }
    });
    if (dest) {
      // পেজ বদলালেও কল চলমান থাকবে (SPA পথে শুধু মূল অংশ বদলায়)
      setStatus("পেজ খুলে দিচ্ছি…");
      setTimeout(function () { navigateSpa(dest); }, 1200);
    }
  }

  function onServerMessage(event) {
    var msg;
    var raw = event.data;
    if (raw instanceof ArrayBuffer) raw = new TextDecoder().decode(raw);
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (msg.setupComplete) {
      setupReady = true;
      // অন্তত দুইবার রিং বাজার পর AI ধরবে
      if (ringsPlayed >= 2 && !ringTimer) answerCall();
      else if (ringsPlayed >= 3) answerCall();
      return;
    }
    if (msg.toolCall) { handleToolCall(msg.toolCall.functionCalls); return; }
    var sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) { cancelEndCall(); stopPlayback(); setState("listening"); setStatus("শুনছি…"); }
    var parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    parts.forEach(function (p) {
      if (p.inlineData && p.inlineData.data) { stopRing(); playPcm24k(bufferFromB64(p.inlineData.data)); }
    });
    if (sc.outputTranscription && sc.outputTranscription.text && sc.turnComplete) {
      addBubble(sc.outputTranscription.text, "bot");
    }
    if (sc.inputTranscription && sc.inputTranscription.text && sc.turnComplete) {
      addBubble(sc.inputTranscription.text, "user");
    }
    if (sc.turnComplete && endPending) maybeFinishEnd();
    else if (sc.turnComplete && !playing.length) { setState("listening"); setStatus("শুনছি…"); }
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
        setWaveLevel(mic * 0.85);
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
    setState("connecting");
    startRing();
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

  /* ---------- কল চলাকালীন পেজ বদল (SPA) ----------
     এক পেজ থেকে আরেক পেজে গেলে পুরো পেজ রিলোড হলে কল কেটে যায়।
     তাই কল চলাকালীন একই সাইটের মূল পেজগুলোর লিংক আটকে নতুন পেজের
     শুধু মূল অংশ fetch করে বদলে দেওয়া হয়; সাপোর্ট প্যানেল, চ্যাটের
     ইতিহাস আর ভয়েস কল অক্ষত থাকে। URL/history ঠিক থাকে, পেছনে
     যাওয়াও কাজ করে। প্রিভিউ পেজ নতুন ট্যাবে খোলে, তাই কল থাকে। */
  var SPA_PATHS = { "/": 1, "/index.html": 1, "/school": 1, "/school.html": 1,
    "/madrasa": 1, "/madrasa.html": 1, "/id-card": 1, "/id-card.html": 1,
    "/payment": 1, "/payment.html": 1 };
  var SKIP_SCRIPTS = /\/(config|app|voice|lang-dict|lang)\.js(\?|$)/;
  var spaUsed = false, navSeq = 0;
  try { history.replaceState({ paSpa: true, scroll: window.scrollY || 0 }, "", location.href); } catch (e) {}

  function runScripts(scripts) {
    return scripts.reduce(function (chain, sc) {
      return chain.then(function () {
        return new Promise(function (resolve) {
          var el = document.createElement("script");
          if (sc.src) {
            el.src = sc.src;
            el.onload = resolve; el.onerror = resolve;
            document.body.appendChild(el);
          } else {
            el.textContent = sc.text;
            document.body.appendChild(el);
            resolve();
          }
        });
      });
    }, Promise.resolve());
  }

  function navigateSpa(url, opts) {
    opts = opts || {};
    var seq = ++navSeq;
    var target;
    try { target = new URL(url, location.href); } catch (e) { location.href = url; return Promise.resolve(false); }
    if (!opts.pop) {
      try { history.replaceState({ paSpa: true, scroll: window.scrollY || 0 }, "", location.href); } catch (e) {}
    }
    return fetch(target.pathname + target.search, { headers: { "Accept": "text/html" } })
      .then(function (r) { if (!r.ok) throw new Error("bad"); return r.text(); })
      .then(function (html) {
        if (seq !== navSeq) return false;
        var doc = new DOMParser().parseFromString(html, "text/html");
        // নতুন পেজের স্ক্রিপ্ট তালিকা (আগে থেকে চলা মূল স্ক্রিপ্ট বাদে)
        var scripts = [];
        doc.querySelectorAll("script").forEach(function (sc) {
          var src = sc.getAttribute("src");
          if (src) { if (!SKIP_SCRIPTS.test(src)) scripts.push({ src: src }); }
          else if (sc.textContent.trim()) scripts.push({ text: sc.textContent });
        });
        // head: শিরোনাম + দরকারি স্টাইলশিট
        if (doc.title) document.title = doc.title;
        doc.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) {
          var href = l.getAttribute("href");
          if (!href) return;
          var path = href.split("?")[0];
          var exists = Array.prototype.some.call(
            document.querySelectorAll('link[rel="stylesheet"]'),
            function (x) { return (x.getAttribute("href") || "").split("?")[0] === path; });
          if (!exists) {
            var nl = document.createElement("link");
            nl.rel = "stylesheet"; nl.href = href;
            document.head.appendChild(nl);
          }
        });
        // সংরক্ষিত অংশ: সাপোর্ট বোতাম, প্যানেল (কলসহ), WhatsApp বোতাম
        var keep = ["whatsapp-btn", "support-btn", "chat-panel"]
          .map(function (id) { return document.getElementById(id); })
          .filter(Boolean);
        var anchor = keep[0] || null;
        Array.prototype.slice.call(document.body.childNodes).forEach(function (n) {
          if (keep.indexOf(n) === -1) n.remove();
        });
        var frag = document.createDocumentFragment();
        Array.prototype.slice.call(doc.body.childNodes).forEach(function (n) {
          if (n.nodeType === 1) {
            if (n.tagName === "SCRIPT") return;
            if (["whatsapp-btn", "support-btn", "chat-panel"].indexOf(n.id) >= 0) return;
          }
          frag.appendChild(document.importNode(n, true));
        });
        document.body.insertBefore(frag, anchor);
        document.body.className = doc.body.className;
        spaUsed = true;
        if (!opts.pop) {
          try { history.pushState({ paSpa: true, scroll: 0 }, "", target.pathname + target.search + target.hash); } catch (e) {}
        }
        // নতুন অংশ সাজানো: পেজের ফাংশন + ভাষা সুইচ + অনুবাদ
        if (window.PathAngonApp && window.PathAngonApp.initPage) window.PathAngonApp.initPage();
        if (window.PathAngonLang) {
          if (window.PathAngonLang.buildSwitch) window.PathAngonLang.buildSwitch();
          if (window.PathAngonLang.current === "en") window.PathAngonLang.apply(document.body);
        }
        return runScripts(scripts).then(function () {
          if (target.hash && target.hash.length > 1) {
            var el = document.getElementById(target.hash.slice(1));
            if (el) { el.scrollIntoView(); }
            else window.scrollTo(0, 0);
          } else if (opts.pop && typeof opts.scroll === "number") {
            window.scrollTo(0, opts.scroll);
          } else {
            window.scrollTo(0, 0);
          }
          if (active && !playing.length) setStatus(muted ? "মিউট করা আছে" : "শুনছি…");
          return true;
        });
      })
      .catch(function () {
        // fetch ব্যর্থ হলে সাধারণ পথ (কল কাটবে, কিন্তু পেজ অন্তত খুলবে)
        if (!opts.pop) location.href = target.href;
        return false;
      });
  }

  // কল চলাকালীন মূল পেজের লিংক আটকানো
  document.addEventListener("click", function (e) {
    if (!active || e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var url;
    try { url = new URL(a.getAttribute("href"), location.href); } catch (err) { return; }
    if (url.origin !== location.origin || !SPA_PATHS[url.pathname]) return;
    if (url.pathname === location.pathname && url.search === location.search) return; // একই পেজের অ্যাংকর
    e.preventDefault();
    navigateSpa(url.pathname + url.search + url.hash);
  }, true);

  // পেছনে/সামনে যাওয়া: SPA এন্ট্রি হলে অংশ বদলে দাও (কল থাকুক বা না থাকুক)
  window.addEventListener("popstate", function (e) {
    var st = e.state;
    if ((st && st.paSpa) || (spaUsed && SPA_PATHS[location.pathname])) {
      navigateSpa(location.pathname + location.search + location.hash,
        { pop: true, scroll: st && typeof st.scroll === "number" ? st.scroll : 0 });
    }
  });

  window.PathAngonVoice = {
    isActive: function () { return active; },
    navigate: function (url) { return navigateSpa(url); }
  };

  // প্যানেল বন্ধ করলে ভয়েসও বন্ধ
  new MutationObserver(function () { if (panel.hidden && active) stopVoice(""); })
    .observe(panel, { attributes: true, attributeFilter: ["hidden"] });
})();
