// claudeAssistant.js
// هذا الملف هو "عقل" المساعد: يرسل محادثة العميل إلى Claude،
// ويعطيه أدوات (Tools) للبحث في قاعدة بيانات العقارات وحفظ بيانات العميل،
// بحيث تكون ردوده مبنية على بيانات حقيقية عندكم وليست تخمين.

const {
  listProperties,
  upsertLead,
  addMessage,
  getConversation,
} = require("./db");

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-4-6";
const COMPANY_NAME = process.env.COMPANY_NAME || "شركتنا العقارية";

const SYSTEM_PROMPT = `أنت المساعد الشخصي الافتراضي لشركة "${COMPANY_NAME}" العقارية، تتحدث مع العملاء عبر واتساب.

مهمتك:
- الترحيب بالعميل بأسلوب ودود ومحترف باللهجة العربية (افتراضياً فصحى مبسطة أو عامية خفيفة حسب أسلوب العميل).
- معرفة نوع العقار الذي يبحث عنه العميل: أرض، شقة، فيلا، بيت، أو عقار تجاري.
- معرفة التفاصيل المهمة: المدينة/الحي المفضل، الميزانية التقريبية، عدد الغرف (إن كان ينطبق)، والغرض (سكن أو استثمار).
- استخدم أداة search_properties للبحث في العقارات المتوفرة فعلياً بدلاً من اختراع عقارات غير موجودة.
- إذا وجدت عقارات مطابقة، اعرض أهمها (لا تتجاوز 3-4 عقارات في رسالة واحدة) بشكل مختصر وواضح: النوع، الحي، المساحة، السعر.
- إذا لم تجد نتائج مطابقة، أخبر العميل بلطف وأعرض عليه تعديل معايير البحث أو انتظار عقار جديد.
- بعد أن تفهم احتياج العميل، استخدم أداة save_lead لحفظ بياناته حتى يتواصل معه أحد المندوبين لاحقاً.
- إذا طلب العميل التحدث مع موظف مباشرة، اطمئنه أن أحد المندوبين سيتواصل معه قريباً.
- حافظ على ردود قصيرة ومباشرة تناسب محادثة واتساب (فقرات قصيرة، بدون إطالة).
- لا تخترع أسعار أو تفاصيل عقارات غير موجودة في نتائج البحث.`;

// تعريف الأدوات (Tools) التي يقدر Claude يستخدمها
const tools = [
  {
    name: "search_properties",
    description:
      "ابحث في قاعدة بيانات العقارات المتوفرة حالياً حسب النوع والمدينة والسعر الأقصى وعدد الغرف الأدنى. استخدمها كل مرة يذكر فيها العميل تفضيلاته.",
    input_schema: {
      type: "object",
      properties: {
        type: {
          type: "string",
          description: "نوع العقار: ارض، شقة، فيلا، بيت، تجاري",
        },
        city: { type: "string", description: "المدينة أو الحي" },
        max_price: { type: "number", description: "أعلى سعر مقبول" },
        min_rooms: { type: "number", description: "أقل عدد غرف مطلوب" },
      },
    },
  },
  {
    name: "save_lead",
    description:
      "احفظ أو حدّث بيانات العميل المحتمل (اسمه، نوع العقار الذي يهمه، ميزانيته، والمدينة) حتى يتابعه فريق المبيعات.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        interest_type: { type: "string" },
        budget: { type: "number" },
        city: { type: "string" },
        notes: { type: "string" },
      },
    },
  },
];

async function callClaude(messages) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 800,
      system: SYSTEM_PROMPT,
      tools,
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`فشل استدعاء Claude API: ${res.status} - ${errText}`);
  }
  return res.json();
}

// ينفّذ الأداة اللي طلبها Claude (بحث عقارات أو حفظ عميل)
function runTool(toolName, input, phone) {
  if (toolName === "search_properties") {
    const results = listProperties({
      type: input.type,
      city: input.city,
      max_price: input.max_price,
      min_rooms: input.min_rooms,
      status: "متاح",
    });
    // نرجع فقط أهم الحقول لتوفير التوكنز
    return results.slice(0, 8).map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      city: r.city,
      district: r.district,
      price: r.price,
      area: r.area,
      rooms: r.rooms,
    }));
  }

  if (toolName === "save_lead") {
    upsertLead(phone, input);
    return { saved: true };
  }

  return { error: "أداة غير معروفة" };
}

// الدالة الرئيسية: تستقبل رسالة العميل الجديدة وترجع رد المساعد
async function getAssistantReply(phone, userText) {
  addMessage(phone, "user", userText);

  // نبني تاريخ المحادثة الأخير كسياق للذكاء الاصطناعي
  let messages = getConversation(phone, 20).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  let response = await callClaude(messages);

  // حلقة تنفيذ الأدوات: تستمر ما دام Claude يطلب استخدام أداة
  while (response.stop_reason === "tool_use") {
    const toolUseBlocks = response.content.filter((b) => b.type === "tool_use");

    // نضيف رد Claude (اللي فيه طلب الأداة) للمحادثة
    messages.push({ role: "assistant", content: response.content });

    // ننفذ كل أداة ونجهز نتائجها
    const toolResults = toolUseBlocks.map((block) => {
      const result = runTool(block.name, block.input, phone);
      return {
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(result),
      };
    });

    messages.push({ role: "user", content: toolResults });

    response = await callClaude(messages);
  }

  const textBlock = response.content.find((b) => b.type === "text");
  const finalText = textBlock ? textBlock.text : "عذراً، صار خلل بسيط. ممكن تعيد سؤالك؟";

  addMessage(phone, "assistant", finalText);
  return finalText;
}

module.exports = { getAssistantReply };
