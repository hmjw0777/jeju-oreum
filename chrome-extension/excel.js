/* 엑셀(.xlsx) 양식 만들기 + 읽기. 외부 라이브러리 없이 동작합니다. */
(function (root) {
  'use strict';

  var enc = new TextEncoder();
  var dec = new TextDecoder('utf-8');

  // ---------- ZIP 쓰기 (압축 없이 저장) ----------
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  function zip(files) {            // files: [{name, data(Uint8Array)}]
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = crc32(f.data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, f.data.length, true); lh.setUint32(22, f.data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, f.data.length, true); ch.setUint32(24, f.data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + f.data.length;
    });
    var csize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var total = all.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  // ---------- ZIP 읽기 ----------
  async function inflateRaw(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buffer) {
    var u8 = new Uint8Array(buffer), dv = new DataView(buffer), i = u8.length - 22;
    while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('엑셀(.xlsx) 파일이 아닌 것 같아요.');
    var count = dv.getUint16(i + 10, true), p = dv.getUint32(i + 16, true), files = {};
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      var start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      var data = u8.subarray(start, start + csize);
      files[name] = method === 0 ? data : method === 8 ? await inflateRaw(data) : null;
      p += 46 + nl + el + cl;
    }
    return files;
  }

  // ---------- XML 도우미 ----------
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function unesc(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(+d); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&amp;/g, '&');
  }
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function colIndex(ref) { var m = /^([A-Z]+)/.exec(ref), n = 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64; return n - 1; }
  function textOf(xml) { var out = '', re = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g, m; while ((m = re.exec(xml))) out += unesc(m[1] || ''); return out; }

  // ---------- 양식 만들기 ----------
  var TYPES = ['객관식', '체크박스', '단답형', '장문형'];
  var MAX_OPTS = 15, MAX_ROWS = 200;
  var HEAD = ['번호', '질문', '유형', '필수', '기타 칸 추가'];
  for (var h = 1; h <= MAX_OPTS; h++) HEAD.push('보기' + h);

  var SAMPLE = [
    [1, '연령대를 선택해 주세요.', '객관식', 'O', 'X', '10대', '20대', '30대', '40대', '50대', '60대 이상'],
    [2, '제주 여행 중 불편했던 점을 모두 골라 주세요.', '체크박스', 'O', 'O', '대중교통을 이용하기 어려움', '주차 공간이 부족함', '관광지가 혼잡함', '숙소 예약이 어려움'],
    [3, '불편했던 경험을 자유롭게 적어 주세요.', '장문형', 'X', 'X']
  ];
  var GUIDE = [
    ['구글 폼 자동 입력 양식 작성 방법'],
    [''],
    ['1. "설정" 시트: 폼 제목과 설명을 적어요. (설명은 비워도 돼요)'],
    ['2. "문항" 시트: 한 줄이 질문 하나예요. 예시 3줄은 지우고 내 질문으로 바꿔 쓰세요.'],
    ['3. 유형: 객관식 / 체크박스 / 단답형 / 장문형 중 고르세요. (칸을 누르면 목록이 나와요)'],
    ['4. 필수: 꼭 답해야 하면 O, 아니면 X. 비워 두면 객관식·체크박스는 O, 단답·장문은 X예요.'],
    ['5. 기타 칸 추가: O로 하면 보기 맨 아래에 "기타(직접 입력)"가 생겨요. (객관식·체크박스만)'],
    ['6. 보기1~보기15: 객관식·체크박스의 선택지를 왼쪽부터 채우세요. 단답형·장문형은 비워 두세요.'],
    ['7. 번호는 질문 앞에 "Q1." 처럼 붙어요. 비워 두면 줄 순서대로 붙어요.'],
    ['8. 저장한 뒤 크롬 확장 프로그램에서 이 파일을 올리면 열려 있는 구글 폼에 자동으로 입력돼요.']
  ];

  function cellXml(r, c, v, style) {
    if (v === '' || v == null) return '';
    var ref = colName(c) + r, s = style ? ' s="' + style + '"' : '';
    if (typeof v === 'number') return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
    return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
  }
  function sheetXml(rows, opt) {
    opt = opt || {};
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    x += '<sheetViews><sheetView workbookViewId="0">' + (opt.freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews>';
    if (opt.cols) x += '<cols>' + opt.cols.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>';
    x += '<sheetData>';
    rows.forEach(function (row, ri) {
      var cells = row.map(function (v, ci) { return cellXml(ri + 1, ci, v, ri === 0 && opt.header ? 1 : (opt.wrap ? 2 : 0)); }).join('');
      x += '<row r="' + (ri + 1) + '">' + cells + '</row>';
    });
    x += '</sheetData>';
    if (opt.validations) {
      x += '<dataValidations count="' + opt.validations.length + '">' + opt.validations.map(function (v) {
        return '<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="목록에서 고르세요" error="' + esc(v.list.join(', ')) + ' 중에서 골라 주세요." sqref="' + v.sqref + '"><formula1>"' + esc(v.list.join(',')) + '"</formula1></dataValidation>';
      }).join('') + '</dataValidations>';
    }
    return x + '</worksheet>';
  }

  // survey를 주면 그 내용으로 채운 엑셀을, 안 주면 빈 양식(예시 3줄)을 만듭니다.
  function buildTemplate(survey) {
    var NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    var typeKo = { single: '객관식', multi: '체크박스', short: '단답형', paragraph: '장문형' };
    var rows = SAMPLE;
    if (survey) {
      rows = survey.questions.map(function (q) {
        return [q.no, q.text, typeKo[q.type], q.required === false || (q.required === undefined && (q.type === 'short' || q.type === 'paragraph')) ? 'X' : 'O', q.other ? 'O' : 'X'].concat(q.options.slice(0, MAX_OPTS));
      });
    }
    var settings = sheetXml([['항목', '내용'],
      ['폼 제목', survey ? survey.title : '여기에 폼 제목을 적어 주세요'],
      ['폼 설명', survey ? survey.description : '여기에 폼 설명을 적어 주세요 (선택)']], { header: true, wrap: true, cols: [14, 70] });
    var last = MAX_ROWS + 1;
    var items = sheetXml([HEAD].concat(rows), {
      header: true, wrap: true, freeze: true,
      cols: [7, 48, 11, 8, 13].concat(Array(MAX_OPTS).fill(22)),
      validations: [
        { sqref: 'C2:C' + last, list: TYPES },
        { sqref: 'D2:E' + last, list: ['O', 'X'] }
      ]
    });
    var guide = sheetXml(GUIDE, { cols: [110] });
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ' + NS + '>' +
      '<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF673AB7"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>';
    var X = function (s) { return enc.encode(s); };
    var H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zip([
      { name: '[Content_Types].xml', data: X(H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + [1, 2, 3].map(function (i) { return '<Override PartName="/xl/worksheets/sheet' + i + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>') },
      { name: '_rels/.rels', data: X(H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
      { name: 'xl/workbook.xml', data: X(H + '<workbook ' + NS + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="설정" sheetId="1" r:id="rId1"/><sheet name="문항" sheetId="2" r:id="rId2"/><sheet name="작성 방법" sheetId="3" r:id="rId3"/></sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: X(H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + [1, 2, 3].map(function (i) { return '<Relationship Id="rId' + i + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + i + '.xml"/>'; }).join('') + '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
      { name: 'xl/styles.xml', data: X(styles) },
      { name: 'xl/worksheets/sheet1.xml', data: X(settings) },
      { name: 'xl/worksheets/sheet2.xml', data: X(items) },
      { name: 'xl/worksheets/sheet3.xml', data: X(guide) }
    ]);
  }

  // ---------- 엑셀 읽기 ----------
  async function readWorkbook(buffer) {
    var files = await unzip(buffer);
    var get = function (n) { return files[n] ? dec.decode(files[n]) : ''; };
    var shared = [], sst = get('xl/sharedStrings.xml'), m, re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
    while ((m = re.exec(sst))) shared.push(textOf(m[1] || ''));
    var wb = get('xl/workbook.xml'), rels = get('xl/_rels/workbook.xml.rels'), relMap = {};
    re = /<Relationship\b([^>]*)\/?>/g;
    while ((m = re.exec(rels))) {
      var id = /\bId="([^"]*)"/.exec(m[1]), tg = /\bTarget="([^"]*)"/.exec(m[1]);
      if (id && tg) relMap[id[1]] = tg[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/');
    }
    var sheets = [];
    re = /<sheet\b([^>]*)\/?>/g;
    while ((m = re.exec(wb))) {
      var nm = /\bname="([^"]*)"/.exec(m[1]), rid = /\br:id="([^"]*)"/.exec(m[1]);
      if (nm && rid && relMap[rid[1]]) sheets.push({ name: unesc(nm[1]), path: relMap[rid[1]] });
    }
    return sheets.map(function (s) {
      var xml = get(s.path), rows = [], rm, rre = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
      while ((rm = rre.exec(xml))) {
        var rn = /\br="(\d+)"/.exec(rm[1]), row = [], cm, cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
        while ((cm = cre.exec(rm[2] || ''))) {
          var ref = /\br="([A-Z]+\d+)"/.exec(cm[1]); if (!ref) continue;
          var t = /\bt="([^"]*)"/.exec(cm[1]), body = cm[2] || '', val = '';
          if (t && t[1] === 's') { var v = /<v>([\s\S]*?)<\/v>/.exec(body); val = v ? shared[+v[1]] || '' : ''; }
          else if (t && t[1] === 'inlineStr') val = textOf(body);
          else { var v2 = /<v>([\s\S]*?)<\/v>/.exec(body); val = v2 ? unesc(v2[1]) : ''; }
          row[colIndex(ref[1])] = String(val).trim();
        }
        rows[(rn ? +rn[1] : rows.length + 1) - 1] = row;
      }
      return { name: s.name, rows: rows };
    });
  }

  // ---------- 엑셀 → 설문 ----------
  function flag(v, dflt) {
    v = String(v == null ? '' : v).trim().toLowerCase();
    if (!v) return dflt;
    if (['o', 'ㅇ', '예', '네', 'y', 'yes', 'true', '1', '필수', '○', '●'].indexOf(v) >= 0) return true;
    if (['x', '아니오', '아니요', 'n', 'no', 'false', '0', '×'].indexOf(v) >= 0) return false;
    return dflt;
  }
  function typeOf(v) {
    v = String(v || '').replace(/\s/g, '');
    if (/^(객관식|객관식질문|단일선택|라디오)$/.test(v)) return 'single';
    if (/^(체크박스|복수선택|다중선택)$/.test(v)) return 'multi';
    if (/^(단답형|단답|짧은답변)$/.test(v)) return 'short';
    if (/^(장문형|장문|주관식|서술형)$/.test(v)) return 'paragraph';
    return null;
  }

  async function parseFile(buffer) {
    var sheets = await readWorkbook(buffer), errors = [];
    var settings = sheets.filter(function (s) { return s.name === '설정'; })[0];
    var items = sheets.filter(function (s) { return s.name === '문항'; })[0] || sheets[1] || sheets[0];
    if (!items) throw new Error('"문항" 시트를 찾지 못했어요. 내려받은 양식을 사용했는지 확인해 주세요.');
    var survey = { title: '', description: '', questions: [] };
    if (settings) settings.rows.forEach(function (r) {
      if (!r) return;
      if (r[0] === '폼 제목' && r[1] && !/^여기에/.test(r[1])) survey.title = r[1];
      if (r[0] === '폼 설명' && r[1] && !/^여기에/.test(r[1])) survey.description = r[1];
    });
    var seq = 0;
    items.rows.forEach(function (r, idx) {
      if (idx === 0 || !r) return;
      var text = (r[1] || '').trim();
      if (!text) { if (r.some(function (c) { return c; })) errors.push((idx + 1) + '행: 질문이 비어 있어요.'); return; }
      var type = typeOf(r[2]);
      if (!type) { errors.push((idx + 1) + '행: 유형을 "객관식/체크박스/단답형/장문형" 중에서 골라 주세요. (현재: "' + (r[2] || '비어 있음') + '")'); return; }
      seq++;
      var no = /\d+/.exec(r[0] || ''), num = no ? +no[0] : seq;
      var options = [];
      for (var c = 5; c < 5 + MAX_OPTS; c++) if (r[c]) options.push(r[c]);
      var isChoice = type === 'single' || type === 'multi';
      if (isChoice && !options.length && !flag(r[4], false)) { errors.push((idx + 1) + '행: 보기가 하나도 없어요.'); return; }
      var mx = /최대\s*(\d+)\s*개/.exec(text);
      survey.questions.push({
        no: num, prefix: 'Q' + num + '.', text: text, type: type,
        options: isChoice ? options : [], other: isChoice ? flag(r[4], false) : false,
        max: type === 'multi' && mx ? +mx[1] : 0,
        required: flag(r[3], isChoice)
      });
    });
    if (!survey.questions.length && !errors.length) errors.push('입력할 문항이 없어요. "문항" 시트를 채워 주세요.');
    return { survey: survey, errors: errors };
  }

  var api = { buildTemplate: buildTemplate, parseFile: parseFile, readWorkbook: readWorkbook };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ExcelSurvey = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
