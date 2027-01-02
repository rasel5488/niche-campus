/* পাঠাঙ্গন affiliate panel (step90) */
(function () {
  "use strict";
  var BN = "০১২৩৪৫৬৭৮৯";
  function bn(n) { return String(n == null ? 0 : n).replace(/\d/g, function (d) { return BN[Number(d)]; }); }
  function taka(n) { return "৳" + bn(Number(n || 0).toLocaleString("en-IN")); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function token() { try { return localStorage.getItem("pa_aff_token") || ""; } catch (e) { return ""; } }
  function setToken(t) { try { t ? localStorage.setItem("pa_aff_token", t) : localStorage.removeItem("pa_aff_token"); } catch (e) {} }
  function api(payload) {
    return fetch("/api/affiliate", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return null; }); });
  }
  var $ = function (id) { return document.getElementById(id); };
  var statusBn = { pending: "অপেক্ষমাণ", approved: "অনুমোদিত", paid: "পাঠানো হয়েছে",
    rejected: "বাতিল", requested: "আবেদন করা হয়েছে", live: "চালু", payment_pending: "পেমেন্ট বাকি" };
  function table(rows, cols, empty) {
    if (!rows || !rows.length) return '<p class="muted">' + empty + "</p>";
    return "<table><tr>" + cols.map(function (c) { return "<th>" + c[0] + "</th>"; }).join("") +
      "</tr>" + rows.map(function (r) {
        return "<tr>" + cols.map(function (c) { return "<td>" + c[1](r) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</table>";
  }
  function dateBn(d) { return d ? new Date(d).toLocaleDateString("bn-BD") : ""; }

  function showPanel(d) {
    $("auth").classList.add("hidden"); $("panel").classList.remove("hidden");
    $("hello").textContent = "আসসালামু আলাইকুম, " + (d.name || "");
    $("ref-link").value = d.link || "";
    $("bkash").value = d.bkash_number || "";
    var stats = [
      ["মোট প্রতিষ্ঠান", bn(d.institutions_count) + "টি"],
      ["এই মাসের কমিশন (১০%)", taka(d.this_month)],
      ["মোট আয়", taka(d.total_earned)],
      ["পাওনা", taka(d.pending)],
      ["পাঠানো হয়েছে", taka(d.paid)]];
    $("stats").innerHTML = stats.map(function (s) {
      return '<div class="stat"><span>' + s[0] + "</span><strong>" + s[1] + "</strong></div>";
    }).join("");
    $("institutions").innerHTML = table(d.institutions, [
      ["প্রতিষ্ঠান", function (r) { return esc(r.name); }],
      ["অবস্থা", function (r) { return esc(statusBn[r.activation_status] || r.activation_status || ""); }],
      ["মোট কমিশন", function (r) { return taka(r.commission); }]],
      "এখনো কোনো প্রতিষ্ঠান আসেনি। আপনার লিংকটি শেয়ার করুন।");
    $("commissions").innerHTML = table(d.commissions, [
      ["তারিখ", function (r) { return dateBn(r.created_at); }],
      ["প্রতিষ্ঠান", function (r) { return esc(r.institution_name); }],
      ["পেমেন্ট", function (r) { return taka(r.payment_amount); }],
      ["কমিশন (১০%)", function (r) { return taka(r.amount); }],
      ["অবস্থা", function (r) { return esc(statusBn[r.status] || r.status); }]],
      "এখনো কমিশন জমা হয়নি।");
    $("payouts").innerHTML = table(d.payouts, [
      ["তারিখ", function (r) { return dateBn(r.requested_at); }],
      ["পরিমাণ", function (r) { return taka(r.amount); }],
      ["bKash", function (r) { return esc(r.bkash_number); }],
      ["অবস্থা", function (r) { return esc(statusBn[r.status] || r.status); }]],
      "এখনো উত্তোলনের আবেদন করেননি।");
  }
  function load() {
    if (!token()) return;
    api({ action: "dashboard", token: token() }).then(function (d) {
      if (d && d.ok) showPanel(d); else setToken("");
    }).catch(function () {});
  }
  function formData(form) {
    var o = {}; new FormData(form).forEach(function (v, k) { o[k] = String(v).trim(); }); return o;
  }
  $("tab-signup").onclick = function () {
    $("signup-form").classList.remove("hidden"); $("login-form").classList.add("hidden");
    $("tab-signup").className = "btn green"; $("tab-login").className = "btn plain"; };
  $("tab-login").onclick = function () {
    $("login-form").classList.remove("hidden"); $("signup-form").classList.add("hidden");
    $("tab-login").className = "btn green"; $("tab-signup").className = "btn plain"; };
  $("signup-form").addEventListener("submit", function (e) {
    e.preventDefault(); var d = formData(e.target); d.action = "signup";
    $("signup-msg").textContent = "অ্যাকাউন্ট খোলা হচ্ছে…";
    api(d).then(function (out) {
      if (out && out.ok) { setToken(out.token); load(); }
      else $("signup-msg").textContent = (out && out.error) || "হয়নি, আবার চেষ্টা করুন।";
    }).catch(function () { $("signup-msg").textContent = "ইন্টারনেট সংযোগে সমস্যা।"; });
  });
  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault(); var d = formData(e.target); d.action = "login";
    $("login-msg").textContent = "লগইন হচ্ছে…";
    api(d).then(function (out) {
      if (out && out.ok) { setToken(out.token); load(); }
      else $("login-msg").textContent = (out && out.error) || "হয়নি, আবার চেষ্টা করুন।";
    }).catch(function () { $("login-msg").textContent = "ইন্টারনেট সংযোগে সমস্যা।"; });
  });
  $("copy-btn").onclick = function () {
    var v = $("ref-link").value;
    function done() { $("copy-msg").textContent = "লিংক কপি হয়েছে।"; }
    if (navigator.clipboard) navigator.clipboard.writeText(v).then(done, function () {
      $("ref-link").select(); document.execCommand("copy"); done(); });
    else { $("ref-link").select(); document.execCommand("copy"); done(); }
  };
  $("logout-btn").onclick = function () { setToken(""); location.reload(); };
  $("bkash-btn").onclick = function () {
    api({ action: "update_bkash", token: token(), bkash_number: $("bkash").value })
      .then(function (d) { $("withdraw-msg").textContent =
        d && d.ok ? "bKash নম্বর সেভ হয়েছে।" : ((d && d.error) || "সেভ হয়নি।");
        $("withdraw-msg").className = "msg" + (d && d.ok ? " ok" : ""); });
  };
  $("withdraw-btn").onclick = function () {
    if (!confirm("পাওনা পুরো টাকা bKash-এ উত্তোলনের আবেদন করবেন?")) return;
    api({ action: "withdraw", token: token() }).then(function (d) {
      $("withdraw-msg").textContent = d && d.ok ? d.message : ((d && d.error) || "হয়নি।");
      $("withdraw-msg").className = "msg" + (d && d.ok ? " ok" : "");
      if (d && d.ok) load();
    });
  };
  load();
})();
