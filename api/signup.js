const L = require('./_lib');
module.exports = L.wrap(async function (req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 됩니다.' });
  const b = L.bodyOf(req), u = String(b.username || '').trim().toLowerCase(), p = String(b.password || '');
  if (!/^[a-z0-9_]{3,20}$/.test(u)) return res.status(400).json({ error: '아이디는 영문 소문자·숫자·_ 3~20자로 해 주세요.' });
  if (p.length < 6 || p.length > 64) return res.status(400).json({ error: '비밀번호는 6자 이상으로 해 주세요.' });
  const salt = L.crypto.randomBytes(16).toString('hex');
  const r = await L.db('POST', 'users', '', { username: u, salt: salt, hash: L.hashPw(p, salt) }, 'return=minimal');
  if (r.status === 409) return res.status(409).json({ error: '이미 있는 아이디입니다.' });
  if (!r.ok) throw new Error('signup db ' + r.status + ' ' + JSON.stringify(r.data));
  res.status(200).json({ token: L.sign(u), username: u });
});
