(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TYPE_LABEL = { single: '객관식', multi: '체크박스', short: '단답형', paragraph: '장문형' };
  let survey = null;

  $('ver').textContent = 'v' + chrome.runtime.getManifest().version;

  function msg(text, isErr) { const m = $('msg'); m.textContent = text; m.className = isErr ? 'err' : ''; }

  // 양식 다운로드
  $('tpl').addEventListener('click', function () {
    const bytes = ExcelSurvey.buildTemplate();
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '구글폼_문항_양식.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    msg('양식을 내려받았어요. 엑셀로 열어 "설정"·"문항" 시트를 채워 주세요.');
  });

  function showPreview(s) {
    const p = $('preview');
    p.textContent = '';
    const head = document.createElement('b');
    head.textContent = (s.title || '(제목 없음)') + ' · ' + s.questions.length + '문항';
    p.appendChild(head);
    s.questions.forEach(function (q) {
      const d = document.createElement('div');
      d.textContent = q.prefix + ' [' + TYPE_LABEL[q.type] + (q.other ? '+기타' : '') + (q.required === false ? '' : (q.required ? ',필수' : '')) + '] ' + q.text;
      p.appendChild(d);
    });
  }

  $('file').addEventListener('change', async function () {
    const f = this.files[0];
    survey = null; $('run').disabled = true; $('preview').textContent = ''; msg('');
    if (!f) return;
    try {
      let result;
      if (/\.xlsx$/i.test(f.name)) {
        result = await ExcelSurvey.parseFile(await f.arrayBuffer());
      } else {
        const s = MdSurveyParser.parse(await f.text());
        result = { survey: s, errors: s.questions.length ? [] : ['문항을 찾지 못했어요.'] };
      }
      if (result.errors.length) {
        msg('엑셀을 고쳐 주세요:\n' + result.errors.slice(0, 6).join('\n') + (result.errors.length > 6 ? '\n…외 ' + (result.errors.length - 6) + '건' : ''), true);
        if (!result.survey.questions.length) return;
        showPreview(result.survey);
        return;   // 오류가 있으면 입력하지 않음
      }
      survey = result.survey;
      showPreview(survey);
      $('run').disabled = false;
    } catch (e) {
      msg('파일을 읽지 못했어요: ' + (e && e.message ? e.message : e), true);
    }
  });

  $('run').addEventListener('click', async function () {
    if (!survey) return;
    const options = { setHeader: $('setHeader').checked, keepNumber: $('keepNumber').checked };
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !/^https:\/\/docs\.google\.com\/forms\/d\/[^/]+\/edit/.test(tab.url || '')) {
        msg('구글 폼 "편집" 화면(…/forms/d/…/edit)을 연 상태에서 눌러 주세요.', true);
        return;
      }
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await chrome.tabs.sendMessage(tab.id, { type: 'JEJU_FILL', survey: survey, options: options });
      msg('입력을 시작했어요! 구글 폼 화면에서 진행 상황이 보여요. (이 창은 닫아도 돼요)');
      $('run').disabled = true;
    } catch (e) {
      msg('실패: ' + (e && e.message ? e.message : e), true);
    }
  });
})();
