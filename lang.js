/* পাঠাঙ্গন ভাষা সুইচ: বাংলা (ডিফল্ট) / English
   অভিধান lang-dict.js-এ (window.PATHANGON_EN)। পছন্দ localStorage-এ থাকে।
   English বেছে নিলে পেজের লেখা অভিধান ধরে বদলে যায়; JS দিয়ে পরে
   তৈরি লেখাও MutationObserver দিয়ে বদলায়। বাংলা ফেরত গেলে reload। */
(function () {
  "use strict";
  var KEY = "pathangon-lang";
  var lang = "bn";
  try { lang = localStorage.getItem(KEY) === "en" ? "en" : "bn"; } catch (e) {}
  var DICT = window.PATHANGON_EN || {};
  var keys = Object.keys(DICT).sort(function (a, b) { return b.length - a.length; });
  var BN_DIGITS = "০১২৩৪৫৬৭৮৯";

  function digits(s) {
    return s.replace(/[০-৯]/g, function (d) { return String(BN_DIGITS.indexOf(d)); });
  }
  function hasBn(s) { return /[\u0980-\u09FF]/.test(s); }

  var cache = {};
  function translateText(s) {
    if (!s || !hasBn(s)) return s;
    if (cache[s] !== undefined) return cache[s];
    var result = translateUncached(s);
    cache[s] = result;
    return result;
  }
  function translateUncached(s) {
    var trimmed = s.trim();
    if (DICT[trimmed]) {
      return s.replace(trimmed, DICT[trimmed]);
    }
    var out = s;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.length >= 2 && out.indexOf(k) !== -1) {
        out = out.split(k).join(DICT[k]);
        if (!hasBn(out)) break;
      }
    }
    return digits(out);
  }

  var ATTRS = ["placeholder", "title", "aria-label", "alt"];
  var applying = false;

  function apply(root) {
    if (lang !== "en" || applying) return;
    applying = true;
    try {
      var walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: function (n) {
          var p = n.parentNode;
          if (!p) return NodeFilter.FILTER_REJECT;
          var tag = p.nodeName;
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA") return NodeFilter.FILTER_REJECT;
          if (p.closest && p.closest("[data-lang-switch]")) return NodeFilter.FILTER_REJECT;
          return hasBn(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        }
      });
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(function (n) {
        var t = translateText(n.nodeValue);
        if (t !== n.nodeValue) n.nodeValue = t;
      });
      var els = (root || document).querySelectorAll("[placeholder],[title],[aria-label],[alt],input[type=submit],input[type=button]");
      els.forEach(function (el) {
        ATTRS.forEach(function (a) {
          var v = el.getAttribute && el.getAttribute(a);
          if (v && hasBn(v)) el.setAttribute(a, translateText(v));
        });
        if ((el.type === "submit" || el.type === "button") && el.value && hasBn(el.value)) {
          el.value = translateText(el.value);
        }
      });
      if (document.title && hasBn(document.title)) document.title = translateText(document.title);
    } finally {
      applying = false;
    }
  }

  function setLang(next) {
    try { localStorage.setItem(KEY, next); } catch (e) {}
    location.reload();
  }

  function buildSwitch() {
    var existing = document.querySelector("[data-lang-switch]");
    if (existing) {
      existing.querySelectorAll("button[data-lang]").forEach(function (b) {
        var active = lang === b.getAttribute("data-lang");
        b.setAttribute("aria-pressed", active ? "true" : "false");
        b.style.fontWeight = active ? "700" : "500";
        b.style.background = active ? "#04543f" : "transparent";
        b.style.color = active ? "#fff" : "#12314e";
        b.addEventListener("click", function () {
          if (lang !== b.getAttribute("data-lang")) setLang(b.getAttribute("data-lang"));
        });
      });
      return;
    }
    var wrap = document.createElement("div");
    wrap.setAttribute("data-lang-switch", "");
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Language / ভাষা");
    wrap.style.cssText =
      "display:inline-flex;align-items:center;gap:2px;background:#e9eff6;border:1px solid #cfdce8;" +
      "border-radius:999px;padding:3px;font-family:'Hind Siliguri',sans-serif;font-size:14px;line-height:1;" +
      "flex:none;z-index:1200";
    [["bn", "BN"], ["en", "EN"]].forEach(function (pair) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = pair[1];
      var active = lang === pair[0];
      b.setAttribute("aria-pressed", active ? "true" : "false");
      b.style.cssText =
        "border:0;cursor:pointer;border-radius:999px;padding:6px 0;width:42px;text-align:center;font:inherit;font-weight:" +
        (active ? "700" : "500") + ";background:" + (active ? "#04543f" : "transparent") +
        ";color:" + (active ? "#fff" : "#12314e");
      b.addEventListener("click", function () {
        if (lang !== pair[0]) setLang(pair[0]);
      });
      wrap.appendChild(b);
    });
    var demoBar = document.getElementById("pa-demo-bar");
    if (demoBar) { demoBar.appendChild(wrap); return; }
    var header = document.querySelector("header");
    if (header) {
      var nav = header.querySelector("nav");
      if (nav && nav.parentNode) {
        nav.parentNode.insertBefore(wrap, nav.nextSibling);
      } else {
        header.appendChild(wrap);
      }
    } else {
      wrap.style.position = "fixed";
      wrap.style.top = "12px";
      wrap.style.right = "12px";
      wrap.style.boxShadow = "0 4px 16px rgba(0,0,0,.18)";
      document.body.appendChild(wrap);
    }
  }

  function init() {
    document.documentElement.lang = lang === "en" ? "en" : "bn";
    buildSwitch();
    if (lang === "en") {
      apply(document.body);
      var timer = null;
      var obs = new MutationObserver(function () {
        if (applying) return;
        clearTimeout(timer);
        timer = setTimeout(function () { apply(document.body); }, 60);
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
  window.PathAngonLang = { current: lang, apply: apply, buildSwitch: buildSwitch };
})();
