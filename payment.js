// পাঠাঙ্গন পেমেন্ট পেজ — প্যাকেজ বাছাই, অর্ডার তৈরি, তারপর পেমেন্ট
// উইন্ডো (modal): বিকাশ/নগদ/রকেট বেছে টাকা পাঠানো, TrxID জমা,
// প্রসেসিং, সফল/ব্যর্থ কারণসহ। সার্ভার অংশ api/payment.js।
// মাধ্যমের নম্বর config.js থেকে আসে; কোনো নম্বর না থাকলে টেস্ট মোড
// ছাড়া অর্ডার নেওয়া হয় না, আর যে মাধ্যমের নম্বর নেই সেটায়
// "শীঘ্রই আসছে" বার্তা দেখায় (ভুয়া নম্বর নয়)।
// তিন পথ: নতুন কাস্টমার প্যাকেজ কেনে; আগের কাস্টমার অ্যাডমিন প্যানেল থেকে
// রিনিউ করতে পারে (পেজে এক লাইনে জানানো); লগইন ছাড়া প্রতিষ্ঠানের আইডি
// দিয়ে রিনিউ — নাম দেখিয়ে নিশ্চিত না করলে এগোনো যায় না।
// পণ্যের পছন্দ: শুধু ওয়েবসাইট / শুধু অ্যাপ / দুটোই (ডিফল্ট), দাম একই।
(function () {
  var PACKAGES = {
    small:  { name: "Basic", limit: "২০০ শিক্ষার্থী পর্যন্ত", monthly: 625, half_yearly: 3563, yearly: 6750, coupon: {monthly:499,half_yearly:2844,yearly:5389} },
    medium: { name: "Standard", limit: "৫০০ শিক্ষার্থী পর্যন্ত", monthly: 930, half_yearly: 5301, yearly: 10044, coupon: {monthly:699,half_yearly:3984,yearly:7549} },
    large:  { name: "Pro", limit: "৫০০-এর বেশি শিক্ষার্থী", monthly: 1425, half_yearly: 8123, yearly: 15390, coupon: {monthly:999,half_yearly:5694,yearly:10789} }
  };
  var PRODUCTS = {
    website: "শুধু ওয়েবসাইট",
    app: "শুধু অ্যাপ",
    both: "ওয়েবসাইট ও অ্যাপ দুটোই"
  };
  var cfg = window.SITE_CONFIG || {};
  function cleanCfgNumber(v) {
    var n = String(v || "").replace(/[\s-]/g, "");
    if (n.indexOf("+880") === 0) n = "0" + n.slice(4);
    else if (n.indexOf("880") === 0 && n.length === 13) n = "0" + n.slice(3);
    return /^01[3-9][0-9]{8}$/.test(n) ? n : "";
  }
  var METHODS = {
    bkash:  { name: "বিকাশ", number: cleanCfgNumber(cfg.paymentBkashNumber) },
    nagad:  { name: "নগদ",  number: cleanCfgNumber(cfg.paymentNagadNumber) },
    rocket: { name: "রকেট", number: cleanCfgNumber(cfg.paymentRocketNumber) }
  };
  var anyNumberReady = !!(METHODS.bkash.number || METHODS.nagad.number || METHODS.rocket.number);
  var testMode = cfg.paymentTestMode === true && !anyNumberReady;
  var orderReady = anyNumberReady || testMode;
  var selectedMethod = METHODS.bkash.number || testMode ? "bkash" :
    (METHODS.nagad.number ? "nagad" : "rocket");
  var customerPhone = "";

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
    billing: ["monthly","half_yearly","yearly"].includes(params.get("billing")) ? params.get("billing") : "yearly", coupon: (params.get("coupon")||"").toUpperCase(), couponOk: !!params.get("coupon"),
    product: PRODUCTS[params.get("product")] ? params.get("product") : "both"
  };
  var order = null;       // { order_id, order_code, amount }
  var renew = null;       // { code, name, type, confirmed } — আইডি দিয়ে রিনিউ
  var trxSubmitted = false;
  var pollTimer = null, pollCount = 0;

  var pkgBtns = document.querySelectorAll("[data-pay-package]");
  var billingBtns = document.querySelectorAll("[data-pay-billing]");
  var productBtns = document.querySelectorAll("[data-pay-product]");

  function expectedAmount() { return selected.couponOk ? PACKAGES[selected.package].coupon[selected.billing] : PACKAGES[selected.package][selected.billing]; }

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
    $("sum-billing").textContent = selected.billing === "yearly" ? "১ বছর (১০% ছাড়)" : selected.billing === "half_yearly" ? "৬ মাস (৫% ছাড়)" : "১ মাস";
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

  // মাধ্যমের নম্বর: config-এ একটাও না থাকলে টেস্ট মোড ছাড়া অর্ডার বন্ধ
  if (anyNumberReady) {
    var readyNames = ["bkash", "nagad", "rocket"].filter(function (k) {
      return METHODS[k].number;
    }).map(function (k) { return METHODS[k].name; });
    $("pay-number-preview").hidden = false;
    $("pay-number-preview").firstChild.textContent =
      "টাকা পাঠাতে পারবেন " + readyNames.join(", ") + "-এ। অর্ডার তৈরি হলে পেমেন্ট উইন্ডোতে নম্বর দেখাবে। ";
    $("pay-number-preview-num").textContent = "";
  } else if (testMode) {
    var notice = $("pay-notice");
    notice.innerHTML = "<strong>টেস্ট মোড চালু আছে।</strong> এখন শুধু টেস্ট অর্ডার করা যাবে — আসল টাকা পাঠাতে হবে না, টেস্ট লেনদেনের কোড দিয়ে মেলাতে হবে।";
    notice.hidden = false;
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
        phone: customerPhone, method: selectedMethod,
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

  // ---- পেমেন্ট উইন্ডো (modal) ----
  var methodBtns = document.querySelectorAll("[data-pay-method]");
  function methodAvailable(key) { return testMode || !!METHODS[key].number; }
  function renderMethod() {
    methodBtns.forEach(function (b) {
      var on = b.getAttribute("data-pay-method") === selectedMethod;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    var m = METHODS[selectedMethod];
    $("pay-method-label").textContent = "এই " + m.name + " নম্বরে পাঠান";
    var note = $("pay-method-note");
    if (testMode) {
      $("pay-method-number").textContent = "টেস্ট মোড";
      $("pay-copy-number").disabled = true;
      note.textContent = "টেস্ট মোডে আসল টাকা পাঠাতে হবে না — টেস্ট লেনদেনের কোড দিয়ে মেলান।";
      note.hidden = false;
    } else if (m.number) {
      $("pay-method-number").textContent = m.number;
      $("pay-copy-number").disabled = false;
      note.hidden = true;
    } else {
      $("pay-method-number").textContent = "শীঘ্রই আসছে";
      $("pay-copy-number").disabled = true;
      note.textContent = m.name + " মাধ্যমে পেমেন্ট শীঘ্রই আসছে। এখন অন্য মাধ্যম বেছে নিন।";
      note.hidden = false;
    }
    // যে মাধ্যম চালু নেই, সেটায় জমা দেওয়া যাবে না
    if (!methodAvailable(selectedMethod)) $("pay-trx-btn").disabled = true;
    else if (!$("pay-status").classList.contains("ok")) $("pay-trx-btn").disabled = false;
  }
  methodBtns.forEach(function (b) {
    b.addEventListener("click", function () {
      selectedMethod = b.getAttribute("data-pay-method");
      renderMethod();
      saveOrder();
    });
  });

  function openModal() {
    if (!order) return;
    renderMethod();
    $("pay-modal").hidden = false;
    document.body.classList.add("pay-modal-open");
    var close = $("pay-modal-close");
    if (close.focus) close.focus();
  }
  function closeModal() {
    $("pay-modal").hidden = true;
    document.body.classList.remove("pay-modal-open");
  }
  $("pay-open-btn").addEventListener("click", openModal);
  $("pay-modal-close").addEventListener("click", closeModal);
  $("pay-modal-overlay").addEventListener("click", closeModal);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("pay-modal").hidden) closeModal();
  });

  function showOrderSteps(openNow) {
    $("pay-order-card").hidden = false;
    if (renew && renew.confirmed) {
      $("pay-step2-renew").hidden = false;
      $("pay-step2-renew-name").textContent = renew.name;
      $("pay-step2-renew-meta").textContent = renewMeta(renew);
    } else {
      $("pay-step2-renew").hidden = true;
    }
    $("pay-order-code").textContent = order.order_code || "—";
    $("pay-order-code-card").textContent = order.order_code || "—";
    $("pay-amount").textContent = taka(order.amount);
    // কাস্টমারের মোবাইল নম্বর ফর্ম থেকে আগে বসানো (বদলানো যাবে)
    if (customerPhone && !$("pay-sender").value) $("pay-sender").value = customerPhone;
    renderMethod();
    if (openNow) openModal();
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
    var phone = cleanNumber($("pay-phone").value);
    var msg = $("pay-form-msg");
    if (!institution || !contact || !/^01[3-9][0-9]{8}$/.test(phone)) {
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
      institution_code: renew && renew.confirmed ? renew.code : null, coupon: selected.couponOk ? selected.coupon : null
    }).then(function (data) {
      order = {
        order_id: data.order_id,
        order_code: data.order_code || "",
        amount: data.amount != null ? Number(data.amount) : expectedAmount()
      };
      trxSubmitted = false;
      customerPhone = phone;
      saveOrder();
      lockSelection(true);
      setBusy(btn, false, "", renew && renew.confirmed ? "রিনিউ অর্ডার তৈরি হয়েছে" : "অর্ডার তৈরি হয়েছে");
      showOrderSteps(true);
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
  $("pay-copy-number").addEventListener("click", function () {
    if (METHODS[selectedMethod].number) copyText(METHODS[selectedMethod].number, this);
  });
  $("pay-copy-amount").addEventListener("click", function () {
    if (order) copyText(String(order.amount), this);
  });

  // অবস্থা দেখানো: সার্ভারের আসল status অনুযায়ী (step10.sql যাচাই করা)
  // সফল: matched, approved | অপেক্ষা: created, submitted (SMS এখনো মেলেনি)
  // ব্যর্থ: sender_mismatch, amount_mismatch, rejected, expired
  var SUCCESS = ["matched", "approved"];
  var FAILED = ["amount_mismatch", "sender_mismatch", "rejected", "expired"];
  var FAIL_TITLES = {
    sender_mismatch: "পাঠানো নম্বর মেলেনি",
    amount_mismatch: "পরিমাণ মেলেনি",
    rejected: "অর্ডার বাতিল হয়েছে",
    expired: "অর্ডারের মেয়াদ শেষ"
  };
  var ICON_TICK = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  var ICON_CROSS = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  function setStepState(state) {
    // state: pay (পেমেন্ট চলছে) | done (কনফার্ম হয়ে গেছে)
    var pay = $("pay-step-pay"), conf = $("pay-step-confirm");
    pay.className = "pay-step" + (state === "done" ? " done" : " now");
    conf.className = "pay-step" + (state === "done" ? " done" : "");
    if (state === "done") {
      pay.querySelector(".pay-step-dot").innerHTML =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
      conf.querySelector(".pay-step-dot").innerHTML =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
    }
  }

  // প্রসেসিং অবস্থা: spinner + "পেমেন্ট যাচাই হচ্ছে"
  function showProcessing() {
    var box = $("pay-status");
    box.hidden = false;
    box.className = "pay-status wait processing";
    var icon = $("pay-status-icon");
    icon.hidden = false;
    icon.innerHTML = '<span class="pay-spinner" aria-hidden="true"></span>';
    $("pay-status-title").textContent = "পেমেন্ট যাচাই হচ্ছে";
    $("pay-status-text").textContent = "একটু অপেক্ষা করুন — নম্বর, TrxID ও পরিমাণ মিলিয়ে দেখা হচ্ছে।";
    $("pay-recheck").hidden = true;
    $("pay-support").hidden = true;
    if (box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  // pollCount এখানে reset হয় না: checkStatus -> showStatus -> startPoll
  // চক্রে reset হলে polling কখনোই থামত না। নতুন TrxID জমায় reset হয়।
  function startPoll() {
    stopPoll();
    if (pollCount >= 15) { pollTimedOut(); return; }
    pollTimer = setInterval(function () {
      pollCount++;
      if (pollCount > 15 || !order) { stopPoll(); if (order) pollTimedOut(); return; }
      checkStatus(true);
    }, 20000);
  }
  function pollTimedOut() {
    // প্রায় ৫ মিনিট যাচাইয়ের পর নিজে থেকে চেক বন্ধ — হাতে আবার চেক করা যাবে
    var box = $("pay-status");
    box.hidden = false;
    box.className = "pay-status wait";
    $("pay-status-icon").hidden = true;
    $("pay-status-title").textContent = "যাচাইয়ে সময় লাগছে";
    $("pay-status-text").textContent =
      "অনেকক্ষণ ধরে পেমেন্টের SMS-এর সঙ্গে মেলেনি, তাই নিজে থেকে চেক করা বন্ধ করা হয়েছে। " +
      "কিছুক্ষণ পরে নিচের বোতামে আবার চেক করুন, অথবা সাপোর্টে যোগাযোগ করুন। " +
      "টাকা পাঠিয়ে থাকলে অর্ডার নম্বর ও ট্রানজেকশন আইডি নিজের কাছে রাখুন।";
    $("pay-recheck").hidden = false;
    $("pay-support").hidden = false;
  }

  function showStatus(status, messageBn) {
    var s = String(status || "").toLowerCase();
    var box = $("pay-status"), title = $("pay-status-title"), text = $("pay-status-text");
    var icon = $("pay-status-icon");
    box.hidden = false;
    $("pay-recheck").hidden = true;
    $("pay-support").hidden = true;
    if (SUCCESS.indexOf(s) >= 0) {
      stopPoll();
      box.className = "pay-status ok";
      icon.hidden = false;
      icon.innerHTML = ICON_TICK;
      setStepState("done");
      title.textContent = "পেমেন্ট সফল হয়েছে";
      text.textContent = messageBn ||
        "ধন্যবাদ! আপনার পেমেন্ট মিলে গেছে। আমরা শীঘ্রই ফোন করে আপনার প্রতিষ্ঠানের সিস্টেম চালু করার ব্যবস্থা করব। অর্ডার নম্বরটি নিজের কাছে রেখে দিন।";
      $("pay-trx-btn").disabled = true;
      $("pay-trx").disabled = true;
      $("pay-sender").disabled = true;
    } else if (FAILED.indexOf(s) < 0) {
      // অপেক্ষা (submitted/created) বা অজানা অবস্থা — সফল/ব্যর্থ দাবি নয়
      box.className = "pay-status wait processing";
      icon.hidden = false;
      icon.innerHTML = '<span class="pay-spinner" aria-hidden="true"></span>';
      title.textContent = "পেমেন্ট যাচাই হচ্ছে";
      text.textContent = messageBn ||
        "আপনার নম্বর ও ট্রানজেকশন আইডি পেয়েছি, কিন্তু পেমেন্টের SMS-এর সঙ্গে এখনো মেলেনি। কিছুক্ষণ অপেক্ষা করুন — সাধারণত অল্প সময়েই মিলে যায়। নম্বর বা TrxID ভুল থাকলে ঠিক করে আবার জমা দিতে পারবেন।";
      $("pay-recheck").hidden = false;
      $("pay-support").hidden = false;
      $("pay-trx-btn").disabled = !methodAvailable(selectedMethod);
      $("pay-trx-btn").textContent = "আবার জমা দিন";
      startPoll();
    } else {
      stopPoll();
      box.className = "pay-status err";
      icon.hidden = false;
      icon.innerHTML = ICON_CROSS;
      title.textContent = FAIL_TITLES[s] || "পেমেন্ট মেলেনি";
      text.textContent = messageBn ||
        "দুঃখিত, পেমেন্ট মেলানো যায়নি। ঠিক করে আবার জমা দিন, অথবা সাপোর্টে যোগাযোগ করুন।";
      $("pay-support").hidden = false;
      if (s === "sender_mismatch" || s === "amount_mismatch") {
        // ঠিক করে আবার চেষ্টার সুযোগ
        $("pay-trx").disabled = false;
        $("pay-sender").disabled = false;
        $("pay-trx-btn").disabled = !methodAvailable(selectedMethod);
        $("pay-trx-btn").textContent = "ঠিক করে আবার জমা দিন";
      }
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
          $("pay-status-icon").hidden = true;
          $("pay-status-title").textContent = "অবস্থা জানা যায়নি";
          $("pay-status-text").textContent =
            "এই মুহূর্তে অর্ডারের অবস্থা জানা যাচ্ছে না। কিছুক্ষণ পরে আবার চেক করুন। টাকা পাঠিয়ে থাকলে চিন্তা নেই — অর্ডার নম্বর ও ট্রানজেকশন আইডি নিজের কাছে রাখুন।";
          $("pay-recheck").hidden = false;
          $("pay-support").hidden = false;
        }
      });
  }
  $("pay-recheck").addEventListener("click", function () { pollCount = 0; checkStatus(false); });

  // ধাপ ৩: ট্রানজেকশন আইডি জমা
  $("pay-trx-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!order) return;
    var sender = cleanNumber($("pay-sender").value);
    var trx = $("pay-trx").value.replace(/\s/g, "").toUpperCase();
    var msg = $("pay-trx-msg");
    if (!/^01[3-9][0-9]{8}$/.test(sender)) {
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
    setBusy(btn, true, "যাচাই হচ্ছে…", "পেমেন্ট জমা দিন");
    pollCount = 0;
    showProcessing();
    // মাধ্যমও সার্ভারে যায়: সার্ভার যাচাই করে (রকেট চালু না হলে ফিরিয়ে দেয়);
    // DB RPC-তে p_method যোগ হলে মাধ্যম মেলানোও চালু হবে।
    postPayment({ action: "submit_trx", order_id: order.order_id, trx_id: trx, sender_number: sender, method: selectedMethod })
      .then(function (data) {
        trxSubmitted = true;
        saveOrder();
        btn.disabled = false;
        btn.textContent = "পেমেন্ট জমা দিন";
        showStatus(data.status, data.message_bn);
      })
      .catch(function (err) {
        $("pay-status").hidden = true;
        msg.textContent = err.message;
        msg.className = "lead-msg err";
        btn.disabled = false;
        btn.textContent = "পেমেন্ট জমা দিন";
      });
  });

  // নতুন অর্ডার শুরু (প্যাকেজ বদলাতে চাইলে)
  $("pay-reset").addEventListener("click", function () {
    stopPoll();
    pollCount = 0;
    order = null;
    trxSubmitted = false;
    clearRenew(true);
    renewMsg("");
    try { sessionStorage.removeItem("pa_payment_order"); } catch (err) {}
    lockSelection(false);
    closeModal();
    $("pay-order-card").hidden = true;
    $("pay-status").hidden = true;
    setStepState("pay");
    $("pay-trx").value = "";
    $("pay-trx").disabled = false;
    $("pay-sender").value = "";
    customerPhone = "";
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
    if (saved && saved.order && saved.order.order_id != null && orderReady) {
      if (PACKAGES[saved.package]) selected.package = saved.package;
      if (["monthly","half_yearly","yearly"].includes(saved.billing)) selected.billing = saved.billing;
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
      customerPhone = saved.phone || "";
      if (METHODS[saved.method]) selectedMethod = saved.method;
      renderSelection();
      lockSelection(true);
      $("pay-create-btn").textContent = renew && renew.confirmed ? "রিনিউ অর্ডার তৈরি হয়েছে" : "অর্ডার তৈরি হয়েছে";
      showOrderSteps(false);
      if (trxSubmitted) {
        showStatus("submitted", "");
        checkStatus(true);
      }
    }
  } catch (err) {}
  var couponInput=$("pay-coupon"); if(couponInput) couponInput.value=selected.coupon||"";
  var couponBtn=$("pay-coupon-apply"); if(couponBtn) couponBtn.addEventListener("click",function(){var code=couponInput.value.trim().toUpperCase(); if(!code)return;
    postPayment({action:"check_coupon",coupon:code,package:selected.package,billing:selected.billing}).then(function(d){selected.coupon=code;selected.couponOk=!!d.ok;$("pay-coupon-msg").textContent=d.message_bn||"";renderSelection();}).catch(function(e){selected.couponOk=false;$("pay-coupon-msg").textContent=e.message;renderSelection();});});
})();
