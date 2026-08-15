// routes/admin.js
// API خاص بلوحة التحكم: إضافة/تعديل/حذف العقارات، وعرض العملاء المحتملين

const express = require("express");
const router = express.Router();
const {
  addProperty,
  updateProperty,
  deleteProperty,
  listProperties,
  getProperty,
  listLeads,
} = require("../db");

// حماية بسيطة بكلمة سر عبر Header: x-admin-password
function checkAuth(req, res, next) {
  const password = req.headers["x-admin-password"];
  if (password !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ error: "كلمة السر غير صحيحة" });
  }
  next();
}
router.use(checkAuth);

// ---------- العقارات ----------
router.get("/properties", (req, res) => {
  const { type, city, status } = req.query;
  res.json(listProperties({ type, city, status }));
});

router.get("/properties/:id", (req, res) => {
  const property = getProperty(req.params.id);
  if (!property) return res.status(404).json({ error: "العقار غير موجود" });
  res.json(property);
});

router.post("/properties", (req, res) => {
  const { type, title } = req.body;
  if (!type || !title) {
    return res.status(400).json({ error: "الحقلان النوع والعنوان مطلوبان" });
  }
  const id = addProperty(req.body);
  res.json({ id });
});

router.put("/properties/:id", (req, res) => {
  updateProperty(req.params.id, req.body);
  res.json({ success: true });
});

router.delete("/properties/:id", (req, res) => {
  deleteProperty(req.params.id);
  res.json({ success: true });
});

// ---------- العملاء المحتملون (Leads) ----------
router.get("/leads", (req, res) => {
  res.json(listLeads());
});

module.exports = router;
