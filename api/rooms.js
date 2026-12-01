// GET  /api/rooms -> daftar ruangan
// POST /api/rooms { action: "create", name, token, by } atau { action: "join", code }
const S = require('./_store');

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
  });
}

module.exports = async (req, res) => {
  const data = await S.load();
  if (req.method === 'GET') {
    return json(res, 200, { rooms: Object.values(data.rooms) });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'GET/POST only' });
  const body = await readBody(req);

  if (body.action === 'create') {
    const name = String(body.name || '').trim();
    if (name.length < 2 || name.length > 40) return json(res, 400, { error: 'Nama ruangan 2-40 karakter.' });
    let code = S.newCode();
    while (data.rooms[code]) code = S.newCode();
    const room = { code, name, createdBy: String(body.by || 'anon').slice(0, 30), createdAt: new Date().toISOString() };
    data.rooms[code] = room;
    data.messages[code] = [];
    await S.save(data);
    return json(res, 200, { ok: true, room });
  }
  if (body.action === 'join') {
    const code = String(body.code || '').trim().toUpperCase();
    if (!S.validCode(code)) return json(res, 400, { error: 'Kode ruangan tidak valid.' });
    const room = data.rooms[code];
    if (!room) return json(res, 404, { error: 'Ruangan tidak ditemukan. Cek kodenya.' });
    return json(res, 200, { ok: true, room });
  }
  return json(res, 400, { error: 'action harus create atau join.' });
};
