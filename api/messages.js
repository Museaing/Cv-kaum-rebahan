// GET  /api/messages?room=KAUM-01&after=0 -> pesan terbaru (max 200)
// POST /api/messages { room, from, text }
const S = require('./_store');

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

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    const room = (url.searchParams.get('room') || 'KAUM-01').toUpperCase();
    const after = Number(url.searchParams.get('after') || 0);
    const r = await S.loadMessagesAfter(room, after);
    return json(res, 200, { room, messages: r.messages, total: r.total, lastId: r.lastId });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'GET/POST only' });
  const data = await S.load();
  const body = await readBody(req);
  const room = String(body.room || 'KAUM-01').toUpperCase();
  const from = String(body.from || '').trim();
  const text = String(body.text || '').trim();
  if (!data.rooms[room]) return json(res, 404, { error: 'Ruangan tidak ditemukan.' });
  if (!from || !text) return json(res, 400, { error: 'from + text wajib.' });
  if (text.length > 2000) return json(res, 400, { error: 'Pesan max 2000 karakter.' });
  const msg = { id: Date.now(), from: from.slice(0, 30), text: text.slice(0, 2000), ts: new Date().toISOString() };
  data.messages[room] = data.messages[room] || [];
  data.messages[room].push(msg);
  if (data.messages[room].length > 500) data.messages[room] = data.messages[room].slice(-500);
  await S.save(data);
  await S.saveMessageMeta(msg.id, data.messages[room].length);
  return json(res, 200, { ok: true, msg });
};
