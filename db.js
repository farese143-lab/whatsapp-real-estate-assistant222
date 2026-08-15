// db.js
// قاعدة بيانات محلية (SQLite) لتخزين العقارات والعملاء المحتملين ومحادثاتهم.
// لا تحتاج سيرفر قاعدة بيانات منفصل، تُخزَّن في ملف data/database.sqlite

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

const dataDir = path.join(__dirname, "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "database.sqlite");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");

// ---------- إنشاء الجداول ----------
db.exec(`
CREATE TABLE IF NOT EXISTS properties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,              -- ارض | شقة | فيلا | بيت | تجاري ...
  title TEXT NOT NULL,             -- عنوان مختصر للعقار
  city TEXT,
  district TEXT,                   -- الحي
  price REAL,
  area REAL,                       -- المساحة بالمتر المربع
  rooms INTEGER,                   -- عدد الغرف (لو ينطبق)
  status TEXT DEFAULT 'متاح',      -- متاح | محجوز | مباع
  description TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE NOT NULL,      -- رقم واتساب العميل
  name TEXT,
  interest_type TEXT,              -- نوع العقار اللي يبحث عنه
  budget REAL,
  city TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  role TEXT NOT NULL,              -- user | assistant
  content TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

// ---------- دوال العقارات ----------
function addProperty(p) {
  const stmt = db.prepare(`
    INSERT INTO properties (type, title, city, district, price, area, rooms, status, description)
    VALUES (@type, @title, @city, @district, @price, @area, @rooms, @status, @description)
  `);
  const info = stmt.run({
    type: p.type,
    title: p.title,
    city: p.city || null,
    district: p.district || null,
    price: p.price || null,
    area: p.area || null,
    rooms: p.rooms || null,
    status: p.status || "متاح",
    description: p.description || null,
  });
  return info.lastInsertRowid;
}

function updateProperty(id, p) {
  const stmt = db.prepare(`
    UPDATE properties SET
      type=@type, title=@title, city=@city, district=@district,
      price=@price, area=@area, rooms=@rooms, status=@status, description=@description
    WHERE id=@id
  `);
  stmt.run({ ...p, id });
}

function deleteProperty(id) {
  db.prepare(`DELETE FROM properties WHERE id=?`).run(id);
}

function listProperties(filters = {}) {
  let query = `SELECT * FROM properties WHERE 1=1`;
  const params = {};

  if (filters.type) {
    query += ` AND type = @type`;
    params.type = filters.type;
  }
  if (filters.city) {
    query += ` AND city LIKE @city`;
    params.city = `%${filters.city}%`;
  }
  if (filters.status) {
    query += ` AND status = @status`;
    params.status = filters.status;
  }
  if (filters.max_price) {
    query += ` AND price <= @max_price`;
    params.max_price = filters.max_price;
  }
  if (filters.min_rooms) {
    query += ` AND rooms >= @min_rooms`;
    params.min_rooms = filters.min_rooms;
  }
  query += ` ORDER BY created_at DESC`;
  return db.prepare(query).all(params);
}

function getProperty(id) {
  return db.prepare(`SELECT * FROM properties WHERE id=?`).get(id);
}

// ---------- دوال العملاء المحتملين (Leads) ----------
function upsertLead(phone, fields = {}) {
  const existing = db.prepare(`SELECT * FROM leads WHERE phone=?`).get(phone);
  if (existing) {
    const merged = { ...existing, ...fields };
    db.prepare(`
      UPDATE leads SET name=@name, interest_type=@interest_type, budget=@budget,
        city=@city, notes=@notes, updated_at=datetime('now')
      WHERE phone=@phone
    `).run({ ...merged, phone });
  } else {
    db.prepare(`
      INSERT INTO leads (phone, name, interest_type, budget, city, notes)
      VALUES (@phone, @name, @interest_type, @budget, @city, @notes)
    `).run({
      phone,
      name: fields.name || null,
      interest_type: fields.interest_type || null,
      budget: fields.budget || null,
      city: fields.city || null,
      notes: fields.notes || null,
    });
  }
}

function listLeads() {
  return db.prepare(`SELECT * FROM leads ORDER BY updated_at DESC`).all();
}

// ---------- دوال المحادثات (لإعطاء الذكاء الاصطناعي ذاكرة) ----------
function addMessage(phone, role, content) {
  db.prepare(`INSERT INTO messages (phone, role, content) VALUES (?, ?, ?)`).run(phone, role, content);
}

function getConversation(phone, limit = 20) {
  const rows = db.prepare(`
    SELECT role, content FROM messages WHERE phone=?
    ORDER BY id DESC LIMIT ?
  `).all(phone, limit);
  return rows.reverse(); // نرجعها بالترتيب الزمني الصحيح
}

module.exports = {
  db,
  addProperty,
  updateProperty,
  deleteProperty,
  listProperties,
  getProperty,
  upsertLead,
  listLeads,
  addMessage,
  getConversation,
};
