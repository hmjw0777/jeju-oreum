const L = require('./_lib');
module.exports = L.wrap(async function (req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 됩니다.' });
  const b = L.bodyOf(req), u = String(b.username || '').trim().toLowerCase(), p = String(b.password || '');
  if (!/^[a-z0-9_]{3,20}$/.test(u)) return res.status(401).json({ error: '아이디나 비밀번호가 맞지 않습니다.' });
  const r = await L.db('GET', 'users', 'username=eq.' + encodeURIComponent(u) + '&select=*');
  if (!r.ok) throw Object.assign(new Error('db'), { tag: 'db-http-' + r.status });
  const rec = r.data && r.data[0];
  if (rec && rec.locked_until && new Date(rec.locked_until) > new Date()) return res.status(429).json({ error: '실패가 많아 잠시 잠겼습니다. 1분 뒤 다시 해 주세요.' });
  const ok = rec && L.crypto.timingSafeEqual(Buffer.from(L.hashPw(p, rec.salt), 'hex'), Buffer.from(rec.hash, 'hex'));
  if (!ok) {
    if (rec) {   // 연속 5번 실패하면 1분 잠금 (서버리스는 메모리가 없으니 DB에 기록)
      const n = (rec.fail_count || 0) + 1;
      await L.db('PATCH', 'users', 'username=eq.' + encodeURIComponent(u), n >= 5 ? { fail_count: 0, locked_until: new Date(Date.now() + 60000).toISOString() } : { fail_count: n });
    }
    return res.status(401).json({ error: '아이디나 비밀번호가 맞지 않습니다.' });
  }
  if (rec.fail_count) await L.db('PATCH', 'users', 'username=eq.' + encodeURIComponent(u), { fail_count: 0 });
  res.status(200).json({ token: L.sign(u), username: u });
});
