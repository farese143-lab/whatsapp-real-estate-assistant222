// whatsapp.js
// دوال التعامل مع WhatsApp Cloud API (إرسال واستقبال الرسائل)

const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const API_VERSION = "v20.0";

async function sendWhatsAppMessage(to, text) {
  const url = `https://graph.facebook.com/${API_VERSION}/${PHONE_NUMBER_ID}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.error("فشل إرسال رسالة واتساب:", res.status, errText);
  }
  return res.ok;
}

// يستخرج نص الرسالة ورقم المرسل من جسم الويبهوك القادم من واتساب
function parseIncomingMessage(body) {
  try {
    const entry = body.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;
    const message = value?.messages?.[0];

    if (!message) return null;

    const from = message.from; // رقم المرسل
    let text = null;

    if (message.type === "text") {
      text = message.text.body;
    } else if (message.type === "interactive") {
      // في حال الرد كان بالضغط على زر أو قائمة
      text =
        message.interactive?.button_reply?.title ||
        message.interactive?.list_reply?.title ||
        null;
    }

    if (!text) return null;
    return { from, text };
  } catch (err) {
    console.error("خطأ في قراءة رسالة واتساب:", err);
    return null;
  }
}

module.exports = { sendWhatsAppMessage, parseIncomingMessage };
