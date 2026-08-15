// server.js
// نقطة تشغيل المشروع: يشغّل ويبهوك واتساب + API لوحة التحكم + يقدّم واجهة لوحة التحكم

require("dotenv").config();
const express = require("express");
const path = require("path");

const { sendWhatsAppMessage, parseIncomingMessage } = require("./whatsapp");
const { getAssistantReply } = require("./claudeAssistant");
const adminRoutes = require("./routes/admin");

const app = express();
app.use(express.json());

// يقدّم ملفات لوحة التحكم (public/admin.html وغيرها)
app.use(express.static(path.join(__dirname, "public")));

// ============ 1) التحقق من الويبهوك (خطوة إعداد لمرة واحدة من Meta) ============
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    console.log("تم التحقق من الويبهوك بنجاح ✅");
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// ============ 2) استقبال رسائل واتساب الجديدة ============
app.post("/webhook", async (req, res) => {
  // نرد فوراً على واتساب عشان ما يعيد إرسال نفس الطلب
  res.sendStatus(200);

  const incoming = parseIncomingMessage(req.body);
  if (!incoming) return;

  const { from, text } = incoming;
  console.log(`رسالة جديدة من ${from}: ${text}`);

  try {
    const reply = await getAssistantReply(from, text);
    await sendWhatsAppMessage(from, reply);
  } catch (err) {
    console.error("خطأ أثناء معالجة الرسالة:", err);
    await sendWhatsAppMessage(
      from,
      "عذراً، صار خلل تقني بسيط. فريقنا سيتواصل معك قريباً."
    );
  }
});

// ============ 3) مسارات لوحة التحكم (إدارة العقارات) ============
app.use("/api/admin", adminRoutes);

// أي مسار غير معروف داخل الواجهة يرجّع لوحة التحكم (SPA بسيطة)
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 السيرفر يعمل على المنفذ ${PORT}`);
  console.log(`لوحة التحكم: http://localhost:${PORT}`);
  console.log(`رابط الويبهوك (لإعداده في Meta): https://YOUR_DOMAIN/webhook`);
});
