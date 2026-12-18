// 연습 때 쌓은 data/users.json, data/history.json 을 Supabase 로 옮긴다. (한 번만 실행)
// 사용: PowerShell 에서 환경 변수를 이 창에만 잡고 실행한다 (파일에 키를 적지 않는다)
//   $env:SUPABASE_URL="https://xxxx.supabase.co"; $env:SUPABASE_SERVICE_KEY="(service_role 키)"; node tools/migrate-json-to-supabase.js
const fs = require('fs'), path = require('path');
const URL = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_KEY;
if (!URL || !KEY) { console.error('SUPABASE_URL 과 SUPABASE_SERVICE_KEY 환경 변수가 필요합니다.'); process.exit(1); }
function read(f, d) { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', f), 'utf8')); } catch (e) { return d; } }
async function post(table, rows, conflict) {
  if (!rows.length) return 0;
  const r = await fetch(URL + '/rest/v1/' + table + '?on_conflict=' + conflict, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  if (!r.ok) throw new Error(table + ' 실패 ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return rows.length;
}
(async function () {
  const users = read('users.json', {}), history = read('history.json', []);
  const uRows = Object.keys(users).map(function (u) { return { username: u, salt: users[u].salt, hash: users[u].hash, created_at: users[u].created }; });
  const hRows = history.map(function (h) { return { id: undefined, username: h.username, at: h.at, type: h.type, title: h.title, conditions: h.conditions || {}, oreum_ids: h.oreumIds || [], summary: h.summary || '' }; });
  // history.id 는 DB가 새로 만든다 (연습 때의 짧은 id는 uuid 형식이 아니라서). 중복 방지를 위해 같은 (아이디, 시각, 제목)은 건너뛴다.
  const existing = await (await fetch(URL + '/rest/v1/history?select=username,at,title', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } })).json();
  const seen = new Set((existing || []).map(function (h) { return h.username + '|' + new Date(h.at).getTime() + '|' + h.title; }));
  const fresh = hRows.filter(function (h) { return !seen.has(h.username + '|' + new Date(h.at).getTime() + '|' + h.title); }).map(function (h) { delete h.id; return h; });
  console.log('사용자', await post('users', uRows, 'username'), '명, 기록', await post('history', fresh, 'id'), '개를 옮겼습니다.');
})().catch(function (e) { console.error(e.message); process.exit(1); });
