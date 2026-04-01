const express  = require('express');
const path     = require('path');
const mongoose = require('mongoose');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── اتصال به MongoDB Atlas ──
const dbUrl = process.env.MONGODB_URI;
if (!dbUrl) {
  console.error('❌ MONGODB_URI تنظیم نشده!');
  process.exit(1);
}

mongoose.connect(dbUrl)
  .then(() => console.log('✅ دیتابیس وصل شد'))
  .catch(err => { console.error('❌ خطا:', err.message); process.exit(1); });

mongoose.connection.on('disconnected', () => console.warn('⚠️ MongoDB قطع شد'));
mongoose.connection.on('reconnected',  () => console.log('🔄 MongoDB دوباره وصل شد'));

// ── Schema ──
// از String برای value استفاده می‌کنیم نه Mixed
// چون Mixed با nested objects مشکل markModified دارد
const storeSchema = new mongoose.Schema({
  key:       { type: String, required: true, unique: true },
  valueStr:  { type: String, required: true },  // JSON string — بدون مشکل Mixed
  updatedAt: { type: Date, default: Date.now }
});
const Store = mongoose.model('Store', storeSchema);

// ── توابع کمکی ──
async function dbGet(key) {
  const doc = await Store.findOne({ key }).lean();
  if (!doc) return null;
  try { return JSON.parse(doc.valueStr); } catch(e) { return null; }
}

async function dbSave(key, value) {
  const valueStr = JSON.stringify(value);
  const now = new Date();
  // findOneAndUpdate با upsert — مطمئن‌ترین روش
  await Store.findOneAndUpdate(
    { key },
    { key, valueStr, updatedAt: now },
    { upsert: true, new: true }
  );
  return now.toISOString();
}

// ── API Routes ──
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    mongoConnected: mongoose.connection.readyState === 1,
    mongoState: ['disconnected','connected','connecting','disconnecting'][mongoose.connection.readyState]
  });
});

app.get('/api/db', async (req, res) => {
  try {
    const data = await dbGet('mainDB');
    res.json({ ok: true, data });
  } catch (e) {
    console.error('خطای خواندن:', e.message);
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.post('/api/db', async (req, res) => {
  try {
    if (!req.body || !req.body.data) {
      return res.status(400).json({ ok: false, error: 'no data' });
    }
    const savedAt = await dbSave('mainDB', req.body.data);
    console.log('✅ ذخیره شد:', savedAt);
    res.json({ ok: true, lastSaved: savedAt });
  } catch (e) {
    console.error('❌ خطای ذخیره:', e.message);
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/logo', async (req, res) => {
  try {
    const logo = await dbGet('logo');
    res.json({ ok: true, logo: logo || '' });
  } catch (e) {
    res.json({ ok: true, logo: '' });
  }
});

app.post('/api/logo', async (req, res) => {
  try {
    await dbSave('logo', req.body.logo || '');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// تست مستقیم ذخیره — برای debug
app.get('/api/test-save', async (req, res) => {
  try {
    const testData = { test: true, time: new Date().toISOString() };
    await dbSave('testKey', testData);
    const back = await dbGet('testKey');
    res.json({ ok: true, saved: testData, retrieved: back, match: JSON.stringify(testData)===JSON.stringify(back) });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 سرور در پورت ${PORT} اجرا شد`);
  console.log(`🗄️  MongoDB: ${dbUrl.substring(0, 35)}...`);
});
