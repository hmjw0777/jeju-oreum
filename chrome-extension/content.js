/* 구글 폼 편집 화면에서 문항을 자동으로 입력합니다. (한국어 화면 기준) */
(function () {
  'use strict';
  if (window.__jejuFormFiller) return;

  // 구글 폼 화면의 이름표 (한국어 UI)
  const L = {
    addQuestion: '질문 추가',
    type: '질문 유형',
    optionValue: '옵션 값',
    addOther: "'기타' 추가",
    required: '필수',
    deleteQuestion: '질문 삭제',
    defaultQuestionTitle: '제목 없는 질문',
    defaultFormTitle: '제목 없는 설문지',
    defaultOption: '옵션 1'
  };
  // 질문 유형 번호 (구글 폼 내부 값)
  const TYPE = { short: 0, paragraph: 1, single: 2, multi: 4 };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel)).filter(visible);

  async function waitFor(fn, ms) {
    const end = Date.now() + (ms || 4000);
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(80); }
    return null;
  }

  function fire(el) {
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, view: window, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((t) => {
      el.dispatchEvent(new (t.indexOf('pointer') === 0 ? PointerEvent : MouseEvent)(t, o));
    });
  }

  // 글자를 넣은 뒤 포커스를 확실히 빼 주어야 구글 폼이 저장해요. (그냥 넘어가면 저장되지 않는 경우가 있어요)
  async function setEditable(el, text) {
    el.focus();
    document.execCommand('selectAll');
    document.execCommand('insertText', false, text);
    await sleep(400);
    el.blur();
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await sleep(1200);
  }

  // ---- 화면 위 진행 표시 ----
  let banner = null;
  let cancelled = false;
  function showBanner(text, opts) {
    opts = opts || {};
    if (!banner) {
      banner = document.createElement('div');
      banner.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;background:#202124;color:#fff;' +
        'padding:12px 16px;border-radius:10px;font:14px/1.5 sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);' +
        'display:flex;gap:14px;align-items:center;max-width:420px';
      document.documentElement.appendChild(banner);
    }
    banner.textContent = '';
    const span = document.createElement('span');
    span.textContent = text;
    banner.appendChild(span);
    const btn = document.createElement('button');
    btn.style.cssText = 'border:0;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit';
    if (opts.running) {
      btn.textContent = '중단';
      btn.onclick = () => { cancelled = true; btn.disabled = true; btn.textContent = '중단 중…'; };
    } else {
      btn.textContent = '닫기';
      btn.onclick = () => { banner.remove(); banner = null; };
    }
    banner.appendChild(btn);
    if (opts.error) banner.style.background = '#b3261e';
    else banner.style.background = '#202124';
  }

  // ---- 편집 화면 요소 찾기 ----
  function typeBox() {
    return all('[role="listbox"][aria-label="' + L.type + '"]')[0] || null;
  }

  // 지금 편집 중인 질문 카드
  function activeCard() {
    const lb = typeBox();
    let n = lb;
    while (n && n.parentElement) {
      n = n.parentElement;
      if (n.querySelector('[role="textbox"]') && n.querySelector('[aria-label="' + L.deleteQuestion + '"]')) return n;
    }
    return null;
  }

  function titleBox(card) { return all('[role="textbox"]', card)[0] || null; }

  function selectedType() {
    const lb = typeBox();
    if (!lb) return null;
    const sel = Array.from(lb.querySelectorAll('[role="option"]')).find((o) => o.getAttribute('aria-selected') === 'true');
    return sel ? sel.getAttribute('data-value') : null;
  }

  async function setType(value) {
    value = String(value);
    if (selectedType() === value) return true;
    const lb = typeBox();
    const options = () => Array.from(lb.querySelectorAll('[role="option"]'));
    const cur = options().find((o) => o.getAttribute('aria-selected') === 'true');
    if (lb.getAttribute('aria-expanded') !== 'true' && cur) fire(cur);
    const opt = await waitFor(() => {
      const o = options().find((x) => x.getAttribute('data-value') === value);
      return o && o.getBoundingClientRect().height > 0 ? o : null;
    });
    if (!opt) return false;
    fire(opt);
    const ok = await waitFor(() => selectedType() === value && lb.getAttribute('aria-expanded') !== 'true');
    await sleep(300);
    return !!ok;
  }

  async function setOptions(card, options) {
    if (!options.length) return;
    const first = await waitFor(() => all('input[aria-label="' + L.optionValue + '"]', card)[0]);
    if (!first) throw new Error('보기 입력칸을 찾지 못했어요.');
    first.focus();
    first.select();                              // 기본값 '옵션 1'을 덮어쓰기 위해 먼저 선택
    const dt = new DataTransfer();
    dt.setData('text/plain', options.join('\n'));
    first.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await waitFor(() => all('input[aria-label="' + L.optionValue + '"]', card).length >= options.length);
    await sleep(400);
  }

  async function addOther(card) {
    const btn = all('[role="button"]', card).find((e) => e.textContent.trim() === L.addOther);
    if (!btn) throw new Error("'기타' 추가 버튼을 찾지 못했어요.");
    btn.click();
    await sleep(500);
  }

  async function setRequired(card, wanted) {
    const toggle = all('[role="checkbox"][aria-label="' + L.required + '"]', card)[0];
    if (!toggle) return;
    if ((toggle.getAttribute('aria-checked') === 'true') !== wanted) {
      toggle.click();
      await waitFor(() => (toggle.getAttribute('aria-checked') === 'true') === wanted, 2000);
    }
  }

  // 아직 손대지 않은 빈 첫 질문인지
  function isBlankFirstCard() {
    const card = activeCard();
    if (!card) return false;
    const t = titleBox(card);
    const opt = all('input[aria-label="' + L.optionValue + '"]', card);
    const emptyTitle = !!t && (t.textContent.trim() === L.defaultQuestionTitle || t.textContent.trim() === '');
    const untouchedOption = opt.length <= 1 && (!opt[0] || opt[0].value === L.defaultOption);
    return emptyTitle && untouchedOption;
  }

  async function newQuestion() {
    const prev = activeCard();
    const add = all('[role="button"][aria-label="' + L.addQuestion + '"]')[0];
    if (!add) throw new Error("'질문 추가' 버튼을 찾지 못했어요. 구글 폼 편집 화면(질문 탭)인지 확인해 주세요.");
    add.click();
    const card = await waitFor(() => { const c = activeCard(); return c && c !== prev && titleBox(c) ? c : null; }, 5000);
    if (!card) throw new Error('새 질문 칸이 만들어지지 않았어요.');
    await sleep(300);
    return card;
  }

  async function fill(survey, opt) {
    opt = opt || {};
    cancelled = false;
    const total = survey.questions.length;
    if (!typeBox()) {
      throw new Error('구글 폼의 질문 편집 화면에서만 동작해요. (한국어 화면 기준)');
    }

    if (opt.setHeader && (survey.title || survey.description)) {
      showBanner('폼 제목과 설명을 입력하는 중…', { running: true });
      const boxes = all('[role="textbox"]');
      const ft = boxes.find((e) => e.textContent.trim() === L.defaultFormTitle) || boxes[0];
      const idx = ft ? boxes.indexOf(ft) : -1;
      const fd = idx >= 0 ? boxes[idx + 1] : null;
      if (survey.title && ft) await setEditable(ft, survey.title);
      if (survey.description && fd) await setEditable(fd, survey.description);
    }

    let done = 0;
    for (let i = 0; i < total; i++) {
      if (cancelled) break;
      const q = survey.questions[i];
      showBanner('입력 중… ' + (i + 1) + ' / ' + total + '  ' + q.prefix, { running: true });

      let card;
      if (i === 0 && opt.reuseBlank !== false && isBlankFirstCard()) {
        card = activeCard();
      } else {
        card = await newQuestion();
      }

      await setEditable(titleBox(card), opt.keepNumber === false ? q.text : q.prefix + ' ' + q.text);
      card = activeCard() || card;

      if (!(await setType(TYPE[q.type]))) throw new Error(q.prefix + ' 질문 유형을 바꾸지 못했어요.');
      card = activeCard();

      if (q.type === 'single' || q.type === 'multi') {
        await setOptions(card, q.options);
        if (q.other) await addOther(card);
      }
      // 엑셀의 '필수' 칸 값을 우선 쓰고, 없으면(마크다운) 객관식·체크박스만 필수로 둠
      const isText = q.type === 'short' || q.type === 'paragraph';
      const required = typeof q.required === 'boolean' ? q.required : !isText;
      await setRequired(card, required);
      done++;
      await sleep(250);
    }

    await sleep(1500);   // 마지막 변경이 저장될 시간
    window.scrollTo(0, 0);
    if (cancelled) {
      showBanner('중단했어요. ' + done + '개 문항까지 입력됐어요.');
    } else {
      showBanner('완료! ' + done + '개 문항을 입력했어요. 내용을 훑어본 뒤 오른쪽 위 \'게시\'를 눌러 주세요.');
    }
    return { done: done, total: total, cancelled: cancelled };
  }

  window.__jejuFormFiller = { fill: fill };

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || msg.type !== 'JEJU_FILL') return;
      sendResponse({ started: true });
      fill(msg.survey, msg.options).catch(function (e) {
        showBanner('오류: ' + (e && e.message ? e.message : e), { error: true });
      });
    });
  }
})();
