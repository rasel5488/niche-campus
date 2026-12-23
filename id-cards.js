// ============================================================
// ছাত্র ID কার্ড — ৬টি টেমপ্লেট (রাসেল ভাইয়ের দেওয়া মূল ফাইল থেকে
// ডিজাইন/রং/আকার হুবহু তোলা; কার্ড 320×500px, ছাপা 54×85.6mm)।
//   green-wave   সবুজ ঢেউ        (id-card.html)
//   navy-chevron নেভি-সবুজ শেভরন (id_card.html)
//   green-curve  সবুজ বাঁক        (school-id-card.html)
//   orange-corner কমলা কোণা       (orange-id-card.html)
//   blue-curve   নীল বাঁক         (id_card_blue.html)
//   blue-wave    নীল ঢেউ         (blue-id-card.html)
//
// অপরিবর্তনীয় নিয়ম:
//  * সামনে শুধু ৫টি তথ্য — ছাত্রের নাম বড় করে (কোনো "ছাত্র"
//    লেবেল নেই; 320px কার্ডে 22px, লম্বা নামে নিজে ছোট হয়),
//    তারপর ৪ সারি: বাবার নাম, ID নম্বর, রক্তের গ্রুপ, ফোন।
//  * নামের উল্লম্ব অবস্থান প্রতি টেমপ্লেটে আলাদা করে বসানো —
//    ঢেউ/বাঁক/কমলা/নীল ঢেউ একটু নিচে, শেভরন/নীল বাঁক একটু উপরে,
//    যাতে ছবি ও তথ্য সারির মাঝে সুন্দর থাকে।
//  * ৪ সারি কেন্দ্রে মাপা ব্লক: দুই পাশে সমান মার্জিন, লেবেল
//    এক কলামে, কোলন এক লাইনে, মান এক কলামে।
//  * ছবি ফ্রেমের আকারে কাটা (সব টেমপ্লেটে গোল ফ্রেম), মুখ
//    উপরে-কেন্দ্রে (object-fit: cover, object-position: top center),
//    ছবি টানা হয় না।
//  * পেছনে টেমপ্লেট অনুযায়ী শর্তাবলি, স্বাক্ষর, স্লোগান ও
//    ওয়েবসাইট (সেটিংস থেকে), ঠিকানা/ফোন।
// ============================================================
(function () {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>\"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const TEMPLATES = [
    ["green-wave", "সবুজ ঢেউ"],
    ["navy-chevron", "নেভি-সবুজ শেভরন"],
    ["green-curve", "সবুজ বাঁক"],
    ["orange-corner", "কমলা কোণা"],
    ["blue-curve", "নীল বাঁক"],
    ["blue-wave", "নীল ঢেউ"],
  ];
  const KEYS = TEMPLATES.map(([k]) => k);

  // নাম 22px; লম্বা নামে ধাপে ধাপে ছোট হয় যাতে এক লাইনে থাকে
  function nameSize(name) {
    const n = [...String(name || "")].length;
    if (n <= 16) return 22;
    return Math.max(11, Math.floor(22 * 16 / n));
  }
  // স্লোগান এক লাইনে, রঙিন শেপের ভিতরে থাকতে লম্বা হলে ছোট হয়
  function sloganSize(slogan, base) {
    const n = [...String(slogan || "")].length;
    if (n <= 38) return base;
    return Math.max(8.5, Math.round(base * 38 / n * 2) / 2);
  }
  // তথ্য সারি এক লাইনে: সবচেয়ে লম্বা মান অনুযায়ী ফন্ট ছোট হয়
  function rowSize(values) {
    const n = Math.max(...values.map((v) => [...String(v || "")].length), 1);
    if (n <= 18) return 13.5;
    return Math.max(10, Math.round(13.5 * 18 / n * 2) / 2);
  }
  // মাদ্রাসার নাম হেডারে: লম্বা হলে ছোট হয়
  function brandSize(name, base) {
    const n = [...String(name || "")].length;
    if (n <= 18) return base;
    return Math.max(12, Math.round(base - (n - 18) * 0.45));
  }

  const TERMS = [
    "এই কার্ড প্রতিষ্ঠানের সম্পত্তি; প্রতিষ্ঠানে থাকাকালীন সঙ্গে রাখতে হবে।",
    "কার্ড হারালে সঙ্গে সঙ্গে প্রতিষ্ঠানের অফিসে জানান।",
    "কার্ডটি পেলে অনুগ্রহ করে প্রতিষ্ঠানের ঠিকানায় পৌঁছে দিন অথবা ফোন করুন।",
  ];
  const termsHtml = (cls, style) =>
    `<ul class="${cls}" style="${style}">${TERMS.map((t) => `<li>${t}</li>`).join("")}</ul>`;

  // ছবি: গোল ফ্রেমে কাটা, মুখ উপরে-কেন্দ্রে; ছবি না থাকলে ছায়ামূর্তি
  function photoHtml(st, style) {
    const inner = st.photo_data
      ? `<img src="${esc(st.photo_data)}" alt="">`
      : `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;background:#e2e8f0" aria-hidden="true">
           <circle cx="50" cy="38" r="17" fill="#94a3b8"/>
           <rect x="22" y="58" width="56" height="46" rx="24" fill="#94a3b8"/></svg>`;
    return `<div class="idc-photo" style="${style}">${inner}</div>`;
  }

  // সামনের ৫ তথ্য: নাম + ৪ সারি (কেন্দ্রে মাপা ব্লক)
  function frontInfo(st, nameTop, rowsTop, nameColor, rowColor) {
    const rows = [
      ["বাবার নাম", st.father_name || "—"],
      ["ID নম্বর", st.student_code || "—"],
      ["রক্তের গ্রুপ", st.blood_group || "—"],
      ["ফোন", st.guardian_mobile || st.phone || "—"],
    ];
    return `<div class="idc-name" style="top:${nameTop}px;color:${nameColor};font-size:${nameSize(st.name)}px">${esc(st.name || "—")}</div>
      <dl class="idc-rows" style="top:${rowsTop}px;color:${rowColor};font-size:${rowSize(rows.map((r) => r[1]))}px">
        ${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="idc-colon">:</dd><dd>${esc(v)}</dd></div>`).join("")}
      </dl>`;
  }

  const markSvg = (color, w) =>
    `<svg width="${w}" height="${Math.round(w * 30 / 34)}" viewBox="0 0 34 30" aria-hidden="true"><path d="M0 0H12L17 12L22 0H34L17 30Z" fill="${color}"/></svg>`;
  const chevronMark = (x, y, s) =>
    `<g transform="translate(${x},${y}) scale(${s})">
       <polygon fill="#b5cf4b" points="-34,-8 -8,14 0,6 8,14 34,-8 14,2 0,22 -14,2"/>
       <circle cy="-2" r="6" fill="#7cc243"/>
       <polygon fill="#b5cf4b" points="0,-22 16,-14 0,-8 -16,-14"/></g>`;
  const barcode = (style) => `<div class="idc-barcode" style="${style}"></div>`;
  const signHtml = (style, color) =>
    `<div class="idc-sign" style="${style}"><div style="border-bottom:1.5px solid ${color}"></div><span>মুহতামিমের স্বাক্ষর</span></div>`;
  const contactRows = (s, st, style, color) => {
    const rows = [];
    if (s.phone) rows.push(["ফোন", s.phone]);
    if (s.website) rows.push(["ওয়েবসাইট", s.website]);
    if (s.address) rows.push(["ঠিকানা", s.address]);
    if (st && st.class_line) rows.push(["শ্রেণি", st.class_line]);
    if (st && st.card_expiry) rows.push(["কার্ডের মেয়াদ", st.card_expiry]);
    if (!rows.length) return "";
    return `<dl class="idc-contact" style="${style};color:${color}">
      ${rows.map(([k, v]) => `<div><dt>${k}</dt><dd class="idc-colon">:</dd><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  };

  let uid = 0;
  const RENDER = {
    // ---------- ১. সবুজ ঢেউ ----------
    "green-wave": {
      front(s, st) {
        return `<svg class="idc-bg" style="top:0" width="320" height="228" viewBox="0 0 320 228" aria-hidden="true">
            <path d="M0 0H320V152C262 214 205 152 145 182C85 212 45 192 0 214Z" fill="#3cb54a"/>
            <path d="M0 0H320V130C258 186 200 132 140 162C80 192 40 174 0 192Z" fill="#0b6e35"/></svg>
          <div class="idc-hole"></div>
          <div class="idc-brand" style="top:32px;color:#fff">
            <b style="font-size:${brandSize(s.name, 19)}px">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="font-size:${sloganSize(s.slogan, 11)}px">${esc(s.slogan)}</small>` : ""}</div>
          ${photoHtml(st, "top:104px;left:95px;width:130px;height:130px;border:5px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.25)")}
          ${frontInfo(st, 256, 314, "#0b6e35", "#333")}
          <svg class="idc-bg" style="bottom:0" width="320" height="80" viewBox="0 0 320 80" aria-hidden="true">
            <path d="M0 48C60 18 110 70 180 44C240 22 285 30 320 12V80H0Z" fill="#3cb54a"/>
            <path d="M0 62C70 36 120 84 190 58C250 38 290 50 320 36V80H0Z" fill="#0b6e35"/></svg>`;
      },
      back(s, st) {
        return `<svg class="idc-bg" style="top:0" width="320" height="120" viewBox="0 0 320 120" aria-hidden="true">
            <path d="M0 0H320V70C262 112 205 66 145 88C85 110 45 98 0 114Z" fill="#3cb54a"/>
            <path d="M0 0H320V50C258 92 200 48 140 68C80 88 40 78 0 92Z" fill="#0b6e35"/></svg>
          <div class="idc-hole"></div>
          <div class="idc-terms-title" style="top:128px;color:#0b6e35">শর্তাবলি</div>
          ${termsHtml("idc-terms idc-terms-ring", "top:158px;left:28px;right:28px;--idc-accent:#0b6e35")}
          ${contactRows(s, st, "top:296px;left:28px;right:28px", "#333")}
          ${signHtml("top:378px;left:28px;right:28px", "#333")}
          <svg class="idc-bg" style="bottom:0" width="320" height="70" viewBox="0 0 320 70" aria-hidden="true">
            <path d="M0 40C60 10 110 62 180 36C240 14 285 22 320 4V70H0Z" fill="#3cb54a"/>
            <path d="M0 54C70 28 120 76 190 50C250 30 290 42 320 28V70H0Z" fill="#0b6e35"/></svg>
          <div class="idc-site" style="color:#fff">${esc(s.website || s.slogan || "")}</div>`;
      },
    },

    // ---------- ২. নেভি-সবুজ শেভরন ----------
    "navy-chevron": {
      front(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 300 480" preserveAspectRatio="none" aria-hidden="true">
            <polygon fill="#b5cf4b" points="0,0 300,0 300,158 150,220 0,158"/>
            <polygon fill="#7cc243" points="0,0 300,0 300,146 150,208 0,146"/>
            <polygon fill="#2f9a45" points="0,0 300,0 300,133 150,196 0,133"/>
            <polygon fill="#1c2a3a" points="0,0 300,0 300,118 150,180 0,118"/>
            ${chevronMark(150, 40, 0.95)}</svg>
          <div class="idc-brand" style="top:66px;color:#fff">
            <b style="font-size:${brandSize(s.name, 17)}px">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="color:#7cc243;font-size:${sloganSize(s.slogan, 11)}px;white-space:nowrap">${esc(s.slogan)}</small>` : ""}</div>
          ${photoHtml(st, "top:148px;left:105px;width:110px;height:110px;border:5px solid #b5cf4b;box-shadow:0 0 0 5px #fff")}
          ${frontInfo(st, 266, 310, "#1c2a3a", "#1c2a3a")}
          ${barcode("top:428px;left:54px;right:54px;height:36px")}`;
      },
      back(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 300 480" preserveAspectRatio="none" aria-hidden="true">
            <polygon fill="#b5cf4b" points="0,480 300,480 300,370 150,307 0,370"/>
            <polygon fill="#7cc243" points="0,480 300,480 300,382 150,319 0,382"/>
            <polygon fill="#2f9a45" points="0,480 300,480 300,395 150,332 0,395"/>
            <polygon fill="#1c2a3a" points="0,480 300,480 300,410 150,347 0,410"/>
            ${chevronMark(150, 394, 0.85)}</svg>
          <div style="position:absolute;top:30px;left:28px;font-size:15px;font-weight:700;color:#7cc243">শর্তাবলি</div>
          ${termsHtml("idc-terms idc-terms-dot", "top:58px;left:28px;right:28px;--idc-accent:#7cc243")}
          ${contactRows(s, st, "top:168px;left:28px;right:28px", "#1c2a3a")}
          ${signHtml("top:252px;left:70px;right:70px", "#b5cf4b")}
          <div class="idc-brand" style="top:440px;color:#fff">
            <b style="font-size:${brandSize(s.name, 16)}px">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="color:#7cc243;font-size:${sloganSize(s.slogan, 11)}px;white-space:nowrap">${esc(s.slogan)}</small>` : ""}</div>`;
      },
    },

    // ---------- ৩. সবুজ বাঁক ----------
    "green-curve": {
      front(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 320 500" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 200Q160 72 320 200" fill="none" stroke="#0a8a57" stroke-width="7"/>
            <path d="M0 214Q160 86 320 214V440Q160 484 0 440Z" fill="#fff"/>
            <path d="M0 447Q160 491 320 447" fill="none" stroke="#0a8a57" stroke-width="6"/></svg>
          <div class="idc-brand" style="top:24px;color:#fff">
            <b style="font-size:${brandSize(s.name, 23)}px">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="font-size:${sloganSize(s.slogan, 12)}px">${esc(s.slogan)}</small>` : ""}</div>
          ${photoHtml(st, "top:122px;left:100px;width:120px;height:120px;border:6px solid #0a8a57")}
          ${frontInfo(st, 258, 302, "#0b7549", "#333")}
          <div class="idc-site" style="bottom:12px;color:#fff">${esc(s.website || "")}</div>`;
      },
      back(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 320 500" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 78Q160 48 320 78" fill="none" stroke="#0a8a57" stroke-width="6"/>
            <path d="M0 88Q160 58 320 88V338Q160 404 0 338Z" fill="#fff"/>
            <path d="M0 350Q160 416 320 350" fill="none" stroke="#0a8a57" stroke-width="6"/></svg>
          <div class="idc-terms-title" style="top:20px;color:#fff;font-size:15px">শর্তাবলি</div>
          ${termsHtml("idc-terms idc-terms-dot", "top:94px;left:28px;right:26px;--idc-accent:#16a066")}
          ${contactRows(s, st, "top:202px;left:40px;right:26px", "#333")}
          ${signHtml("top:286px;left:80px;right:80px", "#555")}
          <div style="position:absolute;left:22px;bottom:24px;color:#fff;max-width:180px">
            <b style="display:block;font-size:${brandSize(s.name, 16)}px;line-height:1.3">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="display:block;font-size:10px">${esc(s.slogan)}</small>` : ""}</div>
          ${barcode("right:20px;bottom:22px;width:96px;height:34px;border:3px solid #fff")}`;
      },
    },

    // ---------- ৪. কমলা কোণা ----------
    "orange-corner": {
      front(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 320 500" preserveAspectRatio="none" aria-hidden="true">
            <circle cx="276" cy="30" r="64" fill="#fff1e8"/>
            <circle cx="70" cy="440" r="90" fill="#fff6f0"/>
            <circle cx="28" cy="40" r="206" fill="#ff6a00"/>
            <circle cx="28" cy="40" r="218" fill="none" stroke="#ff6a00" stroke-width="2.5"/></svg>
          <div style="position:absolute;top:24px;left:26px;color:#fff;max-width:185px">
            ${markSvg("#fff", 34)}
            <b style="display:block;margin-top:6px;font-size:${brandSize(s.name, 15)}px;line-height:1.35">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="display:block;margin-top:2px;font-size:${sloganSize(s.slogan, 10)}px;white-space:nowrap">${esc(s.slogan)}</small>` : ""}</div>
          ${photoHtml(st, "top:118px;left:98px;width:124px;height:124px;border:6px solid #ff6a00;box-shadow:0 0 0 5px #fff,0 0 0 7px #ff6a00")}
          ${frontInfo(st, 262, 314, "#2b2b2b", "#333")}`;
      },
      back(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 320 500" preserveAspectRatio="none" aria-hidden="true">
            <circle cx="290" cy="30" r="70" fill="#fff1e8"/>
            <circle cx="20" cy="470" r="80" fill="#fff6f0"/>
            <circle cx="320" cy="500" r="190" fill="none" stroke="#ff6a00" stroke-width="2.5"/>
            <circle cx="320" cy="500" r="175" fill="#ff6a00"/></svg>
          <div class="idc-pill" style="top:24px;background:#e85d00;color:#fff">শর্তাবলি</div>
          ${termsHtml("idc-terms idc-terms-dot", "top:80px;left:26px;right:24px;--idc-accent:#ff6a00")}
          ${contactRows(s, st, "top:196px;left:26px;right:24px", "#333")}
          ${signHtml("top:316px;left:28px;width:130px", "#555")}
          <div style="position:absolute;top:392px;left:186px;width:122px;text-align:center;color:#2b2b2b">
            ${markSvg("#2b2b2b", 30)}
            <b style="display:block;margin-top:6px;font-size:${brandSize(s.name, 14)}px;line-height:1.3">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="display:block;font-size:9px">${esc(s.slogan)}</small>` : ""}</div>`;
      },
    },

    // ---------- ৫. নীল বাঁক ----------
    "blue-curve": {
      front(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 280 444" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0,0H280V150C215,192 150,212 85,212H0Z" fill="#1a75bc"/>
            <path d="M0,212H85C150,212 215,192 280,150V159C218,202 150,228 85,228H0Z" fill="#2d3891"/></svg>
          <div class="idc-brand" style="top:20px;color:#fff">
            <b style="font-size:${brandSize(s.name, 21)}px">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="font-size:${sloganSize(s.slogan, 12)}px">${esc(s.slogan)}</small>` : ""}</div>
          ${photoHtml(st, "top:120px;left:96px;width:128px;height:128px;border:6px solid #2d3891;box-shadow:0 0 0 6px #fff")}
          ${frontInfo(st, 258, 302, "#2d3891", "#3c3c3c")}`;
      },
      back(s, st) {
        return `<svg class="idc-bg" style="inset:0" width="320" height="500" viewBox="0 0 280 444" preserveAspectRatio="none" aria-hidden="true">
            <rect x="32" y="20" width="210" height="28" fill="#1a75bc"/>
            <path d="M0,378C50,334 130,312 200,310C240,309 262,311 280,314V444H0Z" fill="#2d3891"/>
            <path d="M0,390C50,340 130,326 200,330C240,329 262,331 280,334V444H0Z" fill="#1a75bc"/></svg>
          <div class="idc-terms-title" style="top:27px;color:#fff;font-size:15px">শর্তাবলি</div>
          ${termsHtml("idc-terms idc-terms-dot", "top:66px;left:26px;right:26px;--idc-accent:#2d3891")}
          ${contactRows(s, st, "top:178px;left:40px;right:26px", "#3c3c3c")}
          ${signHtml("top:262px;left:80px;right:80px", "#444")}
          <div style="position:absolute;left:232px;top:404px;width:62px;height:62px;background:#f6f6f6;border:1.5px solid #2d3891;display:flex;align-items:center;justify-content:center">
            ${s.logo_data ? `<img src="${esc(s.logo_data)}" alt="" style="width:100%;height:100%;object-fit:contain">` : markSvg("#2d3891", 34)}</div>
          <div style="position:absolute;right:100px;bottom:30px;text-align:right;color:#fff;max-width:188px">
            <b style="display:block;font-size:${brandSize(s.name, 16)}px;line-height:1.3">${esc(s.name || "")}</b>
            ${s.slogan ? `<small style="display:block;font-size:10px">${esc(s.slogan)}</small>` : ""}</div>`;
      },
    },

    // ---------- ৬. নীল ঢেউ ----------
    "blue-wave": {
      front(s, st) {
        const g = "idcbg" + (++uid);
        return `<svg class="idc-bg" style="top:0" width="320" height="284" viewBox="0 0 320 284" aria-hidden="true">
            <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#2a6bff"/><stop offset="1" stop-color="#0d3fc8"/></linearGradient></defs>
            <path d="M0 0H320V198Q160 332 0 198Z" fill="#7db4ff"/>
            <path d="M0 0H320V172Q160 288 0 172Z" fill="url(#${g})"/></svg>
          <div style="position:absolute;top:22px;left:10px;right:10px;display:flex;justify-content:center;align-items:center;gap:8px;color:#fff">
            ${markSvg("#fff", 26)}
            <b style="font-size:${brandSize(s.name, 16)}px;line-height:1.3">${esc(s.name || "")}</b></div>
          ${s.slogan ? `<div style="position:absolute;top:54px;left:0;right:0;text-align:center;color:#dbeafe;font-size:${sloganSize(s.slogan, 11)}px;white-space:nowrap">${esc(s.slogan)}</div>` : ""}
          ${photoHtml(st, "top:128px;left:94px;width:132px;height:132px;border:5px solid #2a6bff;box-shadow:0 0 0 7px #fff,0 10px 24px rgba(13,63,200,.35)")}
          ${frontInfo(st, 284, 336, "#14224a", "#2b3348")}
          <svg class="idc-bg" style="bottom:0" width="320" height="40" viewBox="0 0 320 40" aria-hidden="true">
            <path d="M0 16Q80 2 160 16T320 12V40H0Z" fill="#7db4ff"/>
            <path d="M0 26Q80 12 160 26T320 22V40H0Z" fill="#0d3fc8"/></svg>`;
      },
      back(s, st) {
        const g = "idcbg" + (++uid);
        return `<svg class="idc-bg" style="top:0" width="320" height="122" viewBox="0 0 320 122" aria-hidden="true">
            <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#2a6bff"/><stop offset="1" stop-color="#0d3fc8"/></linearGradient></defs>
            <path d="M0 0H320V96Q240 128 160 100T0 104Z" fill="#7db4ff"/>
            <path d="M0 0H320V80Q240 112 160 84T0 88Z" fill="url(#${g})"/></svg>
          <div style="position:absolute;top:26px;left:10px;right:10px;display:flex;justify-content:center;align-items:center;gap:9px;color:#fff">
            ${markSvg("#fff", 26)}
            <b style="font-size:${brandSize(s.name, 17)}px;line-height:1.3">${esc(s.name || "")}</b></div>
          <div class="idc-pill" style="top:122px;background:#e6efff;color:#0d3fc8">শর্তাবলি</div>
          ${termsHtml("idc-terms idc-terms-dot", "top:166px;left:28px;right:26px;--idc-accent:#2a6bff")}
          ${contactRows(s, st, "top:272px;left:28px;right:26px", "#2b3348")}
          ${signHtml("top:362px;left:85px;width:150px", "#14224a")}
          <svg class="idc-bg" style="bottom:0" width="320" height="40" viewBox="0 0 320 40" aria-hidden="true">
            <path d="M0 16Q80 2 160 16T320 12V40H0Z" fill="#7db4ff"/>
            <path d="M0 26Q80 12 160 26T320 22V40H0Z" fill="#0d3fc8"/></svg>
          <div class="idc-site" style="color:#fff">${esc(s.website || s.slogan || "")}</div>`;
      },
    },
  };

  function render(student, settings, templateKey) {
    const key = KEYS.includes(templateKey) ? templateKey : "green-wave";
    const s = settings || {};
    const st = student || {};
    return `<div class="idc-pair">
      <div class="idc-card idc-${key}" data-idc-side="front">${RENDER[key].front(s, st)}</div>
      <div class="idc-card idc-${key}" data-idc-side="back">${RENDER[key].back(s, st)}</div>
    </div>`;
  }

  // ছাপা: প্রতি পাশ 54×85.6mm portrait (CR80 কার্ডের মাপ)
  function print(student, settings, templateKey) {
    const w = window.open("", "_blank");
    if (!w) { alert("ছাপার জানালা খুলছে না। ব্রাউজারে পপ-আপ অনুমতি দিন।"); return; }
    const key = KEYS.includes(templateKey) ? templateKey : "green-wave";
    const s = settings || {}, st = student || {};
    const page = (side) =>
      `<div class="idc-print-page"><div class="idc-card idc-${key}">${RENDER[key][side](s, st)}</div></div>`;
    w.document.write(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8">
      <title>ID কার্ড — ${esc(st.name || "")}</title>
      <link rel="preconnect" href="https://fonts.googleapis.com">
      <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&display=swap" rel="stylesheet">
      <link href="https://fonts.maateen.me/kalpurush/font.css" rel="stylesheet">
      <link rel="stylesheet" href="${location.origin}/id-cards.css?v=3">
      <style>
        @page { size: 54mm 85.6mm; margin: 0; }
        body { margin: 0; background: #fff; }
        .idc-print-page { width: 54mm; height: 85.6mm; overflow: hidden;
          position: relative; page-break-after: always; }
        .idc-print-page .idc-card { transform: scale(0.6378);
          transform-origin: top left; margin-top: 0.65mm; box-shadow: none; }
        @media print { body { margin: 0; } }
      </style></head><body>${page("front")}${page("back")}
      <script>window.onload=function(){setTimeout(function(){window.print()},600)}<\/script>
      </body></html>`);
    w.document.close();
  }

  // PNG ডাউনলোড: সামনে ও পেছনে আলাদা ছবি (640×1000px)
  async function downloadPng(student, settings, templateKey) {
    const key = KEYS.includes(templateKey) ? templateKey : "green-wave";
    const s = settings || {}, st = student || {};
    const css = await (await fetch("/id-cards.css?v=3")).text();
    for (const side of ["front", "back"]) {
      const cardHtml =
        `<div xmlns="http://www.w3.org/1999/xhtml" class="idc-card idc-${key}" ` +
        `style="box-shadow:none">${RENDER[key][side](s, st)}</div>`;
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="500">` +
        `<style>${css.replace(/</g, "")}</style>` +
        `<foreignObject width="320" height="500">${cardHtml}</foreignObject></svg>`;
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
      try {
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
        const canvas = document.createElement("canvas");
        canvas.width = 640; canvas.height = 1000;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 640, 1000);
        ctx.drawImage(img, 0, 0, 640, 1000);
        const a = document.createElement("a");
        a.download = `id-card-${side}.png`;
        a.href = canvas.toDataURL("image/png");
        document.body.appendChild(a); a.click(); a.remove();
        await new Promise((r) => setTimeout(r, 350));
      } finally { URL.revokeObjectURL(url); }
    }
  }

  window.IDCard = { templates: TEMPLATES, render, print, downloadPng };
})();
