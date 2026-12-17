# AI 연결 구조

취향 입력 결과 화면에서 **규칙 추천**은 항상 계산하고, **AI 추천**은 연결했을 때만 덧붙입니다. 지금은 `config.js`가 `연결 안 함`이라 AI를 부르지 않습니다.

## 한눈에 보는 그림

```
 [ 취향 입력 화면 taste.html ]  질문 4개 → '추천 받기'
            │ 답: 동행·컨디션·시간·풍경
            ▼
 ┌──────────────────────────────────────────────────────────┐
 │ 결과 화면 (taste.html)                                    │
 │                                                          │
 │  ① 항상: 규칙 추천 ─────────── recommend.js ◄── oreums-data.js (oreums.json 사본)
 │         (점수 규칙: docs/추천규칙.md)                     │
 │                                                          │
 │  ② 'AI에게도 물어보기' 버튼 ─── ai.js ◄── config.js (연결 설정)
 │         mode = 'none' ? ──예──► 버튼 꺼짐, 규칙 추천만 보여 줌
 │              │아니오(proxy)                               │
 │              ▼                                           │
 │      prompts/system-prompt.md 읽기 (고정 지시)            │
 │              │                                           │
 │              ▼  요청 {system, input}                      │
 └──────────────┼───────────────────────────────────────────┘
                ▼
        [ 프록시 서버 proxy/worker.js (Cloudflare Workers) ]  ← API 키는 여기 Secret에만
                │  AI 모델 호출
                ▼
              [ AI ]
                │  답 {text: "<JSON>"}
                ▼
        ai.js가 답을 검사 ──── 형식 OK + 목록 안 오름 3곳? ──예──► AI 추천 카드(이유·코스)
                                       │아니오 / 시간 초과 / 네트워크 오류 / HTTP 오류
                                       ▼
                         안내 문구 + 규칙 추천 카드를 대신 보여 줌
```

## 파일별 역할

| 파일 | 역할 | 고치는 때 |
|---|---|---|
| `taste.html` | 질문 4개, 결과 카드, 'AI에게도 물어보기' 버튼, 실패 시 대체 표시 | 화면을 바꿀 때 |
| `config.js` | **AI 연결 설정 한 곳**: `mode`(`none`/`proxy`), `endpoint`, `model`, `timeoutMs`, `count`, 시스템 프롬프트 경로 | AI를 켜고 끌 때 |
| `prompts/system-prompt.md` | **AI에게 매번 똑같이 보내는 고정 지시**: 역할, `oreums.json` 안에서만 고르기, 말투, 답 형식 | AI 말투·규칙을 바꿀 때 |
| `ai.js` | 요청 만들기, 보내기, 시간 제한, **답 검사**, 실패 이유 문구 | 요청·답 형식을 바꿀 때 |
| `recommend.js` | 규칙 추천(점수 계산). AI가 안 될 때의 대체 결과 | 점수 규칙을 바꿀 때 |
| `oreums.json` / `oreums-data.js` | 오름 데이터 / 브라우저용 사본 (`python tools/make_oreums_data.py`로 다시 만듦) | 오름 정보를 고칠 때 |
| `proxy/worker.js` | **키를 가진 프록시**: 허용된 주소·형식만 받아 Anthropic API를 부르고 `{text}`를 돌려줌 | AI 서비스·모델·제한을 바꿀 때 |
| `proxy/wrangler.toml`, `proxy/README.md` | 프록시 설정(허용 주소, 모델) / 배포·키 등록 방법 | 배포할 때 |
| `docs/추천규칙.md` | 규칙 추천의 점수표 | 점수 규칙을 바꿀 때 |
| `docs/AI연결구조.md` | 이 문서 | 구조가 바뀔 때 |

## 요청 형식 (화면 → 프록시)

`POST {endpoint}` · `Content-Type: application/json`

```json
{
  "system": "<prompts/system-prompt.md 의 '---' 아래 내용 전체>",
  "model": "",
  "input": {
    "preferences": { "who": "가족", "cond": "피곤해요", "time": "1시간 안쪽", "view": "노을" },
    "count": 3,
    "oreums": [
      { "id": 4, "name": "용눈이오름", "region": "중산간", "address": "제주시 구좌읍 종달리",
        "climb_min": 20, "walking": { "...": "..." }, "difficulty": "쉬움",
        "companions": ["커플","가족","혼자","친구"], "mood_tags": ["노을","억새"],
        "rainy_day_ok": false, "rainy_day_note": "…", "one_liner": "…",
        "check_needed": false, "best_season": { "...": "..." } }
    ]
  }
}
```

- `oreums`는 `oreums.json`의 24곳 전체(필요한 항목만)입니다. 약 1만 1천 자입니다.
- 프록시는 `system`을 AI의 시스템 지시로, `input`을 사용자 메시지로 넣어 AI를 부르면 됩니다.

## 답 형식 (프록시 → 화면)

프록시는 `{ "text": "<AI가 쓴 글>" }`를 돌려줍니다. (`recommendations`가 바로 든 JSON도 받습니다.) AI가 쓴 글은 이 JSON이어야 합니다.

```json
{
  "recommendations": [
    { "id": 4, "reason": "고른 답을 짚은 한 줄 이유", "course": "코스 설명 2~3문장" },
    { "id": 6, "reason": "…", "course": "…" },
    { "id": 14, "reason": "…", "course": "…" }
  ],
  "closing": "마무리 한마디(선택)"
}
```

## 답 검사 (ai.js `parseResponse`)

다음 중 하나라도 어긋나면 **그 답은 버리고** 규칙 추천을 보여 줍니다.

| 검사 | 이유 |
|---|---|
| JSON으로 읽히는가 (```json 코드 표시는 벗겨 줌) | 깨진 답 방지 |
| `recommendations`가 배열이고 `count`(3)개 이상인가 | 모자란 답 방지 |
| 모든 `id`가 `oreums.json`에 있는가 | **목록에 없는 오름을 지어내는 것 방지** |
| `id`가 겹치지 않는가 | 같은 오름 반복 방지 |
| `reason`, `course`가 비어 있지 않은가 | 빈 카드 방지 |

오름 이름·높이·시간은 AI의 글이 아니라 `oreums.json` 값으로 카드에 그립니다. AI가 쓰는 것은 `reason`, `course`, `closing`뿐입니다.

## 대체(폴백) 동작

| 상황 | 화면에 나오는 것 |
|---|---|
| `mode: 'none'` (지금) | 'AI 추천: 연결 안 함', 버튼 꺼짐, 규칙 추천 |
| `endpoint`가 비어 있음 | 안내 문구 + 규칙 추천 |
| 시간 초과(`timeoutMs`) | "AI가 너무 늦게 답해서…" + 규칙 추천 |
| 네트워크 오류 | "AI와 이어지지 않아서…" + 규칙 추천 |
| HTTP 오류(예: 500) | "AI가 답하지 못해서(http-500)…" + 규칙 추천 |
| 답 검사 실패 | "AI의 답이 알아볼 수 없거나…" + 규칙 추천 |
| 성공 | `AI 추천` 표시 카드(이유·코스), '규칙 추천 다시 보기' 버튼 |

## AI를 켜려면

1. `proxy/README.md`대로 프록시를 배포하고, **키는 `wrangler secret put ANTHROPIC_API_KEY`로 Cloudflare에만 등록**합니다. (프록시 코드는 이 저장소에 있고, 키는 들어 있지 않습니다.)
2. `config.js`에서 `mode: 'proxy'`, `endpoint: '프록시 주소'`로 바꿉니다.
3. 프록시의 `ALLOWED_ORIGINS`(`proxy/wrangler.toml`)에 이 사이트 주소가 들어 있어야 합니다. (기본: GitHub Pages와 `localhost:8000`)
4. 파일을 `file://`로 열면 시스템 프롬프트 파일을 읽지 못해 규칙 추천으로 돌아갑니다. 웹 서버나 GitHub Pages로 여세요.

> **API 키를 `config.js`나 다른 화면 파일에 넣지 마세요.** 이 저장소는 공개이고, 화면 파일은 누구나 볼 수 있습니다.

## 확인한 것

- 화면: 가짜 프록시로 연결 안 함 / 정상 답 / 목록에 없는 오름이 섞인 답 / HTTP 500 / 시간 초과 / 연결 불가를 시험했고 모두 의도대로 동작했습니다.
- 프록시(`proxy/worker.js`): 가짜 AI 서버로 허용·거부 출처, 형식 검사, 키 미등록, AI 오류를 시험했습니다. 화면이 보낸 `model` 값은 무시되고, AI 오류 내용은 화면에 넘어가지 않는 것도 확인했습니다.
- **실제 Cloudflare 배포와 실제 AI 호출은 해 보지 않았습니다.** 배포와 키 등록은 계정 주인이 직접 해야 합니다.
