// 오름 도우미 대화 엔진 (규칙 기반). 같은 대화창에서 두 가지 방식으로 답한다.
//  - 챗봇 모드: 물어본 것에 '답만' 한다. 코스 요청에도 조건을 묻지 않고 바로 한 가지 답을 낸다.
//  - Agent 모드: 부족한 조건을 되묻고, 오름 데이터를 조회(도구)해서, 방문 순서까지 짜서 끝까지 처리한다.
// AI(LLM)는 아직 연결하지 않았다. 말을 알아듣는 부분은 단어 규칙이고, 연결 방법은 docs/대화설계.md 참고.
(function (root) {
  var WHO = [['가족', /가족|아이|애들|아기|부모|엄마|아빠|어린이/], ['혼자', /혼자|나홀로|솔로/], ['커플', /커플|연인|부부|여자친구|남자친구|여친|남친|둘이/], ['친구', /친구|동료|모임/]];
  var TRANS = [['렌터카', /렌터카|렌트|자차|내\s*차|차로|운전/], ['택시', /택시/], ['버스', /버스|대중교통/], ['도보', /도보|걸어서|뚜벅/]];
  var VIEWS = [['일출', /일출|해돋이/], ['노을', /노을|일몰|석양/], ['억새', /억새/], ['숲길', /숲길|숲/], ['바다 전망', /바다/], ['분화구', /분화구/]];
  var MAX_STOPS = { '렌터카': 3, '택시': 2, '버스': 1, '도보': 1 };

  function first(list, text) { for (var i = 0; i < list.length; i++) if (list[i][1].test(text)) return list[i][0]; return null; }

  // 문장에서 여행 조건을 뽑는다. 못 찾은 것은 null.
  function parseSlots(text) {
    var s = { who: first(WHO, text), transport: first(TRANS, text), view: first(VIEWS, text), time: null, date: null };
    var m;
    if ((m = text.match(/(\d+(?:\.\d+)?)\s*시간\s*(?:(\d+)\s*분)?/))) s.time = Math.round(parseFloat(m[1]) * 60 + (m[2] ? parseInt(m[2], 10) : 0));
    else if ((m = text.match(/반\s*시간|30\s*분/))) s.time = 30;
    else if ((m = text.match(/(\d+)\s*분/))) s.time = parseInt(m[1], 10);
    else if (/한\s*시간/.test(text)) s.time = 60;
    else if (/두\s*시간/.test(text)) s.time = 120;
    else if (/세\s*시간/.test(text)) s.time = 180;
    else if (/네\s*시간/.test(text)) s.time = 240;
    else if (/반나절|오전만|오후만/.test(text)) s.time = 180;
    else if (/하루\s*종일|종일|하루/.test(text)) s.time = 480;
    if (/모레/.test(text)) s.date = '모레'; else if (/내일/.test(text)) s.date = '내일'; else if (/오늘/.test(text)) s.date = '오늘';
    return s;
  }

  function findOreum(text, oreums) {
    var best = null;
    oreums.forEach(function (o) {
      var base = o.name.replace(/오름$/, '');
      if (text.indexOf(o.name) >= 0 || (base.length >= 2 && text.indexOf(base) >= 0)) { if (!best || o.name.length > best.name.length) best = o; }
    });
    return best;
  }
  // 받침에 따라 '과/와'를 붙인다
  function withWa(w) { var c = w.charCodeAt(w.length - 1); return w + ((c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0) ? '과' : '와'); }
  function fmtMin(r) { return r.min === r.max ? r.max + '분' : r.min + '~' + r.max + '분'; }

  // ---------- 챗봇 모드: 답만 한다 ----------
  function chatbotAnswer(text, oreums) {
    var o = findOreum(text, oreums);
    if (o) return { text: oreumAnswer(text, o), cards: [oreumCard(o)] };
    var wantsCourse = /코스|일정|동선|짜\s*줘|순서|추천/.test(text);
    if (wantsCourse) {
      var who = first(WHO, text) || '가족';
      var picks = oreums.filter(function (x) { return x.companions.indexOf(who) >= 0 && x.difficulty === '쉬움'; }).slice(0, 3);
      return {
        text: withWa(who) + ' 가기 좋은 쉬운 오름으로 ' + picks.map(function (p) { return p.name; }).join(', ') + ' 같은 곳을 둘러보라. 느긋하게 다녀오면 좋주.',
        cards: picks.map(oreumCard)
      };
    }
    if (/비\s*(오|올|와)|우천/.test(text)) {
      var ok = oreums.filter(function (x) { return x.rainy_day_ok; }).map(function (x) { return x.name; });
      return { text: '비 오는 날에도 갈 만한 오름은 ' + ok.join(', ') + '이라. 그래도 바람이 세면 쉬어 가라.' };
    }
    if (/쉬운|가벼운|만만/.test(text)) {
      var easy = oreums.filter(function (x) { return x.difficulty === '쉬움'; }).slice(0, 5).map(function (x) { return x.name + '(' + x.climb_min + '분)'; });
      return { text: '쉬운 오름은 ' + easy.join(', ') + ' 같은 곳이 있주.' };
    }
    return { text: '오름 이름을 말해 주면 높이, 걷는 시간, 난이도, 비 오는 날 사정을 알려 주마. "쉬운 오름", "비 오는 날 갈 곳"도 물어보라.' };
  }
  function oreumAnswer(text, o) {
    var parts = [];
    if (/높이|해발/.test(text)) parts.push(o.name + '은 해발 약 ' + o.height.above_sea_m + 'm라.');
    if (/얼마나|시간|걸리|걷/.test(text)) parts.push('정상까지 ' + fmtMin(o.walking.to_summit_min) + ', 왕복 ' + fmtMin(o.walking.round_trip_min) + ' 걸린다.');
    if (/난이도|힘들|어려/.test(text)) parts.push('난이도는 ' + o.difficulty + '이라.');
    if (/비/.test(text)) parts.push((o.rainy_day_ok ? '비 오는 날도 갈 수 있주. ' : '비 오는 날은 어렵주. ') + o.rainy_day_note);
    if (/어디|위치|주소/.test(text)) parts.push(o.location.address + '에 있주.');
    if (/동행|누구|가족|혼자|커플|친구/.test(text)) parts.push('어울리는 동행은 ' + o.companions.join(', ') + '이라.');
    if (/풍경|뭐가|볼|분위기/.test(text)) parts.push('풍경은 ' + o.mood_tags.join(', ') + '이 좋다.');
    if (!parts.length) parts.push(o.one_liner);
    if (o.check_needed) parts.push('(이 오름 정보는 아직 공식 자료로 확인하지 못했으니 가기 전에 확인하라.)');
    return parts.join(' ');
  }
  function oreumCard(o) {
    return { kind: 'oreum', o: o };
  }

  // ---------- Agent 모드 ----------
  // 도구 1: 오름 데이터 조회
  function toolSearch(oreums, q) {
    var list = oreums.filter(function (o) {
      if (q.who && o.companions.indexOf(q.who) < 0) return false;
      if (q.who === '가족' && (o.difficulty === '어려움' || o.climb_min > 35)) return false;   // 아이가 함께면 짧고 쉬운 길
      if (q.maxRoundTrip && o.walking.round_trip_min.max > q.maxRoundTrip) return false;
      return true;
    });
    return list;
  }
  // 도구 2: 이동 시간 어림 (대략값. 지도 앱으로 꼭 확인)
  function travelMin(a, b) {
    if (a.id === b.id) return 0;
    if (a.location.area === b.location.area) return 10;
    if (a.region === b.region) return 25;
    var pair = [a.region, b.region].sort().join('-');
    var T = { '동-중산간': 35, '북-중산간': 35, '서-중산간': 35, '남-중산간': 35, '동-북': 45, '남-동': 50, '남-서': 40, '북-서': 40, '남-북': 50, '동-서': 90 };
    return T[pair] || 50;
  }
  function viewScore(o, view) { return view && o.mood_tags.indexOf(view) >= 0 ? 4 : 0; }

  // 도구 3: 시간 안에 들어가는 방문 순서 짜기
  function toolPlan(cands, slots) {
    var budget = slots.time, maxStops = MAX_STOPS[slots.transport] || 1, BUFFER = 15;
    var scored = cands.map(function (o) {
      return { o: o, s: 3 + viewScore(o, slots.view) + (o.check_needed ? 0 : 1) };
    }).sort(function (a, b) { return b.s - a.s || a.o.id - b.o.id; });
    var best = null;
    scored.slice(0, 8).forEach(function (anchor) {          // 점수 높은 오름에서 시작해 가까운 곳을 이어 붙인다
      var route = [anchor.o], used = anchor.o.walking.round_trip_min.max + BUFFER;
      if (used > budget) return;
      while (route.length < maxStops) {
        var last = route[route.length - 1], next = null, nextCost = 0;
        scored.forEach(function (c) {
          if (route.indexOf(c.o) >= 0) return;
          var t = travelMin(last, c.o), cost = t + c.o.walking.round_trip_min.max + BUFFER;
          if (used + cost > budget) return;
          if (slots.transport === '렌터카' || slots.transport === '택시' || t <= 10) {
            var val = c.s * 100 - t;                           // 점수가 높고 가까운 곳
            if (!next || val > next.val) { next = { c: c, val: val, t: t }; nextCost = cost; }
          }
        });
        if (!next) break;
        route.push(next.c.o); used += nextCost;
      }
      var total = route.reduce(function (a, o) { return a + anchorScore(scored, o); }, 0) + route.length * 5;   // 점수 합 + 들르는 곳 수
      if (!best || total > best.total) best = { route: route, total: total, used: used };
    });
    return best;
  }
  function anchorScore(scored, o) { for (var i = 0; i < scored.length; i++) if (scored[i].o === o) return scored[i].s; return 0; }

  function describeRoute(route, slots) {
    var clock = 0, steps = [];
    route.forEach(function (o, i) {
      var tmin = i === 0 ? 0 : travelMin(route[i - 1], o);
      var stay = o.walking.round_trip_min.max;
      clock += tmin;
      var from = clock; clock += stay;
      steps.push({ order: i + 1, o: o, travel: tmin, stay: stay, start: from, end: clock });
      clock += 15;
    });
    return { steps: steps, total: clock - 15 };
  }

  function stepReason(o, slots) {
    var r = [];
    if (slots.who && o.companions.indexOf(slots.who) >= 0) r.push(slots.who + ' 동행에 어울리고');
    r.push('정상까지 ' + o.climb_min + '분(' + o.difficulty + ')이라');
    if (slots.view && o.mood_tags.indexOf(slots.view) >= 0) r.push(slots.view + '도 볼 수 있어');
    return r.join(' ') + ' 골랐주.';
  }

  // 대화 한 번 처리. state는 대화가 이어지는 동안 들고 다니는 값 {slots, asked}
  function agentTurn(text, oreums, state) {
    state = state || { slots: {}, asked: 0, course: false };
    var found = parseSlots(text), trace = [];
    var wantsCourse = /코스|일정|동선|짜\s*줘|순서|가볼|갈\s*오름/.test(text);
    var o = findOreum(text, oreums);
    if (!state.course && !wantsCourse && o) return { state: state, reply: chatbotAnswer(text, oreums), trace: [] };   // 코스 요청이 아니면 보통 답
    if (wantsCourse) state.course = true;
    if (!state.course) return { state: state, reply: chatbotAnswer(text, oreums), trace: [] };

    ['who', 'transport', 'time', 'view', 'date'].forEach(function (k) { if (found[k]) state.slots[k] = found[k]; });
    var s = state.slots;
    trace.push({ tool: '조건 읽기', note: summarizeSlots(s) });

    // 모르겠다고 하면 기본값을 쓰되 그렇다고 알린다
    var assumed = [];
    if (state.asked >= 1 && /모르|아무|상관없|글쎄/.test(text)) {
      if (!s.transport) { s.transport = '렌터카'; assumed.push('이동수단은 렌터카로 보고'); }
      if (!s.time) { s.time = 180; assumed.push('시간은 3시간으로 보고'); }
    }
    var missing = [];
    if (!s.transport) missing.push('이동수단');
    if (!s.time) missing.push('가능한 시간');
    if (missing.length) {
      state.asked++;
      var head = s.who ? withWa(s.who) + ' 함께 ' + (s.date ? s.date + ' ' : '') + '가는구나. ' : '';
      var q = missing.length === 2 ? '이동수단(렌터카·택시·버스·도보)과 쓸 수 있는 시간이 얼마나 되냐?' : (missing[0] === '이동수단' ? '이동수단은 무엇이냐? (렌터카·택시·버스·도보)' : '시간은 얼마나 쓸 수 있냐? (예: 3시간, 반나절)');
      var need = missing.length === 2 ? '이동수단과 가능한 시간을' : (missing[0] === '이동수단' ? '이동수단을' : '가능한 시간을');
      return { state: state, trace: trace, reply: { text: head + '코스를 짜려면 ' + need + ' 알아야 하주. ' + q, chips: missing.length === 2 ? ['렌터카로 3시간', '버스로 2시간', '택시로 반나절', '모르겠어요'] : (missing[0] === '이동수단' ? ['렌터카', '택시', '버스', '도보'] : ['2시간', '3시간', '반나절', '하루 종일']) } };
    }
    if (s.time < 30) return { state: state, trace: trace, reply: { text: '시간이 ' + s.time + '분이면 오름 한 곳도 다녀오기 빠듯하주. 시간을 조금 더 낼 수 있냐?', chips: ['1시간', '2시간', '3시간'] } };

    // 도구 호출: 데이터 조회 → 코스 짜기
    var cands = toolSearch(oreums, { who: s.who, maxRoundTrip: s.time - 15 });
    trace.push({ tool: '오름 데이터 조회', note: '동행 ' + (s.who || '상관없음') + (s.who === '가족' ? '(쉬움·35분 이하만)' : '') + ', 왕복 ' + (s.time - 15) + '분 이하 → ' + cands.length + '곳' });
    var plan = cands.length ? toolPlan(cands, s) : null;
    if (!plan) {
      return { state: state, trace: trace, reply: { text: '조건에 딱 맞는 오름이 없주. ' + noMatchAdvice(s, oreums) , chips: ['시간을 늘릴게요', '이동수단을 바꿀게요', '다른 동행으로'] } };
    }
    var desc = describeRoute(plan.route, s);
    trace.push({ tool: '방문 순서 짜기', note: plan.route.map(function (x) { return x.name; }).join(' → ') + ' (이동수단 ' + s.transport + ', 최대 ' + MAX_STOPS[s.transport] + '곳)' });
    var notes = [];
    if (assumed.length) notes.push(assumed.join(', ') + ' 짰다.');
    if (s.view && !plan.route.some(function (x) { return x.mood_tags.indexOf(s.view) >= 0; })) notes.push('원한 ' + s.view + '이 있는 곳은 시간 안에 넣기 어려워 빼고 짰다.');
    if (s.transport === '버스' || s.transport === '도보') notes.push(s.transport + '이면 한 곳을 느긋하게 다녀오는 게 안전하주. 버스 시간은 따로 확인하라.');
    notes.push('이동 시간은 대략의 어림값이라 지도 앱으로 꼭 확인하라.' + (s.date === '내일' || s.date === '오늘' ? ' 날씨 예보는 내가 볼 수 없으니 ' + s.date + ' 날씨를 확인하고, 비 오면 아래 안내를 보라.' : ''));
    return {
      state: state, trace: trace,
      reply: {
        text: (s.who ? withWa(s.who) + ' ' : '') + (s.date ? s.date + ' ' : '') + s.transport + '로 ' + fmtHours(s.time) + ' 안에 다녀올 코스라. 총 약 ' + fmtHours(desc.total) + ' 걸린다.',
        course: { steps: desc.steps.map(function (st) { return { order: st.order, o: st.o, travel: st.travel, stay: st.stay, start: st.start, end: st.end, reason: stepReason(st.o, s) }; }), total: desc.total, budget: s.time },
        notes: notes
      }
    };
  }
  function noMatchAdvice(s, oreums) {
    var shortest = oreums.filter(function (o) { return !s.who || o.companions.indexOf(s.who) >= 0; }).sort(function (a, b) { return a.walking.round_trip_min.max - b.walking.round_trip_min.max; })[0];
    return shortest ? '가장 짧은 ' + shortest.name + '도 왕복 ' + fmtMin(shortest.walking.round_trip_min) + '(쉬는 시간 포함 약 ' + (shortest.walking.round_trip_min.max + 15) + '분)이 드니, 시간을 조금 늘려 보면 어떠냐?' : '동행이나 시간을 바꿔 보라.';
  }
  function fmtHours(m) { var h = Math.floor(m / 60), r = m % 60; return h ? (r ? h + '시간 ' + r + '분' : h + '시간') : r + '분'; }
  function summarizeSlots(s) {
    var a = []; ['date', 'who', 'transport', 'time', 'view'].forEach(function (k) { if (s[k]) a.push(({ date: '날짜', who: '동행', transport: '이동수단', time: '시간', view: '풍경' })[k] + ' ' + (k === 'time' ? fmtHours(s[k]) : s[k])); });
    return a.length ? a.join(', ') : '알아낸 조건 없음';
  }

  var api = { parseSlots: parseSlots, chatbotAnswer: chatbotAnswer, agentTurn: agentTurn, travelMin: travelMin, fmtHours: fmtHours };
  root.ChatEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
