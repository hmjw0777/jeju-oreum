// 연습용 서버: 정적 파일 + 가입·로그인 + 추천 기록 저장(json 파일). 외부 패키지 없음.
// 실행: node server.js  → http://localhost:3000/chat.html
// 데이터는 data/users.json, data/history.json 에 저장된다 (.gitignore 로 올라가지 않음).
// 배포할 때는 이 json 저장 부분을 DB(Supabase)로 바꾼다 (docs/로그인기록.md 참고).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = __dirname, DATA = path.join(ROOT, 'data'), PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.json': 'application/json;charset=utf-8', '.md': 'text/markdown;charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.css': 'text/css;charset=utf-8' };
const BLOCK = /^\/(data|proxy|scripts|tools|\.git|node_modules)(\/|$)|^\/server\.js$|^\/\./;   // 밖에서 읽으면 안 되는 곳

fs.mkdirSync(DATA, { recursive: true });
function load(f, d) { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } }
function save(f, v) { const t = path.join(DATA, f + '.tmp'); fs.writeFileSync(t, JSON.stringify(v, null, 1)); fs.renameSync(t, path.join(DATA, f)); }
let users = load('users.json', {}), history = load('history.json', []);
const sessions = new Map();                              // token -> {username, exp} (서버를 다시 켜면 로그인이 풀린다)
const fails = new Map();                                 // 로그인 연속 실패 제한

function hash(pw, salt) { return crypto.scryptSync(pw, salt, 32).toString('hex'); }
function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json;charset=utf-8' }); res.end(JSON.stringify(obj)); }
function body(req) { return new Promise(function (ok, no) { let b = ''; req.on('data', function (c) { b += c; if (b.length > 20000) { no(new Error('big')); req.destroy(); } }); req.on('end', function () { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } }); }); }
function who(req) { const m = /^Bearer (\w+)$/.exec(req.headers.authorization || ''); const s = m && sessions.get(m[1]); if (!s || s.exp < Date.now()) return null; return s.username; }
function newSession(username) { const t = crypto.randomBytes(24).toString('hex'); sessions.set(t, { username: username, exp: Date.now() + 7 * 864e5 }); return t; }

async function api(req, res, url) {
  const b = req.method === 'POST' ? await body(req) : {};
  if (url === '/api/signup' && req.method === 'POST') {
    const u = String(b.username || '').trim().toLowerCase(), p = String(b.password || '');
    if (!/^[a-z0-9_]{3,20}$/.test(u)) return send(res, 400, { error: '아이디는 영문 소문자·숫자·_ 3~20자로 해 주세요.' });
    if (p.length < 6 || p.length > 64) return send(res, 400, { error: '비밀번호는 6자 이상으로 해 주세요.' });
    if (users[u]) return send(res, 409, { error: '이미 있는 아이디입니다.' });
    const salt = crypto.randomBytes(16).toString('hex');
    users[u] = { salt: salt, hash: hash(p, salt), created: new Date().toISOString() }; save('users.json', users);
    return send(res, 200, { token: newSession(u), username: u });
  }
  if (url === '/api/login' && req.method === 'POST') {
    const u = String(b.username || '').trim().toLowerCase(), p = String(b.password || '');
    const f = fails.get(u) || { n: 0, until: 0 };
    if (f.until > Date.now()) return send(res, 429, { error: '실패가 많아 잠시 잠겼습니다. 1분 뒤 다시 해 주세요.' });
    const rec = users[u];
    const ok = rec && crypto.timingSafeEqual(Buffer.from(hash(p, rec.salt), 'hex'), Buffer.from(rec.hash, 'hex'));
    if (!ok) { f.n++; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; } fails.set(u, f); return send(res, 401, { error: '아이디나 비밀번호가 맞지 않습니다.' }); }
    fails.delete(u); return send(res, 200, { token: newSession(u), username: u });
  }
  if (url === '/api/logout' && req.method === 'POST') { const m = /^Bearer (\w+)$/.exec(req.headers.authorization || ''); if (m) sessions.delete(m[1]); return send(res, 200, { ok: true }); }
  const me = who(req);
  if (url === '/api/me') return send(res, 200, { username: me });   // 게스트면 username: null
  if (!me) return send(res, 401, { error: '로그인이 필요합니다.' });
  if (url === '/api/history' && req.method === 'POST') {
    const rec = { id: crypto.randomBytes(6).toString('hex'), username: me, at: new Date().toISOString(), type: String(b.type || '').slice(0, 20), title: String(b.title || '').slice(0, 120), conditions: b.conditions && typeof b.conditions === 'object' ? b.conditions : {}, oreumIds: Array.isArray(b.oreumIds) ? b.oreumIds.filter(Number.isInteger).slice(0, 10) : [], summary: String(b.summary || '').slice(0, 600) };
    history.push(rec); save('history.json', history); return send(res, 200, rec);
  }
  if (url === '/api/history' && req.method === 'GET') return send(res, 200, { items: history.filter(function (h) { return h.username === me; }).reverse() });   // 내 기록만
  send(res, 404, { error: '없는 주소' });
}

http.createServer(function (req, res) {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url.indexOf('/api/') === 0) return api(req, res, url).catch(function () { send(res, 400, { error: '요청을 읽을 수 없습니다.' }); });
  let p = url === '/' ? '/index.html' : url;
  if (BLOCK.test(p) || p.indexOf('..') >= 0) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(path.join(ROOT, p), function (e, d) { if (e) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(PORT, '127.0.0.1', function () { console.log('http://localhost:' + PORT + '/chat.html'); });
