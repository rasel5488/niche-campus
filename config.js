// ===== কোম্পানির তথ্য — নাম/যোগাযোগ/দাম বদলাতে শুধু এই ফাইলটাই বদলান =====
// খালি ("") রাখলে ওই জিনিস সাইটে দেখাবে না। নিজের আসল তথ্য বসালেই দেখাবে।
window.SITE_CONFIG = {
  companyName: "PathAngon",
  companyNameBn: "পাঠাঙ্গন",
  tagline: "শিক্ষাপ্রতিষ্ঠানের ওয়েবসাইট ও ম্যানেজমেন্ট সিস্টেম",
  phone: "",        // নিজের নম্বর বসান, যেমন "01XXXXXXXXX"
  whatsapp: "",     // WhatsApp নম্বর বসান, যেমন "01XXXXXXXXX" (বাটন তখনই দেখাবে)
  email: "",        // নিজের ইমেইল বসান
  address: "বাংলাদেশ", // অফিসের ঠিকানা বসান
  // প্যাকেজের মাসিক দাম (রাসেল ভাইয়ের সিদ্ধান্ত 2026-12-26); বার্ষিক দাম হোমপেজে লেখা আছে
  prices: { small: "মাসে ৳৫৯০", medium: "মাসে ৳৮৯০", large: "মাসে ৳১,৩৯০" },
  // বাস্তব রিভিউ — যোগ করলেই সেকশন দেখাবে। উদাহরণ:
  // { text: "মতামত...", name: "নাম", role: "প্রধান শিক্ষক, প্রতিষ্ঠানের নাম" }
  reviews: [],
  schoolSystemUrl: "https://school-system-seven-phi.vercel.app/",
  madrasaSystemUrl: "https://institute-eight-phi.vercel.app"
};
