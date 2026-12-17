"""oreums.json -> oreums-data.js (브라우저에서 file:// 로 열어도 읽히도록 변수로 감싼 사본)
oreums.json을 고친 뒤에는 이 파일을 다시 실행하세요:  python tools/make_oreums_data.py
"""
import json
d = json.load(open('oreums.json', encoding='utf-8'))
open('oreums-data.js', 'w', encoding='utf-8', newline='\n').write(
    '// oreums.json에서 자동으로 만든 파일입니다. 직접 고치지 마세요.\nwindow.OREUMS = ' + json.dumps(d['oreums'], ensure_ascii=False) + ';\n')
print(len(d['oreums']), 'oreums')
