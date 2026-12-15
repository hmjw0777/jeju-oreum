(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TYPE_LABEL = { single: '객관식', multi: '체크박스', short: '단답형', paragraph: '장문형' };
  let survey = null;

  function msg(text, isErr) { const m = $('msg'); m.textContent = text; m.className = isErr ? 'err' : ''; }

  $('file').addEventListener('change', async function () {
    const f = this.files[0];
    survey = null; $('run').disabled = true; $('preview').textContent = '';
    if (!f) return;
    const text = await f.text();
    survey = MdSurveyParser.parse(text);
    if (!survey.questions.length) { msg('문항을 찾지 못했어요. "**Q1. 질문**" 형식인지 확인해 주세요.', true); survey = null; return; }

    const p = $('preview');
    const head = document.createElement('b');
    head.textContent = (survey.title || '(제목 없음)') + ' · ' + survey.questions.length + '문항';
    p.appendChild(head);
    survey.questions.forEach(function (q) {
      const d = document.createElement('div');
      d.textContent = q.prefix + ' [' + TYPE_LABEL[q.type] + (q.other ? '+기타' : '') + '] ' + q.text;
      p.appendChild(d);
    });
    $('run').disabled = false;
    msg('');
  });

  $('run').addEventListener('click', async function () {
    if (!survey) return;
    const options = {
      setHeader: $('setHeader').checked,
      keepNumber: $('keepNumber').checked,
      requireChoice: $('requireChoice').checked,
      requireText: $('requireText').checked
    };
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
