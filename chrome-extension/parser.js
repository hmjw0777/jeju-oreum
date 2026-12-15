/* 설문지.md 형식의 마크다운을 읽어 구글 폼 문항 목록으로 바꿉니다. */
(function (root) {
  'use strict';

  const CIRCLED = /^[①②③④⑤⑥⑦⑧⑨⑩]/;
  const QUESTION = /^\s*(?:#{3,6}\s*)?(?:\*\*)?\s*Q\s*(\d+)\s*[.):]\s*(.+?)\s*(?:\*\*)?\s*$/i;
  const OPTION = /^\s*[-*+]\s+(?:\[[ xX]\]\s*)?(.+?)\s*$/;
  const TABLE_ROW = /^\s*\|.*\|\s*$/;
  const TABLE_SEP = /^\s*\|?[\s:|-]+\|?\s*$/;
  const BLANK_LINE = /^\s*_{3,}\s*$/;
  const MULTI_HINT = /(복수|모두\s*(골라|선택)|여러\s*개|중복)|최대\s*\d+\s*개/;
  const TEXT_LONG_HINT = /(자유롭게|의견|경험|이야기|적어\s*주세요)/;

  function stripMd(s) {
    return String(s).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]*)`/g, '$1').trim();
  }

  function splitRow(row) {
    return row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  }

  // "기타", "기타 (직접 입력: ____)" 같은 보기는 구글 폼의 '기타' 칸으로 바꿉니다.
  function isOther(text) {
    return /^기타(\s|\(|（|:|$)/.test(text) && (/입력|_|^기타$/.test(text));
  }

  function finishQuestion(q) {
    let options = q.options.slice();
    if (!options.length && q.tableRows.length) {
      const header = splitRow(q.tableRows[0]);
      const nums = q.tableRows[1] ? splitRow(q.tableRows[1]) : [];
      options = header.map(function (h, i) {
        return nums[i] && CIRCLED.test(nums[i]) ? nums[i] + ' ' + h : h;
      }).filter(Boolean);
    }

    let other = false;
    options = options.filter(function (o) {
      if (isOther(o)) { other = true; return false; }
      return true;
    });

    const title = stripMd(q.text);
    let type;
    if (options.length || other) {
      type = MULTI_HINT.test(title) ? 'multi' : 'single';
    } else {
      type = (q.blankLines >= 2 || TEXT_LONG_HINT.test(title)) ? 'paragraph' : 'short';
    }
    const maxMatch = title.match(/최대\s*(\d+)\s*개/);

    return {
      no: q.no,
      prefix: 'Q' + q.no + '.',
      text: title,
      type: type,
      options: options,
      other: other,
      max: type === 'multi' && maxMatch ? Number(maxMatch[1]) : 0
    };
  }

  function parse(markdown) {
    const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
    const survey = { title: '', description: '', questions: [] };
    const intro = [];
    let current = null;
    let introDone = false;

    function flush() {
      if (current) survey.questions.push(finishQuestion(current));
      current = null;
    }

    lines.forEach(function (raw) {
      const line = raw.replace(/\s+$/, '');
      const qm = line.match(QUESTION);

      if (qm) {
        flush();
        introDone = true;
        current = { no: Number(qm[1]), text: qm[2], options: [], tableRows: [], blankLines: 0 };
        return;
      }
      if (/^\s*#\s+/.test(line) && !survey.title) {
        survey.title = stripMd(line.replace(/^\s*#\s+/, ''));
        return;
      }
      if (/^\s*#{2,6}\s+/.test(line) || /^\s*-{3,}\s*$/.test(line)) {
        flush();
        introDone = true;
        return;
      }
      if (!current) {
        if (!introDone && line.trim()) intro.push(stripMd(line));
        return;
      }
      if (BLANK_LINE.test(line)) { current.blankLines++; return; }
      if (TABLE_ROW.test(line)) {
        if (!TABLE_SEP.test(line)) current.tableRows.push(line);   // 구분선(|:---:|)은 건너뜀
        return;
      }
      const om = line.match(OPTION);
      if (om) current.options.push(stripMd(om[1]));
    });
    flush();

    survey.description = intro.join('\n');
    return survey;
  }

  const api = { parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MdSurveyParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
