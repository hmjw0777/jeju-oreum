// Vercel 함수 공통 도구. (이름이 _ 로 시작해서 주소로는 열리지 않는다)
// 환경 변수(Vercel > Settings > Environment Variables 에 등록):
//   SUPABASE_URL          예) https://abcd.supabase.co
//   SUPABASE_SERVICE_KEY  service_role 키 (서버에서만 쓴다. 화면 파일에 넣지 않는다)
//   SESSION_SECRET        로그인 토큰 서명용 긴 무작위 문자열
const crypto = require('crypto');

function tagged(tag) { const e = new Error(tag); e.tag = tag; return e; }   // tag 에는 비밀 값이 들어가지 않는다 (원인 분류만)
function env(name) { const v = process.env[name]; if (!v) throw tagged('env-missing:' + name); return v; }

// 값을 알려 주지 않고 형식만 검사한다 (어느 환경 변수가 잘못됐는지 알려 주기 위해)
function checkEnv() {
  const url = env('SUPABASE_URL').trim(), key = env('SUPABASE_SERVICE_KEY').trim();
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url)) throw tagged('SUPABASE_URL-format');          // 예: https://xxxx.supabase.co (따옴표·경로·공백이 있으면 안 됨)
  if (!/^[A-Za-z0-9._\-]{20,}$/.test(key)) throw tagged('SUPABASE_SERVICE_KEY-format');                      // 따옴표·공백·줄바꿈이 있으면 안 됨
  if (env('SESSION_SECRET').length < 16) throw tagged('SESSION_SECRET-short');
}
async function db(method, table, query, body, prefer) {
  checkEnv();
  let r;
  try { r = await fetch(env('SUPABASE_URL').trim().replace(/\/+$/, '') + '/rest/v1/' + table + (query ? '?' + query : ''), {
    method: method,
    headers: Object.assign({ apikey: env('SUPABASE_SERVICE_KEY').trim(), Authorization: 'Bearer ' + env('SUPABASE_SERVICE_KEY').trim(), 'Content-Type': 'application/json' }, prefer ? { Prefer: prefer } : {}),
    body: body ? JSON.stringify(body) : undefined
  }); } catch (e) { if (e.tag) throw e; throw tagged('db-unreachable'); }
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  return { ok: r.ok, status: r.status, data: data };
}

function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 32).toString('hex'); }
function b64(s) { return Buffer.from(s).toString('base64url'); }
// 서버에 저장하지 않는 서명 토큰: 아이디.만료.서명
function sign(username) {
  const p = b64(JSON.stringify({ u: username, e: Date.now() + 7 * 864e5 }));
  return p + '.' + crypto.createHmac('sha256', env('SESSION_SECRET')).update(p).digest('base64url');
}
function verify(req) {
  const m = /^Bearer ([\w-]+\.[\w-]+)$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const parts = m[1].split('.');
  const good = crypto.createHmac('sha256', env('SESSION_SECRET')).update(parts[0]).digest('base64url');
  const a = Buffer.from(parts[1]), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(parts[0], 'base64url').toString()); return p.e > Date.now() ? p.u : null; } catch (e) { return null; }
}
function bodyOf(req) { const b = req.body; if (b && typeof b === 'object') return b; try { return JSON.parse(b || '{}'); } catch (e) { return {}; } }
function wrap(fn) {
  return async function (req, res) {
    try { await fn(req, res); }
    catch (e) { console.error(e); res.status(500).json({ error: '서버 설정 또는 DB 연결에 문제가 있습니다.', code: e.tag || 'internal' }); }   // 자세한 원인은 Vercel 로그에만
  };
}
module.exports = { db, hashPw, sign, verify, bodyOf, wrap, crypto };
