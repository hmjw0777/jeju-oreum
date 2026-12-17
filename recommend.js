// 규칙 추천: 취향 답(동행·컨디션·시간·풍경)과 오름 데이터를 맞춰 점수를 매긴다. 규칙 설명은 docs/추천규칙.md
(function (root) {
  var VIEW_TEXT = { '일출': '일출 보기 좋고', '노을': '노을 보기 좋고', '억새': '억새가 곱고', '숲길': '숲길 걷기 좋고', '바다 전망': '바다 전망이 좋고', '분화구': '분화구를 볼 수 있고' };
  var WHO_TEXT = { '혼자': '혼자 걷기 좋고', '커플': '둘이 오붓하게 가기 좋고', '가족': '가족과 함께 가기 좋고', '친구': '친구랑 같이 가기 좋고' };

  function condScore(cond, o) {
    var m = o.climb_min, d = o.difficulty;
    if (cond === '피곤해요') {
      if (d === '어려움') return { s: -5, miss: '정상까지 ' + m + '분인 어려운 길이라 피곤한 날엔 힘들 수 있고' };
      if (m <= 20) return { s: 3, ok: '정상까지 ' + m + '분이라 피곤한 날에도 걸을 만하고' };
      if (m <= 30) return { s: 1, part: '정상까지 ' + m + '분이라 조금 힘들 수 있고' };
      return { s: -3, miss: '정상까지 ' + m + '분이라 피곤한 날엔 버거울 수 있고' };
    }
    if (cond === '괜찮아요') {
      if (m >= 15 && m <= 35) return { s: 3, ok: '정상까지 ' + m + '분이라 보통 걸음에 알맞고' };
      if (m < 15 || m <= 45) return { s: 1, part: m < 15 ? '정상까지 ' + m + '분이라 조금 싱거울 수 있고' : '정상까지 ' + m + '분이라 조금 길 수 있고' };
      return { s: 0, part: '정상까지 ' + m + '분이라 꽤 길고' };
    }
    // 쌩쌩해요
    if (m >= 30) return { s: 3, ok: '정상까지 ' + m + '분은 걸어야 해서 쌩쌩한 날에 제격이고' };
    if (m >= 20) return { s: 1, part: '정상까지 ' + m + '분이라 조금 아쉬울 수 있고' };
    return { s: 0, part: '정상까지 ' + m + '분이라 쌩쌩한 날엔 싱거울 수 있고' };
  }

  function timeScore(time, o) {
    var rt = o.walking.round_trip_min.max;
    if (time === '1시간 안쪽') {
      if (rt <= 60) return { s: 3, ok: '왕복 ' + rt + '분이라 1시간 안에 다녀올 수 있고' };
      if (rt <= 75) return { s: 1, part: '왕복 ' + rt + '분이라 1시간을 조금 넘기고' };
      return { s: -3, miss: '왕복 ' + rt + '분이라 1시간 안엔 어렵고' };
    }
    if (time === '반나절') {
      if (rt >= 40 && rt <= 180) return { s: 3, ok: '왕복 ' + rt + '분이라 반나절 일정에 알맞고' };
      return { s: 1, part: '왕복 ' + rt + '분이라 반나절엔 짧고' };
    }
    if (rt >= 90) return { s: 3, ok: '왕복 ' + rt + '분 걸려 하루 일정으로 넉넉히 즐기고' };
    if (rt >= 50) return { s: 2, ok: '왕복 ' + rt + '분이라 하루 일정에 다른 곳과 엮기 좋고' };
    return { s: 1, part: '왕복 ' + rt + '분이라 하루 일정엔 짧고' };
  }

  function recommend(ans, oreums, n) {
    n = n || 3;
    var list = oreums.map(function (o) {
      var parts = [], misses = [], score = 0, viewHit = 0;
      if (o.companions.indexOf(ans.who) > -1) { score += 3; parts.push(WHO_TEXT[ans.who]); }
      var c = condScore(ans.cond, o); score += c.s; if (c.ok) parts.push(c.ok); else if (c.miss || c.part) misses.push(c.miss || c.part);
      var t = timeScore(ans.time, o); score += t.s; if (t.ok) parts.push(t.ok); else if (t.part || t.miss) misses.push(t.miss || t.part);
      if (o.mood_tags.indexOf(ans.view) > -1) { score += 4; viewHit = 1; parts.push(VIEW_TEXT[ans.view] || (ans.view + ' 풍경이 좋고')); }
      else misses.push('바라던 ' + ans.view + '은 약하고');
      var why = (parts.length ? parts.join(', ') + ' 해서 골랐주.' : '딱 맞는 건 적지만 그중 나은 편이라 골랐주.');
      if (misses.length) why += ' 다만 ' + misses[0].replace(/고$/, '다는 점은 알아 두라.');
      return { o: o, score: score, view: viewHit, why: why };
    });
    // 동점이면 컨디션이 바라는 걷는 시간(피곤 10분·괜찮 25분·쌩쌩 45분)에 가까운 순, 그다음 정보가 확인된 오름, 번호순
    var ideal = { '피곤해요': 10, '괜찮아요': 25, '쌩쌩해요': 45 }[ans.cond] || 25;
    list.forEach(function (r) { r.gap = Math.abs(r.o.climb_min - ideal); });
    list.sort(function (a, b) { return b.score - a.score || a.gap - b.gap || (a.o.check_needed ? 1 : 0) - (b.o.check_needed ? 1 : 0) || a.o.id - b.o.id; });
    return list.slice(0, n);
  }
  root.recommend = recommend;
  root.RECOMMEND_MAX = 13;
  if (typeof module !== 'undefined') module.exports = { recommend: recommend, MAX: 13 };
})(typeof window !== 'undefined' ? window : globalThis);
