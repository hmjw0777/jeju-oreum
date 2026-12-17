// AI 추천: 요청 만들기 → (프록시로) 보내기 → 답 검사하기. 실패하면 호출한 쪽이 규칙 추천으로 돌아간다.
// 설정은 config.js, 고정 지시는 prompts/system-prompt.md, 형식 설명은 docs/AI연결구조.md
(function (root) {
  // AI에게 보낼 오름 정보 (필요한 항목만 골라 보낸다)
  function pickFields(o) {
    return {
      id: o.id, name: o.name, region: o.region, address: o.location.address,
      climb_min: o.climb_min, walking: o.walking, difficulty: o.difficulty,
      companions: o.companions, mood_tags: o.mood_tags,
      rainy_day_ok: o.rainy_day_ok, rainy_day_note: o.rainy_day_note,
      one_liner: o.one_liner, check_needed: o.check_needed,
      best_season: o.best_season || null
    };
  }

  // 요청 형식 (프록시로 보내는 본문)
  //  { system: "<시스템 프롬프트>", model: "", input: { preferences:{who,cond,time,view}, count:3, oreums:[...] } }
  function buildRequest(ans, oreums, systemPrompt, cfg) {
    return {
      system: systemPrompt,
      model: cfg.model || '',
      input: {
        preferences: { who: ans.who, cond: ans.cond, time: ans.time, view: ans.view },
        count: cfg.count || 3,
        oreums: oreums.map(pickFields)
      }
    };
  }

  // 답 검사: 형식이 틀리거나, 목록에 없는 오름이거나, 개수가 모자라면 null(= 쓸 수 없음)
  function parseResponse(raw, oreums, count) {
    var data = raw;
    try {
      if (data && typeof data === 'object' && !data.recommendations) data = data.text || data.content || data.output;
      if (typeof data === 'string') {
        data = data.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        data = JSON.parse(data);
      }
    } catch (e) { return null; }
    if (!data || !Array.isArray(data.recommendations)) return null;
    var byId = {}; oreums.forEach(function (o) { byId[o.id] = o; });
    var seen = {}, out = [];
    for (var i = 0; i < data.recommendations.length; i++) {
      var r = data.recommendations[i];
      var id = Number(r && r.id);
      var o = byId[id];
      if (!o || seen[id]) return null;                       // 목록에 없는 오름·중복은 믿지 않는다
      if (typeof r.reason !== 'string' || !r.reason.trim()) return null;
      if (typeof r.course !== 'string' || !r.course.trim()) return null;
      seen[id] = 1;
      out.push({ o: o, reason: r.reason.trim(), course: r.course.trim() });
    }
    if (out.length < count) return null;
    return { items: out.slice(0, count), closing: typeof data.closing === 'string' ? data.closing.trim() : '' };
  }

  function fetchWithTimeout(url, opts, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  // 반환: Promise<{ok:true, items, closing} | {ok:false, reason:'off'|'no-endpoint'|'network'|'bad-answer'|...}>
  function askAI(ans, oreums) {
    var cfg = root.AI_CONFIG || { mode: 'none' };
    if (cfg.mode !== 'proxy') return Promise.resolve({ ok: false, reason: 'off' });
    if (!cfg.endpoint) return Promise.resolve({ ok: false, reason: 'no-endpoint' });
    var count = cfg.count || 3;
    return fetchWithTimeout(cfg.systemPromptPath || 'prompts/system-prompt.md', {}, 8000)
      .then(function (r) { if (!r.ok) throw new Error('prompt'); return r.text(); })
      .then(function (md) {
        var i = md.indexOf('\n---');                          // 첫 '---' 아래만 AI에게 보낸다
        var system = (i >= 0 ? md.slice(i + 4) : md).trim();
        var body = buildRequest(ans, oreums, system, cfg);
        return fetchWithTimeout(cfg.endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        }, cfg.timeoutMs || 20000);
      })
      .then(function (r) { if (!r.ok) return { ok: false, reason: 'http-' + r.status }; return r.json().then(function (j) {
        var p = parseResponse(j, oreums, count);
        return p ? { ok: true, items: p.items, closing: p.closing } : { ok: false, reason: 'bad-answer' };
      }); })
      .catch(function (e) { return { ok: false, reason: e && e.name === 'AbortError' ? 'timeout' : 'network' }; });
  }

  var REASON_TEXT = {
    'off': 'AI는 아직 연결하지 않았다. 규칙으로 고른 오름을 보여 주마.',
    'no-endpoint': 'AI 주소가 비어 있다. 규칙으로 고른 오름을 보여 주마.',
    'timeout': 'AI가 너무 늦게 답해서, 규칙으로 고른 오름을 대신 보여 주마.',
    'network': 'AI와 이어지지 않아서, 규칙으로 고른 오름을 대신 보여 주마.',
    'bad-answer': 'AI의 답이 알아볼 수 없거나 목록에 없는 오름이 섞여 있어서, 규칙으로 고른 오름을 대신 보여 주마.'
  };
  function reasonText(code) { return REASON_TEXT[code] || 'AI가 답하지 못해서(' + code + '), 규칙으로 고른 오름을 대신 보여 주마.'; }

  root.AIRec = { askAI: askAI, buildRequest: buildRequest, parseResponse: parseResponse, reasonText: reasonText };
  if (typeof module !== 'undefined') module.exports = root.AIRec;
})(typeof window !== 'undefined' ? window : globalThis);
