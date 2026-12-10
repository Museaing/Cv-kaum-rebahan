// Store bersama untuk API serverless Vercel.
// Default: memori (cukup untuk pemakaian tim kecil; bisa reset saat cold start).
// Permanen: pasang Vercel KV (Upstash) di project Vercel, lalu set env
// KV_REST_API_URL + KV_REST_API_TOKEN — store otomatis pindah ke KV.
// Update 2 Des 2026: dukung juga UPSTASH_REDIS_REST_URL/TOKEN (nama env
// integrasi Upstash for Redis di Vercel). KV wajib aktif — tanpa KV,
// tiap instance serverless punya memori sendiri (split-brain).
// Update 10 Des 2026 (diagnosis outage 8-10 Des 2026): tulis ke KV yang
// gagal SEBELUMNYA DIAM-DIAM diabaikan — POST balik ok:true padahal pesan
// tidak tersimpan, dan GET balik store kosong tanpa jejak. Sekarang:
//  - kvGet/kvGetMeta mencatat status baca terakhir (found/missing/error/invalid)
//  - kvSet/kvSetMeta/save mengembalikan boolean sukses; POST yang gagal
//    menyimpan sekarang balik 500 (bukan ok:true palsu)
//  - GET /api/messages menyertakan diag {mode,key,meta} supaya kegagalan
//    store bisa dilihat dari luar tanpa akses dashboard Vercel/Upstash.
const crypto = require('crypto');

const SEED_ROOM = { code: 'KAUM-01', name: 'CV Kaum Rebahan', createdBy: 'Kang Mandor', createdAt: new Date().toISOString() };

function blank() {
  return { accounts: {}, rooms: { 'KAUM-01': SEED_ROOM }, messages: { 'KAUM-01': [] } };
}

const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'kaum-rebahan-v1';

// Status baca terakhir, untuk diag di GET (hanya kata status + kode HTTP +
// teks error Upstash yang dipotong — tidak membocorkan kredensial/isi pesan).
const lastStatus = { key: 'unknown', meta: 'unknown', keyHttp: 0, metaHttp: 0, keyErr: '', metaErr: '' };
function diag() {
  return { mode: (KV_URL && KV_TOKEN) ? 'kv' : 'memory', key: lastStatus.key, meta: lastStatus.meta, keyHttp: lastStatus.keyHttp, metaHttp: lastStatus.metaHttp, keyErr: lastStatus.keyErr, metaErr: lastStatus.metaErr };
}

async function kvGet() {
  let j;
  try {
    const r = await fetch(`${KV_URL}/get/${KEY}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    lastStatus.keyHttp = r.status;
    j = await r.json();
  } catch { lastStatus.key = 'error'; lastStatus.keyHttp = 0; lastStatus.keyErr = 'fetch-failed'; return blank(); }
  if (!j || j.error || !j.result) {
    lastStatus.key = j && j.error ? 'error' : 'missing';
    lastStatus.keyErr = j && j.error ? String(j.error).slice(0, 120) : '';
    return blank();
  }
  try {
    const parsed = JSON.parse(j.result);
    // Bentuk data harus lengkap; kalau isinya bukan store kita (mis. sisa
    // format lama yang salah), anggap kosong supaya self-healing.
    if (parsed && typeof parsed === 'object' && parsed.rooms && parsed.messages && parsed.accounts) {
      lastStatus.key = 'found';
      return parsed;
    }
    lastStatus.key = 'invalid';
    return blank();
  } catch { lastStatus.key = 'invalid'; return blank(); }
}
async function kvSet(data) {
  // Upstash REST /set menyimpan BODY apa adanya sebagai value — kirim
  // langsung string JSON data (jangan dibungkus {value: ...}).
  try {
    const r = await fetch(`${KV_URL}/set/${KEY}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const j = await r.json().catch(() => ({}));
    return r.ok && !j.error;
  } catch { return false; }
}

// Meta ringan (beberapa puluh byte): penanda pesan terakhir per store.
// 3 Des 2026: bandwidth KV jebol 12 GB/10 GB/bulan dan database di-suspend
// karena SETIAP request GET memuat SELURUH store (264 KB) dari KV —
// polling tiap 3 detik x beberapa client = ~36x muat penuh/menit.
// Dengan meta, GET biasa cuma baca key kecil ini; store penuh cuma dimuat
// kalau memang ada pesan baru (meta.lastId > after).
const META_KEY = 'kaum-rebahan-v1:meta';
async function kvGetMeta() {
  try {
    const r = await fetch(`${KV_URL}/get/${META_KEY}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
    lastStatus.metaHttp = r.status;
    const j = await r.json();
    if (!j || j.error || !j.result) {
      lastStatus.meta = j && j.error ? 'error' : 'missing';
      lastStatus.metaErr = j && j.error ? String(j.error).slice(0, 120) : '';
      return null;
    }
    const m = JSON.parse(j.result);
    if (m && typeof m.lastId === 'number') { lastStatus.meta = 'found'; return m; }
    lastStatus.meta = 'invalid';
    return null;
  } catch { lastStatus.meta = 'error'; lastStatus.metaHttp = 0; lastStatus.metaErr = 'fetch-failed'; return null; }
}
async function kvSetMeta(meta) {
  try {
    const r = await fetch(`${KV_URL}/set/${META_KEY}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(meta),
    });
    const j = await r.json().catch(() => ({}));
    return r.ok && !j.error;
  } catch { return false; }
}

// GET hemat bandwidth: kembalikan pesan baru saja (id > after).
// Tanpa KV (mode memori lokal) perilakunya sama seperti dulu.
async function loadMessagesAfter(room, after) {
  if (KV_URL && KV_TOKEN) {
    const meta = await kvGetMeta();
    if (meta && meta.lastId <= after) return { messages: [], total: meta.count || 0, lastId: meta.lastId };
    const data = await kvGet();
    const all = data.messages[room] || [];
    const list = all.filter((m) => m.id > after).slice(-200);
    const lastId = all.length ? all[all.length - 1].id : 0;
    if (!meta || meta.lastId !== lastId) await kvSetMeta({ lastId, count: all.length, updatedAt: new Date().toISOString() });
    return { messages: list, total: all.length, lastId };
  }
  const data = await load();
  const all = data.messages[room] || [];
  return { messages: all.filter((m) => m.id > after).slice(-200), total: all.length, lastId: all.length ? all[all.length - 1].id : 0 };
}
async function saveMessageMeta(lastId, count) {
  if (KV_URL && KV_TOKEN) return kvSetMeta({ lastId, count, updatedAt: new Date().toISOString() });
  return true;
}

async function load() {
  if (KV_URL && KV_TOKEN) return kvGet();
  if (!globalThis.__kaumStore) globalThis.__kaumStore = blank();
  return globalThis.__kaumStore;
}
async function save(data) {
  if (KV_URL && KV_TOKEN) return kvSet(data);
  globalThis.__kaumStore = data;
  return true;
}

function pinHash(pin) {
  return crypto.createHash('sha256').update('kaum-rebahan:' + pin).digest('hex');
}
function makeToken(name, pin) {
  const secret = process.env.KAUM_SECRET || 'kaum-rebahan-secret';
  return crypto.createHash('sha256').update(`${secret}:${name}:${pinHash(pin)}`).digest('hex');
}
function validName(n) { return typeof n === 'string' && n.trim().length >= 2 && n.trim().length <= 30; }
function validPin(p) { return typeof p === 'string' && /^[0-9]{4,8}$/.test(p); }
function validCode(c) { return typeof c === 'string' && /^[A-Z0-9-]{4,12}$/.test(c); }
function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

module.exports = { load, save, pinHash, makeToken, validName, validPin, validCode, newCode, blank, loadMessagesAfter, saveMessageMeta, diag };
