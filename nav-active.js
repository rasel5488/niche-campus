// Header active mark — stable: click করলে শুধু সেটাই mark, scroll-এ flicker নয়।
(function () {
  var nav = document.getElementById("main-nav");
  if (!nav) return;
  var links = Array.prototype.slice.call(nav.querySelectorAll("a[href]"));
  var currentHref = null;

  function setActive(href) {
    if (href === currentHref) return; // একই থাকলে কিছুই নড়বে না
    currentHref = href;
    links.forEach(function (a) {
      var on = a.getAttribute("href") === href;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  var path = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  if (path !== "/" && path !== "/index") {
    if (path === "/pricing" || path === "/payment") setActive("/pricing");
    else if (path.indexOf("/feature-") === 0) setActive("/#features");
    else if (path === "/login") setActive("/login");
    else if (path === "/registration") setActive("/registration");
    else setActive("/");
    return;
  }

  var sections = ["features", "how", "contact"]
    .map(function (id) { return document.getElementById(id); })
    .filter(Boolean);

  function sectionHref() {
    var y = window.scrollY + 160;
    var cur = "/";
    sections.forEach(function (sec) {
      if (y >= sec.getBoundingClientRect().top + window.scrollY) cur = "/#" + sec.id;
    });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = "/#contact";
    return cur;
  }

  // Click-এর পর smooth-scroll চলাকালীন lock: মাঝের section পেরোলেও mark বদলাবে না
  var lockHref = null, lockTimer = null;
  function lock(href) {
    lockHref = href;
    setActive(href);
    clearTimeout(lockTimer);
    lockTimer = setTimeout(function () { lockHref = null; }, 1600);
  }
  // User নিজে wheel/touch করলে lock ছাড়বে
  ["wheel", "touchstart"].forEach(function (ev) {
    window.addEventListener(ev, function () { lockHref = null; clearTimeout(lockTimer); }, { passive: true });
  });

  var pending = null, pendingTimer = null;
  function update() {
    if (lockHref) {
      if (sectionHref() === lockHref) { lockHref = null; clearTimeout(lockTimer); }
      return;
    }
    var next = sectionHref();
    if (next === currentHref) { pending = null; return; }
    // সীমানায় flicker রোধ: নতুন section-এ স্থির হলেই বদলাবে
    if (pending !== next) {
      pending = next;
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(function () {
        if (!lockHref && sectionHref() === pending) setActive(pending);
        pending = null;
      }, 140);
    }
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; update(); });
  }, { passive: true });
  window.addEventListener("hashchange", function () {
    if (location.hash) lock("/" + location.hash);
  });
  links.forEach(function (a) {
    a.addEventListener("click", function () {
      var href = a.getAttribute("href");
      if (href.indexOf("/#") === 0 || href === "/") lock(href);
    });
  });
  if (location.hash) lock("/" + location.hash);
  else setActive(sectionHref());
})();
