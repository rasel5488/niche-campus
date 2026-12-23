(function () {
  var cfg = window.SITE_CONFIG || {};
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
    var waBtn = document.getElementById("whatsapp-btn");
    if (waBtn) { waBtn.href = wa; waBtn.hidden = false; }
  }
  // প্যাকেজের দাম (config থেকে; খালি হলে "আলোচনা সাপেক্ষে")
  if (cfg.prices) document.querySelectorAll("[data-price]").forEach(function(el){
    var v = cfg.prices[el.getAttribute("data-price")];
    if (v) el.textContent = v;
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
  // ট্যাবযুক্ত UI প্রিভিউ (হিরো / স্কুল / মাদ্রাসা)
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
  // ফুটারের কাছে এলে সাপোর্ট/WhatsApp বাটন উপরে উঠবে (লেখা ঢাকবে না)
  var footerEl = document.querySelector(".footer");
  if (footerEl && "IntersectionObserver" in window) {
    new IntersectionObserver(function(entries){
      var near = entries[0].isIntersecting;
      ["support-btn","whatsapp-btn"].forEach(function(id){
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

  // টেমপ্লেট গ্যালারি (স্কুল/মাদ্রাসা পেজ) — কার্ড HTML-এ, প্রিভিউ নতুন ট্যাবে /preview পেজে
  var TPL = {
    school: { type: "স্কুল", label: "স্কুল টেমপ্লেট", teacher: "শিক্ষক", items: {
      "SCH-০১": { name: "সবুজ প্রাঙ্গণ", inst: "শহীদ স্মৃতি উচ্চ বিদ্যালয়", slogan: "শিক্ষা, শৃঙ্খলা ও মানবিকতা", img: "/images/school-campus.webp", c: "#04543f", a: "#ff8a00", layout: "left" },
      "SCH-০২": { name: "নীল আকাশ", inst: "নতুন দিগন্ত উচ্চ বিদ্যালয়", slogan: "প্রতিটি শিশুর উজ্জ্বল ভবিষ্যৎ", img: "/images/tpl-classroom.webp", c: "#12314e", a: "#ff8a00", layout: "center" },
      "SCH-০৩": { name: "ঐতিহ্য", inst: "আলোকিত বিদ্যাপীঠ", slogan: "ঐতিহ্যের ভিত্তিতে আগামীর শিক্ষা", img: "/images/tpl-building.webp", c: "#5b3a1e", a: "#c98a2d", layout: "left" },
      "SCH-০৪": { name: "সকালের আলো", inst: "সূর্যোদয় মাধ্যমিক বিদ্যালয়", slogan: "সহজ, সুন্দর, সবার জন্য শিক্ষা", img: "/images/tpl-courtyard.webp", c: "#0e7490", a: "#ff8a00", layout: "center" },
      "SCH-০৫": { name: "বইয়ের পাতা", inst: "জ্ঞানালোক উচ্চ বিদ্যালয়", slogan: "বই পড়ি, মানুষ হই", img: "/images/tpl-library.webp", c: "#3d348b", a: "#e0a100", layout: "left" },
      "SCH-০৬": { name: "খেলার মাঠ", inst: "প্রাণবন্ত বিদ্যানিকেতন", slogan: "পড়াশোনার পাশাপাশি খেলাধুলা", img: "/images/id-cards-photo.webp", c: "#047857", a: "#f59e0b", layout: "center" }
    } },
    madrasa: { type: "মাদ্রাসা", label: "মাদ্রাসা টেমপ্লেট", teacher: "উস্তাদ", items: {
      "MAD-০১": { name: "নূরের আলো", inst: "জামিয়া নূরুল হুদা মাদ্রাসা", slogan: "কুরআন ও সুন্নাহর আলোকে শিক্ষা", img: "/images/madrasa-campus.webp", c: "#04543f", a: "#ff8a00", layout: "left" },
      "MAD-০২": { name: "সবুজ গম্বুজ", inst: "দারুল ইলম মাদ্রাসা", slogan: "দ্বীনি ও আধুনিক শিক্ষার সমন্বয়", img: "/images/tpl-building.webp", c: "#065f46", a: "#e0a100", layout: "center" },
      "MAD-০৩": { name: "দারসঘর", inst: "মাদ্রাসা-ই-নূরানী", slogan: "উস্তাদের সান্নিধ্যে ইলম অর্জন", img: "/images/tpl-classroom.webp", c: "#5b3a1e", a: "#c98a2d", layout: "left" },
      "MAD-০৪": { name: "প্রশান্তি", inst: "আল-হুদা মাদ্রাসা", slogan: "শান্ত পরিবেশে দ্বীনি শিক্ষা", img: "/images/tpl-courtyard.webp", c: "#0e7490", a: "#ff8a00", layout: "center" },
      "MAD-০৫": { name: "কিতাবঘর", inst: "কুতুবখানা মাদ্রাসা", slogan: "কিতাবের জগতে প্রতিদিনের সফর", img: "/images/tpl-library.webp", c: "#12314e", a: "#e0a100", layout: "left" },
      "MAD-০৬": { name: "ফজরের আলো", inst: "ফজরুল ইসলাম মাদ্রাসা", slogan: "ভোরের আলোর মতো নির্মল শিক্ষা", img: "/images/madrasa-campus.webp", c: "#047857", a: "#f59e0b", layout: "center" }
    } }
  };
  var TPL_COLORS = [
    { name: "পান্না", c: "#04543f", a: "#ff8a00" },
    { name: "নেভি", c: "#12314e", a: "#ff8a00" },
    { name: "টিল", c: "#0e7490", a: "#f59e0b" },
    { name: "বেগুনি", c: "#3d348b", a: "#e0a100" }
  ];
  function tplChoose(cat, code) {
    var t = TPL[cat].items[code];
    try {
      sessionStorage.setItem("pa_template", JSON.stringify({
        text: t.name + " (" + code + ") — " + TPL[cat].label, type: TPL[cat].type
      }));
    } catch (err) {}
    location.href = "/#contact";
  }
  document.querySelectorAll("[data-template-gallery]").forEach(function (gal) {
    var cat = gal.getAttribute("data-template-gallery");
    gal.querySelectorAll(".tpl-filter").forEach(function (btn) {
      btn.addEventListener("click", function () {
        gal.querySelectorAll(".tpl-filter").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        var f = btn.getAttribute("data-filter");
        gal.querySelectorAll(".tpl-card").forEach(function (card) {
          card.hidden = f !== "সব" && card.getAttribute("data-style") !== f;
        });
      });
    });
    gal.querySelectorAll("[data-tpl-choose]").forEach(function (btn) {
      btn.addEventListener("click", function () { tplChoose(cat, btn.getAttribute("data-tpl-choose")); });
    });
  });
  function tplDemoPage(cat, t, page) {
    var teacher = TPL[cat].teacher;
    if (page === "about") return '<div class="tpl-demo-sec"><h3>আমাদের সম্পর্কে</h3><p>' + t.inst +
      ' — প্রতিষ্ঠানের ইতিহাস, লক্ষ্য ও উদ্দেশ্য এখানে আপনার লেখা দিয়ে সাজানো হবে। প্রতিষ্ঠাতা ও পরিচালনা পর্ষদের পরিচিতিও এই পেজে থাকবে।</p>' +
      '<div class="tpl-demo-cards"><article><b>আমাদের লক্ষ্য</b><small>প্রতিষ্ঠানের লক্ষ্য এখানে বসবে</small></article>' +
      '<article><b>আমাদের বৈশিষ্ট্য</b><small>বিশেষ সুবিধাগুলো এখানে বসবে</small></article>' +
      '<article><b>ভর্তি তথ্য</b><small>ভর্তির নিয়ম ও সময় এখানে বসবে</small></article></div></div>';
    if (page === "teachers") return '<div class="tpl-demo-sec"><h3>' + teacher + ' পরিচিতি</h3><p>সকল ' + teacher +
      'দের ছবি, নাম ও যোগ্যতা এখানে সাজানো থাকবে।</p><div class="tpl-demo-cards">' +
      [1, 2, 3].map(function () {
        return '<article><b>' + teacher + 'ের নাম</b><small>পদবি ও যোগ্যতা এখানে বসবে</small></article>';
      }).join("") + '</div></div>';
    if (page === "notice") return '<div class="tpl-demo-sec"><h3>নোটিশ বোর্ড</h3><ul class="tpl-demo-list">' +
      '<li><span>ভর্তি বিজ্ঞপ্তি</span><small>তারিখ বসবে</small></li>' +
      '<li><span>পরীক্ষার সময়সূচি</span><small>তারিখ বসবে</small></li>' +
      '<li><span>ছুটির ঘোষণা</span><small>তারিখ বসবে</small></li></ul></div>';
    if (page === "result") return '<div class="tpl-demo-sec"><h3>ফলাফল</h3><p>পরীক্ষার ফলাফল এখানে প্রকাশ করা হবে, অভিভাবক লগইনেও দেখা যাবে।</p>' +
      '<table><tr><th>শ্রেণি / জামাত</th><th>মোট শিক্ষার্থী</th><th>পাসের হার</th></tr>' +
      '<tr><td>তথ্য বসবে</td><td>—</td><td>—</td></tr><tr><td>তথ্য বসবে</td><td>—</td><td>—</td></tr></table></div>';
    if (page === "contact") return '<div class="tpl-demo-sec"><h3>যোগাযোগ</h3><ul class="tpl-demo-list">' +
      '<li><span>ঠিকানা</span><small>প্রতিষ্ঠানের ঠিকানা বসবে</small></li>' +
      '<li><span>মোবাইল</span><small>নম্বর বসবে</small></li>' +
      '<li><span>ইমেইল</span><small>ইমেইল বসবে</small></li></ul></div>';
    var isMadrasa = cat === "madrasa";
    var features = isMadrasa ?
      [["অভিজ্ঞ উস্তাদ", "যোগ্য ও অভিজ্ঞ উস্তাদদের তত্ত্বাবধানে পাঠদান"], ["দ্বীনি পরিবেশ", "কুরআন-সুন্নাহর আলোকে আমল ও আখলাকের চর্চা"],
       ["হিফজ ও নাজেরা", "যত্নসহকারে কুরআন শিক্ষার ব্যবস্থা"], ["কিতাবঘর", "শিক্ষার্থীদের জন্য সমৃদ্ধ কিতাবের সংগ্রহ"],
       ["নিরাপদ আবাসন", "শিক্ষার্থীদের জন্য নিরাপদ ও যত্নশীল পরিবেশ"], ["অনলাইন ফলাফল", "অভিভাবক লগইনে ফলাফল ও হাজিরা দেখা যায়"]] :
      [["অভিজ্ঞ শিক্ষক", "যোগ্য ও অভিজ্ঞ শিক্ষকদের তত্ত্বাবধানে পাঠদান"], ["আধুনিক ক্লাসরুম", "আলো-বাতাসপূর্ণ সুন্দর শ্রেণিকক্ষ"],
       ["সমৃদ্ধ লাইব্রেরি", "শিক্ষার্থীদের জন্য বইয়ের বিশাল সংগ্রহ"], ["খেলাধুলা", "পড়াশোনার পাশাপাশি খেলাধুলা ও সাংস্কৃতিক চর্চা"],
       ["নিরাপদ ক্যাম্পাস", "শিক্ষার্থীদের জন্য নিরাপদ ও যত্নশীল পরিবেশ"], ["অনলাইন ফলাফল", "অভিভাবক লগইনে ফলাফল ও হাজিরা দেখা যায়"]];
    var notices = isMadrasa ?
      [["নতুন শিক্ষাবর্ষে ভর্তি বিজ্ঞপ্তি", "০১ জানুয়ারি (নমুনা)"], ["বার্ষিক পরীক্ষার সময়সূচি প্রকাশ", "১৫ জানুয়ারি (নমুনা)"], ["অভিভাবক সমাবেশের ঘোষণা", "২০ জানুয়ারি (নমুনা)"]] :
      [["নতুন শিক্ষাবর্ষে ভর্তি বিজ্ঞপ্তি", "০১ জানুয়ারি (নমুনা)"], ["বার্ষিক পরীক্ষার সময়সূচি প্রকাশ", "১৫ জানুয়ারি (নমুনা)"], ["অভিভাবক সমাবেশের ঘোষণা", "২০ জানুয়ারি (নমুনা)"]];
    var gallery = ["/images/tpl-building.webp", "/images/tpl-classroom.webp", "/images/tpl-library.webp",
      "/images/tpl-courtyard.webp", t.img, "/images/id-cards-photo.webp"];
    return '<div class="tpl-hero"><img src="' + t.img + '" alt="">' +
      '<span class="tpl-hero-text"><b>' + t.inst + '</b><small>' + t.slogan + '</small><i>ভর্তি আবেদন করুন</i></span></div>' +
      '<div class="tpl-stats"><span><b>শিক্ষার্থী</b><small>সংখ্যা বসবে</small></span><span><b>' + teacher +
      '</b><small>সংখ্যা বসবে</small></span><span><b>পাসের হার</b><small>ফলাফল বসবে</small></span></div>' +
      '<div class="tpl-demo-sec"><h3>স্বাগতম</h3><p>' + t.inst + '-এ আপনাকে স্বাগতম। প্রতিষ্ঠানের পরিচিতি এখানে আপনার লেখা দিয়ে সাজানো হবে।</p></div>' +
      '<div class="tpl-demo-sec"><h3>নোটিশ বোর্ড</h3><ul class="tpl-demo-list">' +
      notices.map(function (n) { return '<li><span>' + n[0] + '</span><small>' + n[1] + '</small></li>'; }).join("") +
      '</ul></div>' +
      '<div class="tpl-demo-sec"><h3>আমাদের সম্পর্কে</h3><div class="tpl-about"><img src="/images/tpl-building.webp" alt="">' +
      '<div><p>' + t.inst + ' — প্রতিষ্ঠানের ইতিহাস, লক্ষ্য ও উদ্দেশ্য এখানে আপনার লেখা দিয়ে সাজানো হবে। ' +
      'কবে প্রতিষ্ঠিত, কতজন শিক্ষার্থী পড়ে, কী কী বিভাগ আছে — সব তথ্য এই অংশে সুন্দরভাবে তুলে ধরা হবে।</p>' +
      '<p>প্রতিষ্ঠাতা ও পরিচালনা পর্ষদের পরিচিতিও এখানে থাকবে। লেখা ও ছবি আপনি যেভাবে দেবেন, সেভাবেই বসবে।</p></div></div></div>' +
      '<div class="tpl-demo-sec"><h3>কেন আমাদের প্রতিষ্ঠান</h3><div class="tpl-demo-cards">' +
      features.map(function (f) { return '<article><b>' + f[0] + '</b><small>' + f[1] + '</small></article>'; }).join("") +
      '</div></div>' +
      '<div class="tpl-demo-sec"><h3>' + teacher + ' পরিচিতি</h3><div class="tpl-demo-cards tpl-teachers">' +
      [1, 2, 3, 4].map(function () {
        return '<article><span class="tpl-avatar">' + teacher.charAt(0) + '</span><b>' + teacher +
          'ের নাম</b><small>পদবি ও যোগ্যতা এখানে বসবে</small></article>';
      }).join("") + '</div></div>' +
      '<div class="tpl-demo-sec"><h3>ছবি গ্যালারি</h3><div class="tpl-gallery">' +
      gallery.map(function (src) { return '<img src="' + src + '" alt="" loading="lazy">'; }).join("") +
      '</div></div>' +
      '<div class="tpl-cta"><b>ভর্তি চলছে</b><p>নতুন শিক্ষাবর্ষে ভর্তির আবেদন অনলাইনেই করা যাবে। আসন সীমিত, আজই আবেদন করুন।</p>' +
      '<span>ভর্তি আবেদন করুন</span></div>' +
      '<div class="tpl-demo-sec"><h3>যোগাযোগ</h3><ul class="tpl-demo-list">' +
      '<li><span>ঠিকানা</span><small>প্রতিষ্ঠানের ঠিকানা বসবে</small></li>' +
      '<li><span>মোবাইল</span><small>নম্বর বসবে</small></li>' +
      '<li><span>ইমেইল</span><small>ইমেইল বসবে</small></li></ul></div>' +
      '<footer class="tpl-footer"><b>' + t.inst + '</b><small>' + t.slogan + '</small>' +
      '<nav><span>হোম</span><span>আমাদের সম্পর্কে</span><span>' + teacher + '</span><span>নোটিশ</span><span>ফলাফল</span><span>যোগাযোগ</span></nav>' +
      '<small>© ' + t.inst + ' — সর্বস্বত্ব সংরক্ষিত (নমুনা)</small></footer>';
  }
  // /preview পেজ — নতুন ট্যাবে পুরো স্ক্রিনে টেমপ্লেটের আসল সাইটের মতো প্রিভিউ
  function tplCodeFromSlug(cat, slug) {
    var m = /^(sch|mad)-(\d{2})$/.exec(slug || "");
    if (!m) return null;
    if (cat === "school" && m[1] !== "sch") return null;
    if (cat === "madrasa" && m[1] !== "mad") return null;
    var bn = "০১২৩৪৫৬৭৮৯";
    return m[1].toUpperCase() + "-" + m[2].split("").map(function (d) { return bn[Number(d)]; }).join("");
  }
  function tplInitPreviewPage() {
    var root = document.querySelector("[data-preview-root]");
    if (!root) return;
    var q = new URLSearchParams(location.search);
    var cat = q.get("cat");
    var code = tplCodeFromSlug(cat, q.get("code"));
    if (!TPL[cat] || !code || !TPL[cat].items[code]) {
      document.title = "ডিজাইন পাওয়া যায়নি — পাঠাঙ্গন";
      root.innerHTML = '<div class="tpl-preview-error"><h1>এই ডিজাইনটি পাওয়া যায়নি</h1>' +
        '<p>লিংকটি হয়তো ভুল বা পুরনো। গ্যালারি থেকে পছন্দের ডিজাইনটি আবার বেছে নিন।</p>' +
        '<p><a class="btn btn-primary" href="/school">স্কুল ডিজাইন দেখুন</a> ' +
        '<a class="btn btn-ghost" href="/madrasa">মাদ্রাসা ডিজাইন দেখুন</a></p></div>';
      return;
    }
    var t = TPL[cat].items[code];
    document.title = t.name + " (" + code + ") — ডিজাইন প্রিভিউ | পাঠাঙ্গন";
    var pages = [["home", "হোম"], ["about", "আমাদের সম্পর্কে"], ["teachers", TPL[cat].teacher],
      ["notice", "নোটিশ"], ["result", "ফলাফল"], ["contact", "যোগাযোগ"]];
    root.innerHTML =
      '<div class="tpl-preview-bar">' +
      '<a class="tpl-preview-back" href="/' + cat + '">← গ্যালারিতে ফিরুন</a>' +
      '<strong>' + t.name + ' <span class="tpl-code">' + code + '</span></strong>' +
      '<span class="tpl-device"><button type="button" data-device="desktop" aria-pressed="true">ডেস্কটপ</button>' +
      '<button type="button" data-device="mobile" aria-pressed="false">মোবাইল</button></span>' +
      '<span class="tpl-swatches">রঙ: ' + TPL_COLORS.map(function (col, i) {
        return '<button type="button" class="tpl-swatch" data-color="' + i + '" aria-pressed="' +
          String(col.c === t.c) + '" aria-label="' + col.name + ' রঙ" title="' + col.name +
          '" style="background:' + col.c + '"></button>';
      }).join("") + '</span><span class="spacer"></span>' +
      '<button type="button" class="btn btn-primary" data-tpl-choose-preview>এই ডিজাইনটি চাই</button></div>' +
      '<div class="tpl-preview-wrap"><div class="tpl-demo tpl-' + t.layout + '" style="--tpl:' + t.c + ';--tpl-a:' + t.a + '">' +
      '<div class="tpl-strip"><span>ফোন ও ইমেইল এখানে বসবে</span><span>অ্যাকাউন্ট</span></div>' +
      '<div class="tpl-head"><span class="tpl-logo"></span><span class="tpl-inst">' + t.inst +
      '<small>' + t.slogan + '</small></span></div>' +
      '<nav class="tpl-menu">' + pages.map(function (pg, i) {
        return '<button type="button" data-page="' + pg[0] + '"' +
          (i === 0 ? ' aria-current="page"' : "") + '>' + pg[1] + '</button>';
      }).join("") + '</nav><div class="tpl-demo-body">' + tplDemoPage(cat, t, "home") + '</div></div></div>';
    var demo = root.querySelector(".tpl-demo");
    root.querySelector("[data-tpl-choose-preview]").addEventListener("click", function () { tplChoose(cat, code); });
    root.querySelectorAll("[data-device]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        root.querySelectorAll("[data-device]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        demo.classList.toggle("mobile", btn.getAttribute("data-device") === "mobile");
      });
    });
    root.querySelectorAll("[data-color]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var col = TPL_COLORS[Number(btn.getAttribute("data-color"))];
        demo.style.setProperty("--tpl", col.c);
        demo.style.setProperty("--tpl-a", col.a);
        root.querySelectorAll("[data-color]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
      });
    });
    root.querySelectorAll("[data-page]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        root.querySelectorAll("[data-page]").forEach(function (b) {
          if (b === btn) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
        });
        root.querySelector(".tpl-demo-body").innerHTML = tplDemoPage(cat, t, btn.getAttribute("data-page"));
        window.scrollTo(0, 0);
      });
    });
  }
  tplInitPreviewPage();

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
        note.textContent = "আপনার পছন্দের ডিজাইন: " + chosen.text;
        form.insertBefore(note, form.firstChild);
        var typeSel = form.querySelector('[name="type"]');
        if (typeSel && chosen.type) typeSel.value = chosen.type;
      }
    } catch (err) {}
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = Object.fromEntries(new FormData(form).entries());
      if (!data.name.trim() || !data.institution.trim() || !/^01[0-9]{9}$/.test(data.phone.replace(/[\s-]/g, ""))) {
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
          leadMsg.textContent = "ধন্যবাদ! আপনার তথ্য সংরক্ষিত হয়েছে, আমরা শীঘ্রই যোগাযোগ করব।";
          leadMsg.className = "lead-msg ok"; form.reset(); });
    });
  }

  // এআই সাপোর্ট চ্যাট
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
        setTimeout(function () { location.href = dest; }, 1400);
        return true;
      }
      return false;
    }
    var id = SECTION_ACTIONS[action];
    if (!id) return false;
    if (document.getElementById(id)) {
      setTimeout(function () {
        if (document.activeElement) document.activeElement.blur();
        toggle(false);
        scrollToSection(id, action === "goto_form");
      }, 900);
      return true;
    }
    saveChat();
    location.href = "/#" + id;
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
          addMsg("দুঃখিত, এআই সাপোর্ট এখনো চালু করা হয়নি। অনুগ্রহ করে যোগাযোগ ফর্মে তথ্য দিন, আমরা ফোন করে জানাব।", "bot");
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
