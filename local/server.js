// CV Kaum Rebahan — server lokal (persisten, file JSON).
// Jalankan: node local/server.js  ->  http://127.0.0.1:3003
// Sama API-nya dengan versi Vercel (api/*.js), bedanya data tersimpan di data/.
// Di VPS nanti: jalankan file ini + systemd / PM2, tanpa tunnel.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3003;
const HOST = '127.0.0.1';
const DIR = path.join(__dirname, 'data');
fs.mkdirSync(DIR, { recursive: true });

const FILES = {
  accounts: path.join(DIR, 'accounts.json'),
  rooms: path.join(DIR, 'rooms.json'),
  messages: path.join(DIR, 'messages.json'),
};
const SEED_ROOM = { code: 'KAUM-01', name: 'CV Kaum Rebahan', createdBy: 'Kang Mandor', createdAt: new Date().toISOString() };

function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function saveJson(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

let accounts = loadJson(FILES.accounts, {});
let rooms = loadJson(FILES.rooms, { 'KAUM-01': SEED_ROOM });
let messages = loadJson(FILES.messages, { 'KAUM-01': [] });
function persist() {
  saveJson(FILES.accounts, accounts);
  saveJson(FILES.rooms, rooms);
  saveJson(FILES.messages, messages);
}

const pinHash = (pin) => crypto.createHash('sha256').update('kaum-rebahan:' + pin).digest('hex');
const makeToken = (name, pin) => {
  const secret = process.env.KAUM_SECRET || 'kaum-rebahan-secret';
  return crypto.createHash('sha256').update(`${secret}:${name}:${pinHash(pin)}`).digest('hex');
};
const validName = (n) => typeof n === 'string' && n.trim().length >= 2 && n.trim().length <= 30;
const validPin = (p) => typeof p === 'string' && /^[0-9]{4,8}$/.test(p);
const newCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
};

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 20000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
    return;
  }
  if (url.pathname === '/api/auth' && req.method === 'POST') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const pin = String(body.pin || '');
    if (!validName(name)) return json(res, 400, { error: 'Nama akun 2-30 karakter.' });
    if (!validPin(pin)) return json(res, 400, { error: 'PIN harus 4-8 angka.' });
    const hash = pinHash(pin);
    if (body.action === 'register') {
      if (accounts[name]) return json(res, 409, { error: 'Nama sudah dipakai, pilih nama lain atau Masuk.' });
      accounts[name] = { pinHash: hash, createdAt: new Date().toISOString() };
      persist();
      return json(res, 200, { ok: true, name, token: makeToken(name, pin) });
    }
    if (body.action === 'login') {
      const acc = accounts[name];
      if (!acc || acc.pinHash !== hash) return json(res, 401, { error: 'Nama atau PIN salah.' });
      return json(res, 200, { ok: true, name, token: makeToken(name, pin) });
    }
    return json(res, 400, { error: 'action harus register atau login.' });
  }
  if (url.pathname === '/api/rooms') {
    if (req.method === 'GET') return json(res, 200, { rooms: Object.values(rooms) });
    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body.action === 'create') {
        const name = String(body.name || '').trim();
        if (name.length < 2 || name.length > 40) return json(res, 400, { error: 'Nama ruangan 2-40 karakter.' });
        let code = newCode();
        while (rooms[code]) code = newCode();
        const room = { code, name, createdBy: String(body.by || 'anon').slice(0, 30), createdAt: new Date().toISOString() };
        rooms[code] = room;
        messages[code] = [];
        persist();
        return json(res, 200, { ok: true, room });
      }
      if (body.action === 'join') {
        const code = String(body.code || '').trim().toUpperCase();
        const room = rooms[code];
        if (!room) return json(res, 404, { error: 'Ruangan tidak ditemukan. Cek kodenya.' });
        return json(res, 200, { ok: true, room });
      }
      return json(res, 400, { error: 'action harus create atau join.' });
    }
  }
  if (url.pathname === '/api/messages') {
    if (req.method === 'GET') {
      const room = (url.searchParams.get('room') || 'KAUM-01').toUpperCase();
      const after = Number(url.searchParams.get('after') || 0);
      const list = (messages[room] || []).filter((m) => m.id > after).slice(-200);
      return json(res, 200, { room, messages: list });
    }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const room = String(body.room || 'KAUM-01').toUpperCase();
      const from = String(body.from || '').trim();
      const text = String(body.text || '').trim();
      if (!rooms[room]) return json(res, 404, { error: 'Ruangan tidak ditemukan.' });
      if (!from || !text) return json(res, 400, { error: 'from + text wajib.' });
      if (text.length > 2000) return json(res, 400, { error: 'Pesan max 2000 karakter.' });
      const msg = { id: Date.now(), from: from.slice(0, 30), text: text.slice(0, 2000), ts: new Date().toISOString() };
      messages[room] = messages[room] || [];
      messages[room].push(msg);
      if (messages[room].length > 500) messages[room] = messages[room].slice(-500);
      persist();
      return json(res, 200, { ok: true, msg });
    }
  }
  res.writeHead(404);
  res.end('not found');
});

server.listen(PORT, HOST, () => console.log(`CV Kaum Rebahan live http://${HOST}:${PORT} (ruangan default KAUM-01)`));
