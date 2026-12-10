// POST /api/auth { action: "register"|"login", name, pin }
// PIN disimpan sebagai hash SHA-256, tidak pernah plaintext.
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
  if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
  const body = await readBody(req);
  const name = String(body.name || '').trim();
  const pin = String(body.pin || '');
  if (!S.validName(name)) return json(res, 400, { error: 'Nama akun 2-30 karakter.' });
  if (!S.validPin(pin)) return json(res, 400, { error: 'PIN harus 4-8 angka.' });

  const data = await S.load();
  const hash = S.pinHash(pin);

  if (body.action === 'register') {
    if (data.accounts[name]) return json(res, 409, { error: 'Nama sudah dipakai, pilih nama lain atau Masuk.' });
    data.accounts[name] = { pinHash: hash, createdAt: new Date().toISOString() };
    const saved = await S.save(data);
    if (!saved) return json(res, 500, { error: 'Gagal menyimpan akun (store tidak bisa ditulis).' });
    return json(res, 200, { ok: true, name, token: S.makeToken(name, pin) });
  }
  if (body.action === 'login') {
    const acc = data.accounts[name];
    if (!acc || acc.pinHash !== hash) return json(res, 401, { error: 'Nama atau PIN salah.' });
    return json(res, 200, { ok: true, name, token: S.makeToken(name, pin) });
  }
  return json(res, 400, { error: 'action harus register atau login.' });
};
