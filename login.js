/* পাঠাঙ্গন slug-ছাড়া লগইন: এক ঘরে app_login, সিস্টেম প্রতিষ্ঠান চিনে panel-এ নেয় */
(function(){ "use strict";
var SB="https://tqrtftnqtpiawfcqqgqz.supabase.co";
var ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRxcnRmdG5xdHBpYXdmY3FxZ3F6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NzI0MjAsImV4cCI6MjExMzM0ODQyMH0.3f9ZK-FQ-hglFMCzmdf4rBBNPiVCT6QUreAQO342tkU";
var card=document.getElementById("login-card");
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function rpc(name,body){return fetch(SB+"/rest/v1/rpc/"+name,{method:"POST",
 headers:{"Content-Type":"application/json","apikey":ANON,"Authorization":"Bearer "+ANON},
 body:JSON.stringify(body)}).then(function(r){return r.json().catch(function(){return null;});});}
var RESERVED=["registration","privacy","terms","login","payment","superadmin","school","madrasa","id-card","preview","api","admin","super-admin"];
function slugOk(s){return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s||"")&&RESERVED.indexOf(s)===-1;}
function finish(r){
 var role=r.role==="super"?"super_admin":r.role;
 var slug=r.slug||(r.institution&&r.institution.slug)||"";
 // step72 slug guard: slug না থাকলে/সংরক্ষিত নাম হলে ভাঙা
 // ঠিকানায় পাঠানো নয়, কারণসহ বার্তা (super-এর slug লাগে না)।
 if(role!=="super_admin"&&!slugOk(slug)){
  msg("আপনার প্রতিষ্ঠানের ঠিকানা পাওয়া যায়নি। কর্তৃপক্ষের সঙ্গে যোগাযোগ করুন।");
  return;
 }
 if(role==="guardian"){localStorage.setItem("mm_guardian",JSON.stringify({token:r.token,must_change_pin:r.must_change_pin===true}));
  location.href="/"+slug+"/#/guardian";return;}
 var a=(r.activation_status!==undefined||r.payment_pending!==undefined)?r:(r.institution||{});
 localStorage.setItem("mm_admin",JSON.stringify({token:r.token,role:role,
  display_name:r.display_name||(r.user&&r.user.display_name)||"",
  duties:Array.isArray(r.duties)?r.duties:[],
  activation_status:a.activation_status||"",payment_pending:a.payment_pending===true,
  student_count:(a.student_count==null?null:Number(a.student_count)),
  suggested_package:a.suggested_package||""}));
 location.href=role==="super_admin"?"/superadmin/#/super":"/"+slug+"/#/admin";
}
function msg(t,ok){var m=document.getElementById("login-msg");if(m){m.textContent=t||"";m.className="login-msg"+(ok?" ok":"");}}
function twoFa(ch){
 card.innerHTML='<h1>ইমেইল দিন</h1><p class="login-sub">নম্বর ও PIN ঠিক আছে। নিজের ইমেইল দিন'+(ch.masked_email?" ("+esc(ch.masked_email)+")":"")+' — ওই ইমেইলে কোড যাবে।</p>'
 +'<label>ইমেইল<input id="s2-email" type="email" autocomplete="email" dir="ltr"></label>'
 +'<p class="login-msg" id="login-msg"></p><button class="btn btn-primary btn-block reg-submit" id="s2-send">কোড পাঠান</button>'
 +'<p class="login-foot"><a href="/login">← লগইনে ফিরে যান</a></p>';
 document.getElementById("s2-send").onclick=function(){
  var email=document.getElementById("s2-email").value.trim();
  if(!email){msg("ইমেইল ঠিকানা দিন।");return;}
  msg("পাঠানো হচ্ছে…",true);
  fetch("/api/super-2fa",{method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({challenge_id:ch.challenge_id,email:email})})
  .then(function(r){return r.json().catch(function(){return null;});})
  .then(function(data){if(!data||data.ok!==true)throw new Error((data&&data.error)||"কোড পাঠানো যায়নি।");
   card.innerHTML='<h1>কোড দিন</h1><p class="login-sub">কোড পাঠানো হয়েছে: <strong dir="ltr">'+esc(email)+'</strong> (মেয়াদ ১০ মিনিট)</p>'
   +'<label>ইমেইলে পাওয়া ৬ সংখ্যার কোড<input id="s2-code" inputmode="numeric" autocomplete="one-time-code" dir="ltr"></label>'
   +'<p class="login-msg" id="login-msg"></p><button class="btn btn-primary btn-block reg-submit" id="s2-verify">কোড দিয়ে লগইন করুন</button>'
   +'<p class="login-foot"><a href="/login">← লগইনে ফিরে যান</a></p>';
   document.getElementById("s2-verify").onclick=function(){msg("মেলানো হচ্ছে…",true);
    rpc("super_2fa_verify",{p_challenge_id:ch.challenge_id,p_code:document.getElementById("s2-code").value.trim()})
    .then(function(r){if(!r||r.ok!==true)throw new Error((r&&r.error)||"কোড মেলেনি।");finish(r);})
    .catch(function(e){msg(e.message);});};
  }).catch(function(e){msg(e.message);});};
}
function doLogin(id,pin,choice){
 return rpc("app_login",{p_identifier:String(id||"").trim(),p_pin:String(pin||""),p_choice:choice||null})
 .then(function(r){
  if(r&&r.code==="choose_institution"){
   var roles={muhtamim:"অ্যাডমিন",accountant:"হিসাবরক্ষক",teacher:"শিক্ষক",guardian:"অভিভাবক",super:"সুপার অ্যাডমিন"};
   card.innerHTML='<h1>প্রতিষ্ঠান বেছে নিন</h1><p class="login-sub">একাধিক প্রতিষ্ঠানে আপনার অ্যাকাউন্ট আছে। কোনটায় ঢুকবেন?</p>'
    +(r.choices||[]).map(function(c){return '<button class="login-choice" data-choice="'+esc(c.choice_id)+'">'
     +esc(c.institution_name||"সুপার অ্যাডমিন")+" ("+esc(roles[c.role]||c.role)+")</button>";}).join("")
    +'<p class="login-msg" id="login-msg"></p><p class="login-foot"><a href="/login">← লগইনে ফিরে যান</a></p>';
   card.querySelectorAll("[data-choice]").forEach(function(b){b.onclick=function(){
    msg("লগইন হচ্ছে…",true);doLogin(id,pin,b.dataset.choice).catch(function(e){msg(e.message);});};});
   return;}
  if(r&&r.code==="super_2fa"){twoFa(r);return;}
  if(!r||r.ok!==true)throw new Error((r&&r.error)||"লগইন হয়নি। আবার চেষ্টা করুন।");
  finish(r);});
}
/* step72: পাসওয়ার্ড ভুলে গেলে — মোবাইল নম্বরে SMS কোড,
   প্রতিষ্ঠান/অ্যাকাউন্ট বেছে নতুন PIN (app_password_reset_*) */
function forgotPage(){
 var resetId=null,verifyToken=null,mobile="",choice=null;
 function page(title,inner){
  card.innerHTML='<h1>'+title+'</h1>'+inner
   +'<p class="login-msg" id="login-msg" role="status"></p>'
   +'<p class="login-foot"><a href="/login">\u2190 লগইনে ফিরে যান</a></p>';
 }
 function busy(btn,label,fn){
  btn.disabled=true;var old=btn.textContent;btn.textContent=label;
  fn().catch(function(e){msg(e.message||"হয়নি। আবার চেষ্টা করুন।");})
   .finally(function(){btn.disabled=false;btn.textContent=old;});
 }
 function pageMobile(){
  page("পাসওয়ার্ড ভুলে গেছেন?",
   '<p class="login-sub">আপনার মোবাইল নম্বর দিন — SMS-এ যাচাই কোড যাবে</p>'
   +'<label>মোবাইল নম্বর<input id="fp-mobile" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX" value="'+esc(mobile)+'"></label>'
   +'<button type="button" class="btn btn-primary btn-block reg-submit" id="fp-send">কোড পাঠান</button>');
  var btn=document.getElementById("fp-send");
  btn.onclick=function(){busy(btn,"পাঠানো হচ্ছে\u2026",function(){
   mobile=document.getElementById("fp-mobile").value.trim();
   if(!/^(\+?8801|01)[0-9]{9}$/.test(mobile.replace(/[\s-]/g,"")))
    return Promise.reject(new Error("সঠিক মোবাইল নম্বর দিন (01 দিয়ে শুরু, ১১ সংখ্যা)।"));
   return rpc("app_password_reset_start",{p_mobile:mobile}).then(function(r){
    if(!r||r.ok!==true)throw new Error((r&&r.error)||"কোড পাঠানো যায়নি।");
    resetId=r.reset_id;pageCode(r.masked_mobile||"");
   });
  });};
 }
 function pageCode(masked){
  page("কোড দিন",
   '<p class="login-sub">কোড পাঠানো হয়েছে এই নম্বরে: <strong>'+esc(masked)+'</strong> (মেয়াদ ১০ মিনিট)</p>'
   +'<label>SMS-এ পাওয়া ৬ সংখ্যার কোড<input id="fp-code" inputmode="numeric" autocomplete="one-time-code"></label>'
   +'<button type="button" class="btn btn-primary btn-block reg-submit" id="fp-verify">কোড জমা দিন</button>'
   +'<p class="login-foot">কোড আসেনি? <a href="#" id="fp-resend">আবার কোড পাঠান</a></p>');
  var btn=document.getElementById("fp-verify");
  btn.onclick=function(){busy(btn,"মেলানো হচ্ছে\u2026",function(){
   return rpc("password_reset_verify_code",{p_reset_id:resetId,
    p_code:document.getElementById("fp-code").value.trim()})
   .then(function(r){
    if(!r||r.ok!==true)throw new Error((r&&r.error)||"কোড মেলেনি। আবার চেষ্টা করুন।");
    verifyToken=r.verify_token;
    return rpc("app_password_reset_choices",
     {p_reset_id:resetId,p_verify_token:verifyToken});
   }).then(function(ch){
    if(!ch||ch.ok!==true)throw new Error((ch&&ch.error)||"আবার শুরু করুন।");
    var choices=ch.choices||[];
    if(!choices.length)throw new Error("এই নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।");
    if(choices.length===1){choice=choices[0].choice_id;pagePin();}
    else pageChoice(choices);
   });
  });};
  document.getElementById("fp-resend").onclick=function(ev){
   ev.preventDefault();
   rpc("password_reset_send",{p_reset_id:resetId}).then(function(){
    verifyToken=null;msg("আবার কোড পাঠানো হয়েছে। মেয়াদ ১০ মিনিট।",true);
   }).catch(function(e){msg(e.message||"কোড পাঠানো যায়নি।");});
  };
 }
 function pageChoice(choices){
  var roles={muhtamim:"অ্যাডমিন",accountant:"হিসাবরক্ষক",teacher:"শিক্ষক",guardian:"অভিভাবক",super:"সুপার অ্যাডমিন"};
  page("কোন অ্যাকাউন্টের PIN বদলাবেন?",
   choices.map(function(c){
    return '<button type="button" class="login-choice" data-choice="'+esc(c.choice_id)+'">'
     +esc(c.institution_name||"সুপার অ্যাডমিন")+" ("+esc(roles[c.role]||c.role||"")+")</button>";
   }).join(""));
  card.querySelectorAll("[data-choice]").forEach(function(b){
   b.onclick=function(){choice=b.dataset.choice;pagePin();};
  });
 }
 function pagePin(){
  page("নতুন পাসওয়ার্ড দিন",
   '<p class="login-sub">কোড ঠিক আছে। এবার নতুন PIN দিন।</p>'
   +'<label>নতুন PIN (কমপক্ষে ৪ সংখ্যা)<input id="fp-pin" type="password" inputmode="numeric" autocomplete="new-password"></label>'
   +'<button type="button" class="btn btn-primary btn-block reg-submit" id="fp-set">পাসওয়ার্ড বদলে দিন</button>');
  var btn=document.getElementById("fp-set");
  btn.onclick=function(){busy(btn,"বদলানো হচ্ছে\u2026",function(){
   return rpc("app_password_reset_set_pin",{p_reset_id:resetId,
    p_verify_token:verifyToken,
    p_new_pin:document.getElementById("fp-pin").value,p_choice:choice})
   .then(function(r){
    if(!r||r.ok!==true)throw new Error((r&&r.error)||"PIN বদল হয়নি। আবার চেষ্টা করুন।");
    card.innerHTML='<h1>লগইন</h1><p class="login-sub">PIN বদলে গেছে। এবার নতুন PIN দিয়ে লগইন করুন।</p>'
     +'<p class="login-foot"><a href="/login">লগইন পেজে যান</a></p>';
   });
  });};
 }
 pageMobile();
}
var forgotLink=document.getElementById("forgot-pin");
if(forgotLink)forgotLink.onclick=function(ev){ev.preventDefault();forgotPage();};
var form=document.getElementById("login-form");
form.addEventListener("submit",function(ev){ev.preventDefault();
 var btn=document.getElementById("login-btn");btn.disabled=true;btn.textContent="লগইন হচ্ছে…";msg("");
 doLogin(form.id.value,form.pin.value,null)
 .catch(function(e){msg(e.message||"লগইন হয়নি।");})
 .finally(function(){btn.disabled=false;btn.textContent="লগইন করুন";});});
})();
