// step70: HM সিদ্ধান্ত — hajira call-এ recorded voice বাদ, শুধু ring।
// এই endpoint আর voice বানায় না। পুরনো app/website ping দিলে
// ভাঙবে না বলে আগের আকারেই ok উত্তর যায়, generated সবসময় 0।
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();
  return res.status(200).json({
    ok: true, disabled: true, ring_only: true, voice_enabled: false,
    generated: 0, reused: 0, failed: [], remaining: 0
  });
};
