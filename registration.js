/* পাঠাঙ্গন — প্রতিষ্ঠান রেজিস্ট্রেশন form (ধাপ ২: email code)
   Rasel-এর নিয়ম: form submit হলে দেওয়া email-এ code যাবে,
   code বসালে তবেই আবেদন কর্তৃপক্ষের কাছে পৌঁছাবে। সফল হলে
   popup: আবেদন পৌঁছেছে, অতি শীঘ্রই যোগাযোগ করবেন; একান্ত
   প্রয়োজনে WhatsApp/call, নিচে website visit।
   Backend: POST /api/lead (step57, function সীমার জন্য lead-এ মেশানো)। */
(function () {
  "use strict";

  var BN_DIGITS = "০১২৩৪৫৬৭৮৯";
  function toEnDigits(s) {
    return String(s || "").replace(/[০-৯]/g, function (d) {
      return String(BN_DIGITS.indexOf(d));
    });
  }
  function cleanMobile(s) {
    var m = toEnDigits(s).replace(/[\s-]/g, "");
    if (m.indexOf("+880") === 0) m = "0" + m.slice(4);
    else if (m.indexOf("880") === 0 && m.length === 13) m = "0" + m.slice(3);
    return m;
  }

  function refCode() {
    try {
      var q = new URLSearchParams(location.search).get("ref");
      if (q) { localStorage.setItem("pa_ref", q.toLowerCase()); return q.toLowerCase(); }
      return localStorage.getItem("pa_ref") || "";
    } catch (e) { return ""; }
  }
  function api(payload) {
    return fetch("/api/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return null; })
        .then(function (data) { return { status: r.status, data: data }; });
    });
  }

  /* form submit -> email-এ code চাওয়া (pin_confirm পাঠানো হয় না) */
  function requestEmailCode(data) {
    return api({
      action: "request_code",
      institution_name: data.institution_name,
      institution_type: data.institution_type,
      district: data.district,
      upazila: data.upazila,
      address: data.address,
      student_count: data.student_count,
      head_name: data.head_name,
      mobile: data.mobile,
      email: data.email,
      template: data.template,
      ref_code: refCode(),
      pin: data.pin
    });
  }

  function validate(data) {
    var errors = {};
    if (!data.institution_name) errors.institution_name = "প্রতিষ্ঠানের নাম দিন।";
    if (!data.institution_type) errors.institution_type = "প্রতিষ্ঠানের ধরন বেছে নিন।";
    if (!data.district) errors.district = "জেলার নাম দিন।";
    if (!data.upazila) errors.upazila = "উপজেলার নাম দিন।";
    if (!data.address) errors.address = "ঠিকানা দিন।";
    if (!data.student_count) errors.student_count = "মোট ছাত্রসংখ্যা দিন।";
    else if (!/^\d+$/.test(data.student_count) || Number(data.student_count) < 1)
      errors.student_count = "ছাত্রসংখ্যা শুধু সংখ্যায় দিন।";
    if (!data.head_name) errors.head_name = "মোহতামিম / প্রধান শিক্ষকের নাম দিন।";
    if (!data.mobile) errors.mobile = "মোবাইল নম্বর দিন।";
    else if (!/^01[3-9]\d{8}$/.test(data.mobile))
      errors.mobile = "সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (01 দিয়ে শুরু)।";
    if (!data.email) errors.email = "Email দিন।";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email))
      errors.email = "সঠিক Email ঠিকানা দিন।";
    if (!data.pin) errors.pin = "PIN বসান।";
    else if (!/^\d{4,12}$/.test(data.pin)) errors.pin = "PIN ৪ থেকে ১২ সংখ্যার হতে হবে।";
    if (!data.pin_confirm) errors.pin_confirm = "আবার PIN বসান।";
    else if (data.pin && data.pin !== data.pin_confirm)
      errors.pin_confirm = "দুই PIN মিলছে না, আবার দেখুন।";
    if (!data.template) errors.template = "একটি Template বেছে নিন।";
    return errors;
  }

  function collect(form) {
    var fd = new FormData(form);
    return {
      institution_name: String(fd.get("institution_name") || "").trim(),
      institution_type: String(fd.get("institution_type") || ""),
      district: String(fd.get("district") || "").trim(),
      upazila: String(fd.get("upazila") || "").trim(),
      address: String(fd.get("address") || "").trim(),
      student_count: toEnDigits(String(fd.get("student_count") || "").trim()),
      head_name: String(fd.get("head_name") || "").trim(),
      mobile: cleanMobile(fd.get("mobile")),
      email: String(fd.get("email") || "").trim().toLowerCase(),
      pin: toEnDigits(String(fd.get("pin") || "").trim()),
      pin_confirm: toEnDigits(String(fd.get("pin_confirm") || "").trim()),
      template: String(fd.get("template") || "")
    };
  }

  function showErrors(form, errors) {
    form.querySelectorAll("[data-err]").forEach(function (el) {
      el.textContent = errors[el.getAttribute("data-err")] || "";
    });
    form.querySelectorAll("input").forEach(function (input) {
      var bad = !!errors[input.name];
      input.classList.toggle("reg-invalid", bad);
      if (bad) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    });
    var first = Object.keys(errors)[0];
    if (first) {
      var target = form.querySelector('[name="' + first + '"]');
      if (target) target.focus();
    }
  }

  function init() {
    var form = document.getElementById("reg-form");
    if (!form) return;
    var msg = document.getElementById("reg-msg");
    var submitBtn = form.querySelector(".reg-submit");
    var codeStep = document.getElementById("reg-code-step");
    var codeEmail = document.getElementById("reg-code-email");
    var codeInput = document.getElementById("reg-code-input");
    var codeMsg = document.getElementById("reg-code-msg");
    var codeSubmit = document.getElementById("reg-code-submit");
    var codeResend = document.getElementById("reg-code-resend");
    var codeBack = document.getElementById("reg-code-back");
    var success = document.getElementById("reg-success");
    var registrationId = null;
    var resendTimer = null;

    function bnNum(n) {
      return String(n).replace(/\d/g, function (d) { return BN_DIGITS[Number(d)]; });
    }
    /* আবার code পাঠানো: ১ মিনিট অপেক্ষা (backend-এর একই নিয়ম),
       মোট পাঠানোর সীমা backend-এ ৩ বার। */
    function startResendCooldown() {
      if (!codeResend) return;
      var left = 60;
      codeResend.disabled = true;
      codeResend.textContent = "আবার কোড পাঠান (" + bnNum(left) + " সেকেন্ড)";
      if (resendTimer) clearInterval(resendTimer);
      resendTimer = setInterval(function () {
        left -= 1;
        if (left <= 0) {
          clearInterval(resendTimer);
          resendTimer = null;
          codeResend.disabled = false;
          codeResend.textContent = "আবার কোড পাঠান";
        } else {
          codeResend.textContent =
            "আবার কোড পাঠান (" + bnNum(left) + " সেকেন্ড)";
        }
      }, 1000);
    }

    function openCodeStep(id, email, resumed) {
      registrationId = id;
      if (codeEmail) codeEmail.textContent = email || "";
      form.hidden = true;
      if (codeStep) codeStep.hidden = false;
      /* step71: আগের অসমাপ্ত আবেদনই চলছে — তথ্য/PIN আগেরটাই
         আছে, শুধু নতুন কোড গেছে; সেটা পরিষ্কার করে বলা */
      if (codeMsg) codeMsg.textContent = resumed
        ? "আপনার আগের অসমাপ্ত আবেদনটাই চলছে — আগের তথ্য ও PIN-ই আছে, শুধু নতুন কোড পাঠানো হয়েছে। কোডটি বসান।"
        : "";
      if (codeInput) { codeInput.value = ""; codeInput.focus(); }
      startResendCooldown();
      if (codeStep && codeStep.scrollIntoView)
        codeStep.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    form.addEventListener("input", function (e) {
      if (e.target && e.target.name) {
        var err = form.querySelector('[data-err="' + e.target.name + '"]');
        if (err) err.textContent = "";
        e.target.classList.remove("reg-invalid");
      }
      if (msg) msg.textContent = "";
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var data = collect(form);
      var errors = validate(data);
      showErrors(form, errors);
      if (Object.keys(errors).length) {
        if (msg) msg.textContent = "লাল লেখা জায়গাগুলো ঠিক করে আবার চেষ্টা করুন।";
        return;
      }
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Email-এ কোড পাঠানো হচ্ছে…";
      }
      if (msg) msg.textContent = "";
      requestEmailCode(data).then(function (out) {
        var d = out.data || {};
        if (d.ok && d.registration_id) {
          openCodeStep(d.registration_id, d.email || data.email,
            d.resumed === true);
          return;
        }
        /* code আগেই গেছে কিন্তু email পাঠানো ব্যর্থ/cooldown:
           code ধাপেই নিয়ে যাওয়া, সেখান থেকে আবার পাঠানো যাবে */
        if (d.registration_id &&
            (d.code === "mail_failed" || d.code === "cooldown")) {
          openCodeStep(d.registration_id, d.email || data.email,
            d.resumed === true);
          if (codeMsg) codeMsg.textContent =
            (d.resumed === true
              ? "আপনার আগের অসমাপ্ত আবেদনটাই চলছে — আগের তথ্য ও PIN-ই আছে। "
              : "") + (d.error || "");
          return;
        }
        if (msg) msg.textContent =
          d.error || "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।";
      }).catch(function () {
        if (msg) msg.textContent =
          "ইন্টারনেট সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।";
      }).then(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "রেজিস্ট্রেশন করুন";
        }
      });
    });

    if (codeSubmit) codeSubmit.addEventListener("click", function () {
      var code = toEnDigits(String(codeInput && codeInput.value || "").trim());
      if (!/^\d{6}$/.test(code)) {
        if (codeMsg) codeMsg.textContent = "Email-এর ৬ সংখ্যার কোডটি বসান।";
        if (codeInput) codeInput.focus();
        return;
      }
      codeSubmit.disabled = true;
      codeSubmit.textContent = "যাচাই হচ্ছে…";
      if (codeMsg) codeMsg.textContent = "";
      api({ action: "verify_code", registration_id: registrationId, code: code })
        .then(function (out) {
          var d = out.data || {};
          if (d.ok) {
            if (codeStep) codeStep.hidden = true;
            if (success) success.hidden = false;
            return;
          }
          var text = d.error || "কোড মেলেনি। আবার দেখে বসান।";
          if (d.code === "wrong_code" && d.attempts_left !== undefined)
            text += " আর " + bnNum(d.attempts_left) + " বার চেষ্টা করা যাবে।";
          if (codeMsg) codeMsg.textContent = text;
        }).catch(function () {
          if (codeMsg) codeMsg.textContent =
            "ইন্টারনেট সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।";
        }).then(function () {
          codeSubmit.disabled = false;
          codeSubmit.textContent = "কোড যাচাই করে জমা দিন";
        });
    });

    if (codeInput) codeInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && codeSubmit) codeSubmit.click();
    });

    if (codeResend) codeResend.addEventListener("click", function () {
      if (!registrationId) return;
      codeResend.disabled = true;
      if (codeMsg) codeMsg.textContent = "";
      api({ action: "resend_code", registration_id: registrationId })
        .then(function (out) {
          var d = out.data || {};
          if (d.ok) {
            if (codeMsg) codeMsg.textContent =
              "নতুন কোড পাঠানো হয়েছে। Email দেখুন।";
            startResendCooldown();
            return;
          }
          if (codeMsg) codeMsg.textContent =
            d.error || "কোড পাঠানো যায়নি।";
          if (d.code === "cooldown") startResendCooldown();
          else if (d.code !== "send_limit") codeResend.disabled = false;
        }).catch(function () {
          if (codeMsg) codeMsg.textContent =
            "ইন্টারনেট সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।";
          codeResend.disabled = false;
        });
    });

    if (codeBack) codeBack.addEventListener("click", function () {
      if (codeStep) codeStep.hidden = true;
      form.hidden = false;
      if (msg) msg.textContent =
        "আবার রেজিস্ট্রেশন করলে আগের অসমাপ্ত আবেদনটাই চলবে — আগের তথ্য ও PIN বদলাবে না, শুধু নতুন কোড যাবে। তথ্য/PIN বদলাতে হলে কর্তৃপক্ষের সঙ্গে যোগাযোগ করুন।";
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading")
      document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  /* test-এর জন্য */
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { validate: validate, cleanMobile: cleanMobile, toEnDigits: toEnDigits };
  }
})();
