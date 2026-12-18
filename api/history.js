const L = require('./_lib');
module.exports = L.wrap(async function (req, res) {
  const me = L.verify(req);
  if (!me) return res.status(401).json({ error: '로그인이 필요합니다.' });
  if (req.method === 'POST') {
    const b = L.bodyOf(req);
    const rec = { username: me, type: String(b.type || '').slice(0, 20), title: String(b.title || '').slice(0, 120), conditions: b.conditions && typeof b.conditions === 'object' ? b.conditions : {}, oreum_ids: Array.isArray(b.oreumIds) ? b.oreumIds.filter(Number.isInteger).slice(0, 10) : [], summary: String(b.summary || '').slice(0, 600) };
    const r = await L.db('POST', 'history', '', rec, 'return=representation');
    if (!r.ok) throw Object.assign(new Error('db'), { tag: 'db-http-' + r.status });
    const h = r.data[0];
    return res.status(200).json({ id: h.id, username: h.username, at: h.at, type: h.type, title: h.title, conditions: h.conditions, oreumIds: h.oreum_ids, summary: h.summary });
  }
  if (req.method === 'GET') {
    const r = await L.db('GET', 'history', 'username=eq.' + encodeURIComponent(me) + '&order=at.desc&limit=100&select=*');   // 내 기록만
    if (!r.ok) throw Object.assign(new Error('db'), { tag: 'db-http-' + r.status });
    return res.status(200).json({ items: r.data.map(function (h) { return { id: h.id, at: h.at, type: h.type, title: h.title, conditions: h.conditions, oreumIds: h.oreum_ids, summary: h.summary }; }) });
  }
  res.status(405).json({ error: '허용되지 않은 방식' });
});
