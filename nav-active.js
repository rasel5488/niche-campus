// Header-এ সক্রিয় ট্যাবের mark: যে page/section-এ আছেন সেটাই highlighted থাকবে।
(function () {
  var nav = document.getElementById("main-nav");
  if (!nav) return;
  var links = Array.prototype.slice.call(nav.querySelectorAll("a[href]"));

  function setActive(href) {
    links.forEach(function (a) {
      var on = a.getAttribute("href") === href;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  var path = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";

  // Homepage ছাড়া অন্য page: নির্দিষ্ট ট্যাব mark হবে
  if (path !== "/" && path !== "/index") {
    if (path === "/pricing" || path === "/payment") setActive("/pricing");
    else if (path.indexOf("/feature-") === 0) setActive("/#features");
    else if (path === "/login") setActive("/login");
    else if (path === "/registration") setActive("/registration");
    else setActive("/"); // স্কুল / মাদ্রাসা / আইডি কার্ড — হোমের প্রোডাক্ট অংশ
    return;
  }

  // Homepage: scroll অনুযায়ী section বদলালে mark-ও বদলাবে
  var sections = ["features", "how", "contact"]
    .map(function (id) { return document.getElementById(id); })
    .filter(Boolean);

  function update() {
    var y = window.scrollY + 160; // header-এর নিচের সীমা
    var current = "/";
    sections.forEach(function (sec) {
      var top = sec.getBoundingClientRect().top + window.scrollY;
      if (y >= top) current = "/#" + sec.id;
    });
    // পেজের একদম নিচে গেলে যোগাযোগই সক্রিয়
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = "/#contact";
    }
    setActive(current);
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; update(); });
  }, { passive: true });
  window.addEventListener("resize", update);
  window.addEventListener("hashchange", function () {
    if (location.hash) setActive("/" + location.hash);
    setTimeout(update, 350);
  });
  links.forEach(function (a) {
    a.addEventListener("click", function () {
      var href = a.getAttribute("href");
      if (href.indexOf("/#") === 0 || href === "/") setActive(href);
    });
  });
  if (location.hash) setActive("/" + location.hash);
  update();
})();
