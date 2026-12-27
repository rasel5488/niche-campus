// পাঠাঙ্গন পেমেন্ট পেজ — প্যাকেজ বাছাই, অর্ডার তৈরি, বিকাশে টাকা পাঠানো,
// ট্রানজেকশন আইডি জমা ও অবস্থা চেক। সার্ভার অংশ api/payment.js।
// বিকাশ নম্বর config.js-এর paymentBkashNumber থেকে আসে; খালি থাকলে
// সৎ বার্তা দেখায় এবং অর্ডার নেওয়া হয় না (ভুয়া নম্বর নয়)।
// তিন পথ: নতুন কাস্টমার প্যাকেজ কেনে; আগের কাস্টমার অ্যাডমিন প্যানেল থেকে
// রিনিউ করতে পারে (পেজে এক লাইনে জানানো); লগইন ছাড়া প্রতিষ্ঠানের আইডি
// দিয়ে রিনিউ — নাম দেখিয়ে নিশ্চিত না করলে এগোনো যায় না।
// পণ্যের পছন্দ: শুধু ওয়েবসাইট / শুধু অ্যাপ / দুটোই (ডিফল্ট), দাম একই।
(function () {
  var PACKAGES = {
    small:  { name: "ছোট প্যাকেজ",   limit: "২০০ শিক্ষার্থী পর্যন্ত",   monthly: 590,  yearly: 5000 },
    medium: { name: "মাঝারি প্যাকেজ", limit: "৭০০ শিক্ষার্থী পর্যন্ত",   monthly: 890,  yearly: 8000 },
    large:  { name: "বড় প্যাকেজ",    limit: "৭০০-এর বেশি শিক্ষার্থী", monthly: 1390, yearly: 13000 }
  };
  var PRODUCTS = {
    website: "শুধু ওয়েবসাইট",
    app: "শুধু অ্যাপ",
    both: "ওয়েবসাইট ও অ্যাপ দুটোই"
  };
  var cfg = window.SITE_CONFIG || {};
  var bkashNumber = String(cfg.paymentBkashNumber || "").replace(/[\s-]/g, "");
  if (bkashNumber.indexOf("+880") === 0) bkashNumber = "0" + bkashNumber.slice(4);
  var numberReady = /^01[0-9]{9}$/.test(bkashNumber);
  var testMode = cfg.paymentTestMode === true && !numberReady;
  var orderReady = numberReady || testMode;

  function $(id) { return document.getElementById(id); }
  // মোবাইল নম্বর স্বাভাবিক করা: বাংলা সংখ্যা, +8801… / 8801… -> 01…
  function cleanNumber(v) {
    var p = String(v || "").replace(/[০-৯]/g, function (d) {
      return "০১২৩৪৫৬৭৮৯".indexOf(d);
    }).replace(/[\s-]/g, "");
    if (p.indexOf("+880") === 0) p = "0" + p.slice(4);
    else if (p.indexOf("880") === 0 && p.length === 13) p = "0" + p.slice(3);
    return p;
  }
  function bn(n) { return Number(n).toLocaleString("bn-BD"); }
  function taka(n) { return "৳" + bn(n); }

  // URL query থেকে প্যাকেজ + billing (যেমন payment.html?package=medium&billing=yearly)
  var params = new URLSearchParams(location.search);
  var selected = {
    package: PACKAGES[params.get("package")] ? params.get("package") : "medium",
    billing: params.get("billing") === "monthly" ? "monthly" : "yearly",
    product: PRODUCTS[params.get("product")] ? params.get("product") : "both"
  };
  var order = null;       // { order_id, order_code, amount }
  var renew = null;       // { code, name, type, confirmed } — আইডি দিয়ে রিনিউ
  var trxSubmitted = false;
  var pollTimer = null, pollCount = 0;

  var pkgBtns = document.querySelectorAll("[data-pay-package]");
  var billingBtns = document.querySelectorAll("[data-pay-billing]");
  var productBtns = document.querySelectorAll("[data-pay-product]");

  function expectedAmount() { return PACKAGES[selected.package][selected.billing]; }

  function renderSelection() {
    pkgBtns.forEach(function (b) {
      var on = b.getAttribute("data-pay-package") === selected.package;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    billingBtns.forEach(function (b) {
      var on = b.getAttribute("data-pay-billing") === selected.billing;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    productBtns.forEach(function (b) {
      var on = b.getAttribute("data-pay-product") === selected.product;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    var p = PACKAGES[selected.package];
    $("sum-package").textContent = p.name + " (" + p.limit + ")";
    $("sum-billing").textContent = selected.billing === "yearly" ? "বার্ষিক" : "মাসিক";
    $("sum-product").textContent = PRODUCTS[selected.product];
    $("sum-amount").textContent = taka(expectedAmount());
    try {
      history.replaceState(null, "", location.pathname +
        "?package=" + selected.package + "&billing=" + selected.billing +
        "&product=" + selected.product);
    } catch (err) {}
  }

  pkgBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      if (order) return;
      selected.package = b.getAttribute("data-pay-package");
      renderSelection();
    });
  });
  billingBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      if (order) return;
      selected.billing = b.getAttribute("data-pay-billing");
      renderSelection();
    });
  });
  productBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      if (order) return;
      selected.product = b.getAttribute("data-pay-product");
      renderSelection();
    });
  });

  // বিকাশ নম্বর: config-এ না থাকলে সৎ বার্তা, অর্ডার বন্ধ
  if (numberReady) {
    $("pay-number-preview").hidden = false;
    $("pay-number-preview-num").textContent = bkashNumber;
    $("pay-bkash-number").textContent = bkashNumber;
  } else if (testMode) {
    var notice = $("pay-notice");
    notice.innerHTML = "<strong>টেস্ট মোড চালু আছে।</strong> এখন শুধু টেস্ট অর্ডার করা যাবে — আসল টাকা পাঠাতে হবে না, টেস্ট লেনদেনের কোড দিয়ে মেলাতে হবে।";
    notice.hidden = false;
    $("pay-bkash-number").textContent = "টেস্ট মোড";
    $("pay-copy-number").disabled = true;
  } else {
    $("pay-notice").hidden = false;
    $("pay-create-btn").disabled = true;
    $("pay-lookup-btn").disabled = true;
  }

  function setBusy(btn, busy, busyText, normalText) {
    btn.disabled = busy;
    btn.textContent = busy ? busyText : normalText;
  }

  function postPayment(payload) {
    return fetch("/api/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) {
          var e = new Error(data.message_bn || "দুঃখিত, কাজটি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।");
          throw e;
        }
        return data;
      });
    });
  }

  function saveOrder() {
    try {
      sessionStorage.setItem("pa_payment_order", JSON.stringify({
        order: order, package: selected.package, billing: selected.billing,
        product: selected.product, renew: renew,
        trxSubmitted: trxSubmitted
      }));
    } catch (err) {}
  }

  function createBtnText() {
    return renew && renew.confirmed ? "রিনিউ অর্ডার তৈরি করুন" : "অর্ডার তৈরি করুন";
  }

  function lockSelection(lock) {
    pkgBtns.forEach(function (b) { b.disabled = lock; });
    billingBtns.forEach(function (b) { b.disabled = lock; });
    productBtns.forEach(function (b) { b.disabled = lock; });
    ["pay-contact", "pay-phone"].forEach(function (id) { $(id).disabled = lock; });
    // রিনিউ নিশ্চিত হলে প্রতিষ্ঠানের নাম যাচাই করা নামই থাকে, হাতে বদলানো যায় না
    $("pay-institution").disabled = lock || !!(renew && renew.confirmed);
    $("pay-renew-code").disabled = lock;
    $("pay-lookup-btn").disabled = lock || !orderReady;
    $("pay-renew-yes").disabled = lock;
    $("pay-renew-no").disabled = lock;
    $("pay-renew-cancel").disabled = lock;
    $("pay-create-btn").disabled = lock || !orderReady;
    $("pay-lock-note").hidden = !lock;
  }

  function typeLabel(type) {
    if (type === "school") return "স্কুল";
    if (type === "madrasa") return "মাদ্রাসা";
    return type || "";
  }
  function renewMeta(r) {
    var parts = ["আইডি: " + r.code];
    if (typeLabel(r.type)) parts.push(typeLabel(r.type));
    return parts.join(" · ");
  }

  function showOrderSteps() {
    $("pay-step2").hidden = false;
    $("pay-step3").hidden = false;
    if (renew && renew.confirmed) {
      $("pay-step2-renew").hidden = false;
      $("pay-step2-renew-name").textContent = renew.name;
      $("pay-step2-renew-meta").textContent = renewMeta(renew);
    } else {
      $("pay-step2-renew").hidden = true;
    }
    $("pay-order-code").textContent = order.order_code || "—";
    $("pay-amount").textContent = taka(order.amount);
    $("pay-amount-inline").textContent = taka(order.amount);
  }

  // লগইন ছাড়া রিনিউ: আইডি -> নাম দেখা -> নাম মিলিয়ে নিশ্চিত করা।
  // নিশ্চিত না হলে (বা আইডি ভুল হলে) রিনিউ অর্ডার তৈরি করা যায় না।
  function renewMsg(text, isErr) {
    var m = $("pay-renew-msg");
    m.textContent = text || "";
    m.className = "lead-msg" + (isErr ? " err" : "");
  }
  function clearRenew(clearCode) {
    var prevName = renew ? renew.name : "";
    var wasRenewUi = !!(renew && renew.confirmed) ||
      $("pay-step1-title").textContent === "রিনিউয়ের তথ্য দিন" ||
      (!!prevName && $("pay-institution").value === prevName && $("pay-institution").disabled);
    renew = null;
    if (clearCode) $("pay-renew-code").value = "";
    $("pay-renew-confirm").hidden = true;
    $("pay-renew-done").hidden = true;
    $("pay-renew-cancel-wrap").hidden = true;
    if (wasRenewUi) {
      if ($("pay-institution").value === prevName) $("pay-institution").value = "";
      $("pay-institution").disabled = !!order;
      $("pay-step1-title").textContent = "আপনার তথ্য দিন";
      if (!order) $("pay-create-btn").textContent = createBtnText();
    }
  }

  $("pay-renew-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!orderReady || order) return;
    var code = $("pay-renew-code").value.trim().toUpperCase();
    $("pay-renew-code").value = code;
    if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(code)) {
      clearRenew(false);
      $("pay-renew-cancel-wrap").hidden = false;
      renewMsg("প্রতিষ্ঠানের আইডি ঠিকমতো লিখুন — যেমন: PA-1001। নাম না মিললে রিনিউ এগোনো যাবে না।", true);
      return;
    }
    renewMsg("");
    var btn = $("pay-lookup-btn");
    setBusy(btn, true, "নাম খোঁজা হচ্ছে…", "প্রতিষ্ঠানের নাম দেখুন");
    postPayment({ action: "lookup", code: code }).then(function (data) {
      setBusy(btn, false, "", "প্রতিষ্ঠানের নাম দেখুন");
      $("pay-renew-cancel-wrap").hidden = false;
      if (!data.found || !data.institution_name) {
        clearRenew(false);
        $("pay-renew-cancel-wrap").hidden = false;
        renewMsg(data.message_bn ||
          "এই আইডিতে কোনো প্রতিষ্ঠান পাওয়া যায়নি। আইডিটি ঠিক আছে কিনা দেখে আবার চেষ্টা করুন — নাম না মিললে রিনিউ এগোনো যাবে না।", true);
        return;
      }
      renew = {
        code: data.public_code || code,
        name: data.institution_name,
        type: data.institution_type || "",
        confirmed: false
      };
      $("pay-renew-name").textContent = renew.name;
      $("pay-renew-meta").textContent = renewMeta(renew);
      $("pay-renew-done").hidden = true;
      $("pay-renew-confirm").hidden = false;
      var box = $("pay-renew-confirm");
      if (box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "center" });
    }).catch(function (err) {
      setBusy(btn, false, "", "প্রতিষ্ঠানের নাম দেখুন");
      clearRenew(false);
      $("pay-renew-cancel-wrap").hidden = false;
      renewMsg(err.message, true);
    });
  });

  $("pay-renew-yes").addEventListener("click", function () {
    if (!renew || order) return;
    renew.confirmed = true;
    $("pay-renew-confirm").hidden = true;
    renewMsg("");
    var done = $("pay-renew-done");
    done.textContent = "রিনিউ হবে এই প্রতিষ্ঠানের জন্য: " + renew.name +
      " (" + renewMeta(renew) + ")। নিচে যোগাযোগের নাম ও মোবাইল নম্বর দিয়ে রিনিউ অর্ডার তৈরি করুন।";
    done.hidden = false;
    $("pay-institution").value = renew.name;
    $("pay-institution").disabled = true;
    $("pay-step1-title").textContent = "রিনিউয়ের তথ্য দিন";
    $("pay-create-btn").textContent = createBtnText();
    var contact = $("pay-contact");
    if (contact.scrollIntoView) contact.scrollIntoView({ behavior: "smooth", block: "center" });
    if (contact.focus) contact.focus();
  });

  $("pay-renew-no").addEventListener("click", function () {
    if (order) return;
    clearRenew(false);
    $("pay-renew-cancel-wrap").hidden = false;
    renewMsg("ঠিক আছে, কোনো অর্ডার তৈরি হয়নি। আইডি ঠিক করে আবার প্রতিষ্ঠানের নাম দেখুন, অথবা নিচের লিংকে রিনিউ বাতিল করে নতুন প্রতিষ্ঠান হিসেবে এগোন।", true);
    var codeInput = $("pay-renew-code");
    if (codeInput.focus) codeInput.focus();
    if (codeInput.select) codeInput.select();
  });

  $("pay-renew-cancel").addEventListener("click", function () {
    if (order) return;
    clearRenew(true);
    renewMsg("");
  });

  // নিশ্চিত করার পর আইডি বদলালে আগের নিশ্চিতকরণ বাতিল — নতুন নাম আবার মেলাতে হবে
  $("pay-renew-code").addEventListener("input", function () {
    if (!renew || order) return;
    if (this.value.trim().toUpperCase() === renew.code) return;
    clearRenew(false);
    $("pay-renew-cancel-wrap").hidden = false;
    renewMsg("আইডি বদলেছে — নতুন আইডির প্রতিষ্ঠানের নাম আবার দেখে মিলিয়ে নিশ্চিত করুন।", true);
  });

  // ধাপ ১: তথ্য দিয়ে অর্ডার তৈরি
  $("pay-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!orderReady || order) return;
    var msg0 = $("pay-form-msg");
    var codeVal = $("pay-renew-code").value.trim().toUpperCase();
    if (codeVal && !(renew && renew.confirmed && renew.code === codeVal)) {
      // আইডি বসানো আছে কিন্তু নাম মিলিয়ে নিশ্চিত করা হয়নি — এগোনো যাবে না
      msg0.textContent = "রিনিউ করতে হলে আগে প্রতিষ্ঠানের আইডি দিয়ে নাম দেখে মিলিয়ে নিশ্চিত করুন। নাম না মিললে অর্ডার তৈরি করা যাবে না।";
      msg0.className = "lead-msg err";
      renewMsg("আগে এই আইডির প্রতিষ্ঠানের নাম দেখে মিলিয়ে নিশ্চিত করুন — নাম না মিললে রিনিউ এগোনো যাবে না।", true);
      var card = $("pay-renew-card");
      if (card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    var institution = renew && renew.confirmed ? renew.name : $("pay-institution").value.trim();
    var contact = $("pay-contact").value.trim();
    var phone = $("pay-phone").value.replace(/[\s-]/g, "");
    if (phone.indexOf("+880") === 0) phone = "0" + phone.slice(4);
    var msg = $("pay-form-msg");
    if (!institution || !contact || !/^01[0-9]{9}$/.test(phone)) {
      msg.textContent = "অনুগ্রহ করে প্রতিষ্ঠানের নাম, যোগাযোগের নাম ও সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।";
      msg.className = "lead-msg err";
      return;
    }
    msg.textContent = "";
    msg.className = "lead-msg";
    var btn = $("pay-create-btn");
    setBusy(btn, true, "অর্ডার তৈরি হচ্ছে…", createBtnText());
    postPayment({
      action: "create", institution: institution, contact: contact, phone: phone,
      package: selected.package, billing: selected.billing,
      product: selected.product,
      institution_code: renew && renew.confirmed ? renew.code : null
    }).then(function (data) {
      order = {
        order_id: data.order_id,
        order_code: data.order_code || "",
        amount: data.amount != null ? Number(data.amount) : expectedAmount()
      };
      trxSubmitted = false;
      saveOrder();
      lockSelection(true);
      showOrderSteps();
      setBusy(btn, false, "", renew && renew.confirmed ? "রিনিউ অর্ডার তৈরি হয়েছে" : "অর্ডার তৈরি হয়েছে");
      var step2 = $("pay-step2");
      if (step2.scrollIntoView) step2.scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (err) {
      msg.textContent = err.message;
      msg.className = "lead-msg err";
      setBusy(btn, false, "", createBtnText());
    });
  });

  // কপি বোতাম (নম্বর ও পরিমাণ)
  function copyText(text, btn) {
    function done() {
      var old = btn.textContent;
      btn.textContent = "কপি হয়েছে";
      setTimeout(function () { btn.textContent = old; }, 1800);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (err) {}
      ta.remove();
    }
  }
  $("pay-copy-number").addEventListener("click", function () { copyText(bkashNumber, this); });
  $("pay-copy-amount").addEventListener("click", function () {
    if (order) copyText(String(order.amount), this);
  });

  // অবস্থা দেখানো: মিলেছে / অপেক্ষা / মেলেনি — ভুয়া সফল নয়
  var SUCCESS = ["paid", "matched", "success", "successful", "verified", "confirmed", "completed", "approved"];
  // অপেক্ষার অবস্থা যেমন: pending, waiting, submitted, checking, awaiting_sms
  var FAILED = ["amount_mismatch", "sender_mismatch", "mismatch", "failed", "rejected", "invalid", "expired", "cancelled", "canceled", "duplicate"];
  // অজানা অবস্থায় সফল/ব্যর্থ কোনোটাই দাবি না করে সার্ভারের বার্তা + আবার চেকের সুযোগ রাখা হয়।

  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function startPoll() {
    stopPoll();
    pollCount = 0;
    pollTimer = setInterval(function () {
      pollCount++;
      if (pollCount > 15 || !order) { stopPoll(); return; }
      checkStatus(true);
    }, 20000);
  }

  function showStatus(status, messageBn) {
    var s = String(status || "").toLowerCase();
    var box = $("pay-status"), title = $("pay-status-title"), text = $("pay-status-text");
    box.hidden = false;
    $("pay-recheck").hidden = true;
    $("pay-support").hidden = true;
    if (SUCCESS.indexOf(s) >= 0) {
      stopPoll();
      box.className = "pay-status ok";
      title.textContent = "পেমেন্ট সফল হয়েছে";
      text.textContent = messageBn ||
        "ধন্যবাদ! আপনার পেমেন্ট মিলে গেছে। আমরা শীঘ্রই ফোন করে আপনার প্রতিষ্ঠানের সিস্টেম চালু করার ব্যবস্থা করব। অর্ডার নম্বরটি নিজের কাছে রেখে দিন।";
      $("pay-trx-btn").disabled = true;
      $("pay-trx").disabled = true;
      $("pay-sender").disabled = true;
    } else if (FAILED.indexOf(s) < 0) {
      // অপেক্ষা বা অজানা অবস্থা
      box.className = "pay-status wait";
      title.textContent = "যাচাই চলছে";
      text.textContent = messageBn ||
        "আপনার ট্রানজেকশন আইডি পেয়েছি, কিন্তু বিকাশের SMS-এর সঙ্গে এখনো মেলেনি। কিছুক্ষণ অপেক্ষা করুন — সাধারণত অল্প সময়েই মিলে যায়। তারপর নিচের বোতামে আবার চেক করুন।";
      $("pay-recheck").hidden = false;
      startPoll();
    } else {
      stopPoll();
      box.className = "pay-status err";
      title.textContent = "পেমেন্ট মেলেনি";
      text.textContent = messageBn ||
        "দুঃখিত, এই নম্বর ও ট্রানজেকশন আইডির সঙ্গে পেমেন্ট মেলানো যায়নি — পাঠানো নম্বর, পরিমাণ বা আইডিতে ভুল থাকতে পারে। ঠিক করে আবার জমা দিন, অথবা সাপোর্টে যোগাযোগ করুন। টাকা পাঠিয়ে থাকলে অর্ডার নম্বর, পাঠানো নম্বর ও ট্রানজেকশন আইডি জানালে আমরা যাচাই করে দেব।";
      $("pay-support").hidden = false;
    }
  }

  function checkStatus(silent) {
    if (!order) return;
    var btn = $("pay-recheck");
    if (!silent) setBusy(btn, true, "চেক করা হচ্ছে…", "আবার চেক করুন");
    postPayment({ action: "status", order_id: order.order_id })
      .then(function (data) {
        if (!silent) setBusy(btn, false, "", "আবার চেক করুন");
        showStatus(data.status, data.message_bn);
      })
      .catch(function () {
        if (!silent) setBusy(btn, false, "", "আবার চেক করুন");
        if (!silent) {
          // অবস্থা জানা যায়নি — সফল/ব্যর্থ কোনোটাই দাবি না করে আবার চেকের সুযোগ
          var box = $("pay-status");
          box.hidden = false;
          box.className = "pay-status wait";
          $("pay-status-title").textContent = "অবস্থা জানা যায়নি";
          $("pay-status-text").textContent =
            "এই মুহূর্তে অর্ডারের অবস্থা জানা যাচ্ছে না। কিছুক্ষণ পরে আবার চেক করুন। টাকা পাঠিয়ে থাকলে চিন্তা নেই — অর্ডার নম্বর ও ট্রানজেকশন আইডি নিজের কাছে রাখুন।";
          $("pay-recheck").hidden = false;
        }
      });
  }
  $("pay-recheck").addEventListener("click", function () { checkStatus(false); });

  // ধাপ ৩: ট্রানজেকশন আইডি জমা
  $("pay-trx-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!order) return;
    var sender = cleanNumber($("pay-sender").value);
    var trx = $("pay-trx").value.replace(/\s/g, "").toUpperCase();
    var msg = $("pay-trx-msg");
    if (!/^01[0-9]{9}$/.test(sender)) {
      msg.textContent = "যে নম্বর থেকে টাকা পাঠিয়েছেন সেই সঠিক মোবাইল নম্বর দিন — 01 দিয়ে শুরু, ১১ সংখ্যা।";
      msg.className = "lead-msg err";
      return;
    }
    if (!/^[A-Z0-9]{6,20}$/.test(trx)) {
      msg.textContent = "ট্রানজেকশন আইডি ঠিকমতো লিখুন — বিকাশের SMS-এ থাকা আইডিটি হুবহু বসান।";
      msg.className = "lead-msg err";
      return;
    }
    msg.textContent = "";
    msg.className = "lead-msg";
    var btn = $("pay-trx-btn");
    setBusy(btn, true, "জমা দেওয়া হচ্ছে…", "নম্বর ও ট্রানজেকশন আইডি জমা দিন");
    postPayment({ action: "submit_trx", order_id: order.order_id, trx_id: trx, sender_number: sender })
      .then(function (data) {
        trxSubmitted = true;
        saveOrder();
        setBusy(btn, false, "", "নম্বর ও ট্রানজেকশন আইডি জমা দিন");
        showStatus(data.status, data.message_bn);
      })
      .catch(function (err) {
        msg.textContent = err.message;
        msg.className = "lead-msg err";
        setBusy(btn, false, "", "নম্বর ও ট্রানজেকশন আইডি জমা দিন");
      });
  });

  // নতুন অর্ডার শুরু (প্যাকেজ বদলাতে চাইলে)
  $("pay-reset").addEventListener("click", function () {
    stopPoll();
    order = null;
    trxSubmitted = false;
    clearRenew(true);
    renewMsg("");
    try { sessionStorage.removeItem("pa_payment_order"); } catch (err) {}
    lockSelection(false);
    $("pay-step2").hidden = true;
    $("pay-step3").hidden = true;
    $("pay-status").hidden = true;
    $("pay-trx").value = "";
    $("pay-trx").disabled = false;
    $("pay-sender").value = "";
    $("pay-sender").disabled = false;
    $("pay-trx-btn").disabled = false;
    $("pay-create-btn").textContent = createBtnText();
    $("pay-step2-renew").hidden = true;
    renderSelection();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  renderSelection();

  // পেজ রিফ্রেশ হলেও আগের অর্ডার ফিরিয়ে আনা (একই ব্রাউজার সেশনে)
  try {
    var saved = JSON.parse(sessionStorage.getItem("pa_payment_order") || "null");
    if (saved && saved.order && saved.order.order_id != null && numberReady) {
      if (PACKAGES[saved.package]) selected.package = saved.package;
      if (saved.billing === "monthly" || saved.billing === "yearly") selected.billing = saved.billing;
      if (PRODUCTS[saved.product]) selected.product = saved.product;
      if (saved.renew && saved.renew.confirmed && saved.renew.code && saved.renew.name) {
        renew = saved.renew;
        $("pay-renew-code").value = renew.code;
        $("pay-institution").value = renew.name;
        $("pay-step1-title").textContent = "রিনিউয়ের তথ্য দিন";
        var doneBox = $("pay-renew-done");
        doneBox.textContent = "রিনিউ হচ্ছে এই প্রতিষ্ঠানের জন্য: " + renew.name +
          " (" + renewMeta(renew) + ")।";
        doneBox.hidden = false;
        $("pay-renew-cancel-wrap").hidden = false;
      }
      order = saved.order;
      trxSubmitted = !!saved.trxSubmitted;
      renderSelection();
      lockSelection(true);
      $("pay-create-btn").textContent = renew && renew.confirmed ? "রিনিউ অর্ডার তৈরি হয়েছে" : "অর্ডার তৈরি হয়েছে";
      showOrderSteps();
      if (trxSubmitted) {
        showStatus("pending", "");
        checkStatus(true);
      }
    }
  } catch (err) {}
})();
