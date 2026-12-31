(function () {
  var cfg = window.SITE_CONFIG || {};
  // ভয়েস কল চলাকালীন পেজ বদল voice.js-এর SPA পথে যাবে, যাতে কল না কাটে
  function spaNav(dest) {
    if (window.PathAngonVoice && window.PathAngonVoice.isActive()) {
      window.PathAngonVoice.navigate(dest);
      return true;
    }
    return false;
  }
  // পেজের মূল অংশের সাজানো — কল চলাকালীন পেজ বদলালে নতুন অংশে আবার চালানো হয়
  function initPageContent() {
  document.querySelectorAll("[data-company]").forEach(function (el) { el.textContent = cfg.companyName || el.textContent; });
  document.querySelectorAll("[data-company-bn]").forEach(function (el) { el.textContent = cfg.companyNameBn || el.textContent; });
  document.querySelectorAll("[data-tagline]").forEach(function (el) { el.textContent = cfg.tagline || el.textContent; });
  document.querySelectorAll("[data-school-link]").forEach(function (el) { if (cfg.schoolSystemUrl) el.href = cfg.schoolSystemUrl; });
  document.querySelectorAll("[data-madrasa-link]").forEach(function (el) { if (cfg.madrasaSystemUrl) el.href = cfg.madrasaSystemUrl; });
  if (cfg.phone) document.querySelectorAll("[data-phone-line]").forEach(function (line) {
    var s = line.querySelector("[data-phone]"); if (s) s.textContent = cfg.phone; line.hidden = false;
  });
  if (cfg.email) document.querySelectorAll("[data-email-line]").forEach(function (line) {
    var s = line.querySelector("[data-email]"); if (s) s.textContent = cfg.email; line.hidden = false;
  });

  // যোগাযোগ: ফোন / WhatsApp / ইমেইল / ঠিকানা (config থেকে, খালি হলে লুকানো)
  if (cfg.address) document.querySelectorAll("[data-address]").forEach(function(el){ el.textContent = cfg.address; });
  if (cfg.phone) document.querySelectorAll("[data-phone-link]").forEach(function(a){ a.href = "tel:+88" + cfg.phone.replace(/[^0-9]/g,""); });
  if (cfg.email) document.querySelectorAll("[data-email-link]").forEach(function(a){ a.href = "mailto:" + cfg.email; });
  if (cfg.whatsapp) {
    var wa = "https://wa.me/88" + cfg.whatsapp.replace(/[^0-9]/g,"");
    document.querySelectorAll("[data-whatsapp-line]").forEach(function(el){ el.hidden = false; });
    document.querySelectorAll("[data-whatsapp-link]").forEach(function(a){ a.href = wa; });
    document.querySelectorAll("[data-whatsapp]").forEach(function(el){ el.textContent = cfg.whatsapp; });
  }
  // প্যাকেজের মাসিক/বার্ষিক সুইচ (শুধু হোমপেজে আছে; দাম কার্ডের data-তে, ডিফল্ট বার্ষিক)
  var billingMode = "yearly";
  try { if (sessionStorage.getItem("pa_billing") === "monthly") billingMode = "monthly"; } catch (err) {}
  var billingOpts = document.querySelectorAll("[data-billing]");
  var tierCards = document.querySelectorAll("[data-package]");
  function applyBilling(mode) {
    billingMode = mode;
    try { sessionStorage.setItem("pa_billing", mode); } catch (err) {}
    billingOpts.forEach(function (b) {
      var on = b.getAttribute("data-billing") === mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    tierCards.forEach(function (card) {
      var main = card.querySelector("[data-price-main]");
      var sub = card.querySelector("[data-price-sub]");
      if (main) main.textContent = card.getAttribute(mode === "yearly" ? "data-yearly" : "data-monthly");
      if (sub) sub.textContent = card.getAttribute(mode === "yearly" ? "data-yearly-sub" : "data-monthly-sub");
      // "অনলাইনে কিনুন" লিংকে প্যাকেজ + মাসিক/বার্ষিক পছন্দ যাবে; সুইচ বদলালে লিংকও বদলাবে
      var buy = card.querySelector("[data-package-buy]");
      if (buy && card.getAttribute("data-package-key")) {
        buy.href = "/payment.html?package=" + card.getAttribute("data-package-key") + "&billing=" + mode;
      }
    });
  }
  billingOpts.forEach(function (b) {
    b.addEventListener("click", function () { applyBilling(b.getAttribute("data-billing")); });
  });
  if (billingOpts.length) applyBilling(billingMode);
  // "এই প্যাকেজটি চাই" — প্যাকেজ + মাসিক/বার্ষিক পছন্দ ফর্মে যাবে (template ঘরে)
  document.querySelectorAll("[data-package-choose]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var card = btn.closest("[data-package]");
      if (!card) return;
      var limitEl = card.querySelector(".tier-limit");
      var price = card.getAttribute(billingMode === "yearly" ? "data-yearly" : "data-monthly");
      var text = card.getAttribute("data-package") +
        (limitEl ? " (" + limitEl.textContent.trim() + ")" : "") +
        " — " + (billingMode === "yearly" ? "বার্ষিক" : "মাসিক") + ", " + price;
      try { sessionStorage.setItem("pa_template", JSON.stringify({ text: text })); } catch (err) {}
      var leadForm = document.getElementById("lead-form");
      if (leadForm) {
        var hidden = leadForm.querySelector('input[name="template"]');
        if (!hidden) {
          hidden = document.createElement("input");
          hidden.type = "hidden"; hidden.name = "template";
          leadForm.appendChild(hidden);
        }
        hidden.value = text;
        var note = leadForm.querySelector(".tpl-chosen");
        if (!note) {
          note = document.createElement("p");
          note.className = "tpl-chosen";
          leadForm.insertBefore(note, leadForm.firstChild);
        }
        note.textContent = "আপনার পছন্দ: " + text;
      }
    });
  });
  // বাস্তব রিভিউ (config-এ থাকলেই সেকশন দেখাবে)
  if (cfg.reviews && cfg.reviews.length) {
    var sec = document.getElementById("reviews"), grid = document.getElementById("reviews-grid");
    if (sec && grid) {
      cfg.reviews.forEach(function(r){
        var d = document.createElement("article"); d.className = "review";
        var q = document.createElement("p"); q.textContent = "\u201C" + r.text + "\u201D";
        var f = document.createElement("footer"); f.textContent = r.name + (r.role ? " — " + r.role : "");
        d.appendChild(q); d.appendChild(f); grid.appendChild(d);
      });
      sec.hidden = false;
    }
  }
  // ট্যাবযুক্ত UI নমুনা (হিরো / স্কুল / মাদ্রাসা)
  document.querySelectorAll("[data-ui-tabs]").forEach(function(box){
    var tabs = box.querySelectorAll("[data-tab]");
    tabs.forEach(function(tab){ tab.addEventListener("click", function(){
      tabs.forEach(function(t){
        var on = t === tab;
        t.setAttribute("aria-selected", String(on));
        var panel = document.getElementById(t.getAttribute("data-tab"));
        if (panel) panel.hidden = !on;
      });
    });});
  });
  // ফুটারের কাছে এলে সাপোর্ট বাটন উপরে উঠবে (লেখা ঢাকবে না)
  var footerEl = document.querySelector(".footer");
  if (footerEl && "IntersectionObserver" in window) {
    new IntersectionObserver(function(entries){
      var near = entries[0].isIntersecting;
      ["support-btn"].forEach(function(id){
        var b = document.getElementById(id); if (b) b.classList.toggle("lifted", near);
      });
    }, { rootMargin: "0px 0px -60% 0px" }).observe(footerEl);
  }
  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear().toLocaleString("bn-BD", { useGrouping: false });

  // মোবাইল মেনু
  var menuBtn = document.getElementById("menu-btn");
  var nav = document.getElementById("main-nav");
  if (menuBtn && nav) menuBtn.addEventListener("click", function () {
    var open = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
  });

  // স্ক্রলে হালকা অ্যানিমেশন — পেজ খোলার সময় পর্দায় থাকা অংশ অ্যানিমেশন ছাড়াই সঙ্গে সঙ্গে দেখা যাবে (ঝাঁকি নয়)
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0, rootMargin: "0px 0px 80px 0px" });
    revealEls.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) el.classList.add("in", "reveal-now");
      else io.observe(el);
    });
  } else {
    revealEls.forEach(function (el) { el.classList.add("in", "reveal-now"); });
  }

  // স্কুল/মাদ্রাসা পেজের "এই সিস্টেমটি চাই" — পছন্দসহ যোগাযোগ ফর্মে
  var SYSTEM_CHOICE = {
    school: { text: "স্কুল ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ১ (শহীদ স্মৃতি ধাঁচ), নমুনা প্রতিষ্ঠান শহীদ স্মৃতি উচ্চ বিদ্যালয়", type: "স্কুল" },
    school2: { text: "স্কুল ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ২ (নবজীবন ধাঁচ), নমুনা প্রতিষ্ঠান নবজীবন উচ্চ বিদ্যালয়", type: "স্কুল" },
    school3: { text: "স্কুল ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ৩ (সবুজ ছায়া ধাঁচ), নমুনা প্রতিষ্ঠান সবুজ ছায়া মাধ্যমিক বিদ্যালয়", type: "স্কুল" },
    school4: { text: "স্কুল ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ৪ (বিদ্যানিকেতন ধাঁচ), নমুনা প্রতিষ্ঠান বিদ্যানিকেতন উচ্চ বিদ্যালয়", type: "স্কুল" },
    school5: { text: "স্কুল ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ৫ (আলোকবর্তিকা ধাঁচ), নমুনা প্রতিষ্ঠান আলোকবর্তিকা মাধ্যমিক বিদ্যালয়", type: "স্কুল" },
    madrasa: { text: "মাদ্রাসা ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ১ (জামিয়া ধাঁচ), নমুনা প্রতিষ্ঠান জামিয়া নূরুল হুদা মাদ্রাসা", type: "মাদ্রাসা" },
    madrasa2: { text: "মাদ্রাসা ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ২ (আল-নূর ধাঁচ), নমুনা প্রতিষ্ঠান আল-নূর মডেল মাদ্রাসা", type: "মাদ্রাসা" },
    madrasa3: { text: "মাদ্রাসা ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ৩ (দারুল হিকমা ধাঁচ), নমুনা প্রতিষ্ঠান দারুল হিকমা মাদ্রাসা", type: "মাদ্রাসা" },
    madrasa4: { text: "মাদ্রাসা ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ৪ (ফালাহ ধাঁচ), নমুনা প্রতিষ্ঠান মাদ্রাসাতুল ফালাহ", type: "মাদ্রাসা" },
    madrasa5: { text: "মাদ্রাসা ম্যানেজমেন্ট সিস্টেম — টেমপ্লেট ৫ (রহমানিয়া ধাঁচ), নমুনা প্রতিষ্ঠান জামিয়া রহমানিয়া মাদ্রাসা", type: "মাদ্রাসা" }
  };
  document.querySelectorAll("[data-system-choose]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var choice = SYSTEM_CHOICE[btn.getAttribute("data-system-choose")];
      if (choice) {
        try { sessionStorage.setItem("pa_template", JSON.stringify(choice)); } catch (err) {}
      }
      if (!spaNav("/#contact")) location.href = "/#contact";
    });
  });
  // পুরনো /preview লিংক — ডিজাইন গ্যালারি আর নেই, আসল সিস্টেমের পেজে পাঠানো হয়
  var previewRoot = document.querySelector("[data-preview-root]");
  if (previewRoot) {
    document.title = "নমুনা প্রতিষ্ঠান — পাঠাঙ্গন";
    previewRoot.innerHTML = '<div class="tpl-preview-error"><h1>এই নমুনার লিংকটি আর চালু নেই</h1>' +
      '<p>এখন আমাদের আসল স্কুল ও মাদ্রাসা সিস্টেমের লাইভ নমুনা সরাসরি দেখতে পারবেন।</p>' +
      '<p><a class="btn btn-primary" href="/school">স্কুল সিস্টেম দেখুন</a> ' +
      '<a class="btn btn-ghost" href="/madrasa">মাদ্রাসা সিস্টেম দেখুন</a></p></div>';
  }

  // লিড ফর্ম (শুধু হোমপেজে আছে)
  var form = document.getElementById("lead-form");
  if (form) {
    var leadMsg = document.getElementById("lead-msg");
    // টেমপ্লেট গ্যালারি থেকে পছন্দ করা ডিজাইন ফর্মে বসবে
    try {
      var chosen = JSON.parse(sessionStorage.getItem("pa_template") || "null");
      if (chosen && chosen.text) {
        var hidden = document.createElement("input");
        hidden.type = "hidden"; hidden.name = "template"; hidden.value = chosen.text;
        form.appendChild(hidden);
        var note = document.createElement("p");
        note.className = "tpl-chosen";
        note.textContent = "আপনার পছন্দ: " + chosen.text;
        form.insertBefore(note, form.firstChild);
        var typeSel = form.querySelector('[name="type"]');
        if (typeSel && chosen.type) typeSel.value = chosen.type;
      }
    } catch (err) {}
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = Object.fromEntries(new FormData(form).entries());
      data.phone = String(data.phone || "").replace(/[০-৯]/g, function (d) {
        return "০১২৩৪৫৬৭৮৯".indexOf(d);
      }).replace(/[\s-]/g, "");
      if (data.phone.indexOf("+880") === 0) data.phone = "0" + data.phone.slice(4);
      else if (data.phone.indexOf("880") === 0 && data.phone.length === 13) data.phone = "0" + data.phone.slice(3);
      if (!data.name.trim() || !data.institution.trim() || !/^01[3-9][0-9]{8}$/.test(data.phone)) {
        leadMsg.textContent = "অনুগ্রহ করে নাম, প্রতিষ্ঠান ও সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।";
        leadMsg.className = "lead-msg err"; return;
      }
      try {
        var saved = JSON.parse(localStorage.getItem("nc_leads") || "[]");
        saved.push(Object.assign({}, data, { at: new Date().toISOString() }));
        localStorage.setItem("nc_leads", JSON.stringify(saved));
      } catch (err) {}
      try { sessionStorage.removeItem("pa_template"); } catch (err) {}
      leadMsg.textContent = "পাঠানো হচ্ছে…"; leadMsg.className = "lead-msg";
      fetch("/api/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
        .then(function (r) { if (!r.ok) throw new Error("bad");
          leadMsg.textContent = "ধন্যবাদ! আপনার তথ্য পৌঁছেছে, আমরা শীঘ্রই ফোন করব।";
          leadMsg.className = "lead-msg ok"; form.reset(); })
        .catch(function () {
          leadMsg.textContent = "দুঃখিত, তথ্য পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।";
          leadMsg.className = "lead-msg err"; });
    });
  }

  }
  window.PathAngonApp = { initPage: initPageContent };
  initPageContent();

  // পাঠাঙ্গন সহকারী চ্যাট
  var btn = document.getElementById("support-btn");
  var panel = document.getElementById("chat-panel");
  if (!btn || !panel) return;
  var body = document.getElementById("chat-body");
  var chatForm = document.getElementById("chat-form");
  var input = document.getElementById("chat-input");
  var history = [], busy = false;
  // চ্যাট সব পেজে একই থাকবে: কথোপকথন sessionStorage-এ রেখে প্রতিটি পেজে ফিরিয়ে আনা
  var STORE_KEY = "nc_chat_v1";
  var saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null"); } catch (err) {}
  var messages = (saved && Array.isArray(saved.messages)) ? saved.messages : [];
  function saveChat() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({
        messages: messages.slice(-40), history: history.slice(-8), open: !panel.hidden
      }));
    } catch (err) {}
  }
  function toggle(open) {
    panel.hidden = !open; btn.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
    saveChat();
  }
  btn.addEventListener("click", function () { toggle(panel.hidden); });
  document.getElementById("chat-close").addEventListener("click", function () { toggle(false); });
  function addMsg(text, cls, skipSave) {
    var div = document.createElement("div");
    div.className = "msg " + cls; div.textContent = text;
    body.appendChild(div); body.scrollTop = body.scrollHeight;
    if (!skipSave && cls !== "bot typing") {
      messages.push({ text: text, cls: cls });
      messages = messages.slice(-40);
      saveChat();
    }
    return div;
  }
  // আগের পেজের কথোপকথন ফিরিয়ে আনা (শুভেচ্ছা বার্তা দ্বিগুণ হবে না)
  if (messages.length) {
    body.innerHTML = "";
    messages.forEach(function (m) { addMsg(m.text, m.cls, true); });
    history = (saved && Array.isArray(saved.history)) ? saved.history : [];
  } else {
    var greet = body.querySelector(".msg.bot");
    if (greet) { messages.push({ text: greet.textContent.trim(), cls: "bot" }); saveChat(); }
  }
  if (saved && saved.open) { panel.hidden = false; btn.setAttribute("aria-expanded", "true"); }

  // AI অ্যাকশন: পেজ খোলা / সেকশনে স্ক্রল + হাইলাইট
  var SECTION_ACTIONS = {
    goto_form: "contact", goto_cost: "cost", goto_contact: "contact",
    goto_products: "products", goto_features: "features", goto_process: "how"
  };
  var PAGE_ACTIONS = {
    goto_school: "/school", goto_madrasa: "/madrasa", goto_id_card: "/id-card",
    open_school_preview: "/school", open_madrasa_preview: "/madrasa",
    open_new_school_design: "/preview-school-new"
  };
  function highlight(el) {
    if (!el) return;
    el.classList.remove("ai-highlight");
    void el.offsetWidth;
    el.classList.add("ai-highlight");
    setTimeout(function () { el.classList.remove("ai-highlight"); }, 2400);
  }
  function scrollToSection(id, focusForm) {
    var el = document.getElementById(id);
    if (!el) return false;
    el.classList.add("in"); // reveal অ্যানিমেশনে আটকে থাকলে দেখা যাবে
    var formEl = document.getElementById("lead-form");
    var target = focusForm && formEl ? formEl : el;
    target.classList.add("in");
    // scrollIntoView-এর বদলে সরাসরি হিসাব করে স্ক্রল (sticky হেডারের নিচে থামবে);
    // smooth স্ক্রল কোনো কারণে বাতিল হলে শেষে instant স্ক্রলে ঠিক জায়গায় পৌঁছাবে
    function go(behavior) {
      var y = target.getBoundingClientRect().top + window.pageYOffset - 84;
      window.scrollTo({ top: Math.max(0, y), behavior: behavior });
    }
    go("smooth");
    setTimeout(function () {
      var r = target.getBoundingClientRect();
      if (r.top > window.innerHeight || r.bottom < 0) go("auto");
      highlight(target);
      if (focusForm) {
        var first = document.querySelector("#lead-form input");
        if (first) first.focus({ preventScroll: true });
      }
    }, 650);
    return true;
  }
  function performAction(action) {
    if (!action) return false;
    if (PAGE_ACTIONS[action]) {
      var dest = PAGE_ACTIONS[action];
      if (location.pathname !== dest) {
        saveChat(); // নতুন পেজে একই চ্যাট খোলা অবস্থায় ফিরবে
        setTimeout(function () { if (!spaNav(dest)) location.href = dest; }, 1400);
        return true;
      }
      return false;
    }
    var id = SECTION_ACTIONS[action];
    if (!id) return false;
    if (document.getElementById(id)) {
      setTimeout(function () {
        if (document.activeElement) document.activeElement.blur();
        if (!(window.PathAngonVoice && window.PathAngonVoice.isActive())) toggle(false);
        scrollToSection(id, action === "goto_form");
      }, 900);
      return true;
    }
    saveChat();
    if (window.PathAngonVoice && window.PathAngonVoice.isActive()) {
      // কল চলছে: প্যানেল না বন্ধ করে SPA পথে গিয়ে সেকশনে স্ক্রল
      window.PathAngonVoice.navigate("/#" + id).then(function () { scrollToSection(id, action === "goto_form"); });
    } else {
      location.href = "/#" + id;
    }
    return true;
  }
  // সার্ভার action না পাঠালে স্পষ্ট অনুরোধে keyword fallback
  function detectActionClient(text) {
    var m = text.toLowerCase();
    var wants = /(দেখ|খুল|কোথায়|কোথায়|যাও|আনো|চাই|show|open|where)/.test(m);
    if (/নতুন.*ডিজাইন|নতুন স্কুল/.test(m)) return "open_new_school_design";
    if (/মাদ্রাসা/.test(m) && /প্রিভিউ|preview/.test(m)) return "open_madrasa_preview";
    if (/স্কুল/.test(m) && /প্রিভিউ|preview/.test(m)) return "open_school_preview";
    if (/ফর্ম|form/.test(m) && (wants || /পূরণ|পুরণ/.test(m))) return "goto_form";
    if (/আইডি কার্ড|id card/.test(m) && wants) return "goto_id_card";
    if (/মাদ্রাসা/.test(m) && wants) return "goto_madrasa";
    if (/স্কুল/.test(m) && wants) return "goto_school";
    if (/(খরচ|দাম)/.test(m) && /(কেমন|কত|কোথায়|কোথায়|দেখ)/.test(m)) return "goto_cost";
    if (/যোগাযোগ/.test(m) && /(কোথায়|কোথায়|কীভাবে|কিভাবে|দেখ)/.test(m)) return "goto_contact";
    if (/প্রোডাক্ট/.test(m) && wants) return "goto_products";
    if (/সুবিধা/.test(m) && wants) return "goto_features";
    if (/পদ্ধতি|কীভাবে কাজ|কিভাবে কাজ/.test(m)) return "goto_process";
    return null;
  }
  // অন্য পেজ থেকে /#section এ এলে হাইলাইট
  if (location.hash && location.hash.length > 1) {
    var hashId = location.hash.slice(1);
    if (["contact", "cost", "products", "features", "how"].indexOf(hashId) >= 0) {
      setTimeout(function () { scrollToSection(hashId); }, 500);
    }
  }
  chatForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;
    busy = true; input.value = "";
    var actionDone = false;
    addMsg(text, "user");
    var typing = addMsg("লিখছে…", "bot typing");
    fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, history: history, page: location.pathname }) })
      .then(function (r) { return r.json().then(function (data) { return { status: r.status, data: data }; }); })
      .then(function (res) {
        typing.remove();
        if (res.status === 200 && res.data.reply) {
          var cleanReply = res.data.reply.replace(/\[\[ACTION:[a-z_]+\]\]/g, "").trim();
          if (!cleanReply) cleanReply = "দেখিয়ে দিচ্ছি, একটু দেখুন।";
          addMsg(cleanReply, "bot");
          history.push({ role: "user", text: text }, { role: "model", text: cleanReply });
          // স্পষ্ট keyword অনুরোধ (যেমন "ফর্ম কোথায়?") সার্ভারের অ্যাকশনের চেয়ে আগে —
          // মডেল ভুল/খালি অ্যাকশন দিলেও পেজ ঠিক জায়গায় যাবে
          actionDone = performAction(detectActionClient(text) || res.data.action);
          history = history.slice(-8);
          saveChat();
        } else if (res.data && res.data.error === "not_configured") {
          addMsg("দুঃখিত, পাঠাঙ্গন সহকারী এখনো চালু করা হয়নি। অনুগ্রহ করে যোগাযোগ ফর্মে তথ্য দিন, আমরা ফোন করে জানাব।", "bot");
        } else {
          addMsg("দুঃখিত, এখন উত্তর দেওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন, অথবা যোগাযোগ ফর্মে তথ্য দিন।", "bot");
        }
      })
      .catch(function () { typing.remove();
        addMsg("দুঃখিত, সংযোগে সমস্যা হচ্ছে। অনুগ্রহ করে যোগাযোগ ফর্মে তথ্য দিন, আমরা ফোন করে জানাব।", "bot"); })
      // অ্যাকশন চললে চ্যাট ইনপুটে ফোকাস ফেরত নয় — ফোকাস স্ক্রল বাতিল করে দিতে পারে
      .finally(function () { busy = false; if (!actionDone) input.focus(); });
  });
})();
