// 오름 추천 AI 프록시 (Cloudflare Workers)
// 화면(taste.html)이 보낸 요청을 받아 Gemini(기본) 또는 Anthropic API를 부르고, 답을 {text}로 돌려준다.
// API 키는 이 코드에 없다. 배포한 Worker의 Secret(GEMINI_API_KEY 또는 ANTHROPIC_API_KEY)에서만 읽는다.

const ENUM = {
  who: ['혼자', '커플', '가족', '친구'],
  cond: ['피곤해요', '괜찮아요', '쌩쌩해요'],
  time: ['1시간 안쪽', '반나절', '하루 종일'],
  view: ['일출', '노을', '억새', '숲길', '바다 전망', '분화구']
};
const LIMIT = { body: 40000, system: 6000, oreums: 40, count: 5 };

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}
function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status: status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, origin ? cors(origin) : {})
  });
}

// 요청이 우리 화면이 보내는 모양인지 검사한다 (아무 글이나 AI에 넘겨 주는 '공짜 AI'가 되지 않도록)
function validate(body) {
  if (!body || typeof body !== 'object') return '본문이 JSON 객체가 아님';
  if (typeof body.system !== 'string' || !body.system.trim() || body.system.length > LIMIT.system) return 'system이 없거나 너무 김';
  var inp = body.input;
  if (!inp || typeof inp !== 'object') return 'input 없음';
  var p = inp.preferences;
  if (!p) return 'preferences 없음';
  for (var k in ENUM) if (ENUM[k].indexOf(p[k]) < 0) return 'preferences.' + k + ' 값이 보기에 없음';
  if (!Number.isInteger(inp.count) || inp.count < 1 || inp.count > LIMIT.count) return 'count 범위 밖';
  if (!Array.isArray(inp.oreums) || inp.oreums.length < inp.count || inp.oreums.length > LIMIT.oreums) return 'oreums 개수 이상';
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const ok = allowedOrigins(env).indexOf(origin) >= 0;

    if (request.method === 'OPTIONS') {
      return ok ? new Response(null, { status: 204, headers: cors(origin) }) : new Response(null, { status: 403 });
    }
    if (request.method !== 'POST') return json({ error: 'POST만 받습니다' }, 405, ok ? origin : null);
    if (!ok) return json({ error: '허용되지 않은 출처' }, 403, null);
    const provider = String(env.PROVIDER || 'gemini').toLowerCase();
    const keyName = provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY';
    if (!env[keyName]) return json({ error: '서버에 API 키(' + keyName + ')가 등록되지 않았습니다' }, 500, origin);

    const raw = await request.text();
    if (raw.length > LIMIT.body) return json({ error: '요청이 너무 큼' }, 413, origin);
    let body;
    try { body = JSON.parse(raw); } catch (e) { return json({ error: 'JSON이 아님' }, 400, origin); }
    const bad = validate(body);
    if (bad) return json({ error: bad }, 400, origin);

    // 모델은 서버가 정한다 (화면이 보낸 model 값은 무시: 비싼 모델로 바꿔 부르는 것을 막는다)
    const user = '아래는 여행자의 취향(preferences)과 고를 수 있는 오름 목록(oreums)이다. 시스템 지시에 따라 JSON 하나로만 답하라.\n\n' + JSON.stringify(body.input);
    let url, headers, payload;
    if (provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/messages';
      headers = { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' };
      payload = { model: env.MODEL || 'claude-haiku-5-5', max_tokens: 1500, system: body.system, messages: [{ role: 'user', content: user }] };
    } else {
      const model = env.MODEL || 'gemini-2.5-flash';
      url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
      headers = { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY };
      payload = {
        system_instruction: { parts: [{ text: body.system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 2000, responseMimeType: 'application/json' }
      };
    }

    let upstream;
    try {
      upstream = await fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(payload) });
    } catch (e) {
      return json({ error: 'AI 서버에 연결하지 못함' }, 502, origin);
    }
    if (!upstream.ok) {
      // AI 쪽 오류 내용(키 관련 문구 등)은 화면으로 넘기지 않고 상태만 알린다
      const detail = (await upstream.text().catch(function () { return ''; })).slice(0, 600);
      console.log('upstream error', upstream.status, detail);          // Worker 로그(wrangler tail)에서만 보임
      const out = { error: 'AI 서버가 오류로 답함', status: upstream.status };
      if (env.DEBUG === '1') out.detail = detail;                       // 원인 확인용. 확인 후 DEBUG를 끈다
      return json(out, 502, origin);
    }
    let data;
    try { data = await upstream.json(); } catch (e) { return json({ error: 'AI 답을 읽지 못함' }, 502, origin); }
    let text;
    if (provider === 'anthropic') {
      text = (data.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('');
    } else {
      const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
      text = parts.map(function (p) { return p.text || ''; }).join('');
    }
    if (!text) return json({ error: 'AI 답이 비어 있음' }, 502, origin);
    return json({ text: text }, 200, origin);
  }
};
