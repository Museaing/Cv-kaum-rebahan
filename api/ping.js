// Tes diagnostik: tanpa require apa pun.
module.exports = async (req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, node: process.version }));
};
