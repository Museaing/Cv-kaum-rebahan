// Store bersama untuk API serverless Vercel.
// Default: memori (cukup untuk pemakaian tim kecil; bisa reset saat cold start).
// Permanen: pasang Vercel KV (Upstash) di project Vercel, lalu set env
// KV_REST_API_URL + KV_REST_API_TOKEN — store otomatis pindah ke KV.
// Update 2 Des 2026: dukung juga UPSTASH_REDIS_REST_URL/TOKEN (nama env
// integrasi Upstash for Redis di Vercel). KV wajib aktif — tanpa KV,
// tiap instance serverless punya memori sendiri (split-brain).
const crypto = require('crypto');

const SEED_ROOM = { code: 'KAUM-01', name: 'CV Kaum Rebahan', createdBy: 'Kang Mandor', createdAt: new Date().toISOString() };

function blank() {
  return { accounts: {}, rooms: { 'KAUM-01': SEED_ROOM }, messages: { 'KAUM-01': [] } };
}

const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'kaum-rebahan-v1';

async function kvGet() {
  const r = await fetch(`${KV_URL}/get/${KEY}`, { headers: { Authorization: `Bearer ${KV_TOKEN}` } });
  const j = await r.json();
  if (!j.result) return blank();
  try {
    const parsed = JSON.parse(j.result);
    // Bentuk data harus lengkap; kalau isinya bukan store kita (mis. sisa
    // format lama yang salah), anggap kosong supaya self-healing.
    if (parsed && typeof parsed === 'object' && parsed.rooms && parsed.messages && parsed.accounts) return parsed;
    return blank();
  } catch { return blank(); }
}
async function kvSet(data) {
  // Upstash REST /set menyimpan BODY apa adanya sebagai value — kirim
  // langsung string JSON data (jangan dibungkus {value: ...}).
  await fetch(`${KV_URL}/set/${KEY}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

async function load() {
  if (KV_URL && KV_TOKEN) return kvGet();
  if (!globalThis.__kaumStore) globalThis.__kaumStore = blank();
  return globalThis.__kaumStore;
}
async function save(data) {
  if (KV_URL && KV_TOKEN) { await kvSet(data); return; }
  globalThis.__kaumStore = data;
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

module.exports = { load, save, pinHash, makeToken, validName, validPin, validCode, newCode, blank };
