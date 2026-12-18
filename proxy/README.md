# AI 프록시 배포 방법 (Cloudflare Workers)

화면은 API 키를 갖지 않고, 이 프록시가 키를 들고 AI를 대신 부릅니다. 키는 **Cloudflare에 Secret으로만** 등록하고, 저장소·채팅·`config.js`에는 절대 쓰지 마세요.

## 1. 한 번만: 준비
Cloudflare 계정(무료)과 Node.js가 필요합니다. `proxy` 폴더에서:

```powershell
npx wrangler login
```
브라우저가 열리면 Cloudflare 계정으로 로그인하고 허용합니다. (로그인은 본인이 직접 하세요.)

## 2. 배포
```powershell
cd proxy
npx wrangler deploy
```
끝에 `https://oreum-ai-proxy.<내이름>.workers.dev` 같은 주소가 나옵니다. 이 주소를 4단계에서 씁니다.

## 3. API 키 등록 (여기에만)
```powershell
npx wrangler secret put GEMINI_API_KEY
```
키를 붙여 넣으라는 입력창이 뜹니다. **터미널 입력창에 본인이 직접 붙여 넣으세요.** 화면에 글자가 안 보이는 게 정상이고, 입력 후 Enter를 누르면 됩니다.

## 4. 화면에 연결
`config.js`를 고칩니다.
```js
mode: 'proxy',
endpoint: 'https://oreum-ai-proxy.<내이름>.workers.dev',
```

## 5. 시험
GitHub Pages(`https://hmjw0777.github.io/jeju-oreum/taste.html`)에서 질문 4개에 답하고 '추천 받기' → 'AI에게도 물어보기'를 누릅니다. 안 되면 화면에 이유가 나오고 규칙 추천이 대신 보입니다.

## 설정 (wrangler.toml)
| 이름 | 뜻 |
|---|---|
| `ALLOWED_ORIGINS` | 이 주소의 화면에서 온 요청만 받음 (쉼표로 여러 개). 주소를 바꾸면 여기도 고치고 다시 `deploy` |
| `PROVIDER` | `gemini`(기본, 키 이름 `GEMINI_API_KEY`) 또는 `anthropic`(키 이름 `ANTHROPIC_API_KEY`) |
| `MODEL` | 서버가 쓸 모델 (화면이 보낸 `model` 값은 무시) |

## 이 프록시가 막아 주는 것 / 못 막는 것
- 막는 것: 허용 안 된 주소의 요청, 형식이 다른 요청(취향 값이 보기에 없음, 오름이 너무 많음 등), 너무 큰 요청, 화면이 모델을 바꿔 부르는 것. AI 쪽 오류 내용은 화면에 넘기지 않습니다.
- **못 막는 것**: 허용된 주소(GitHub Pages)에서 누군가 반복해서 누르면 그만큼 AI 사용량이 늘어납니다. 요금이 걱정되면 AI 서비스 콘솔(Google AI Studio 등)에서 **사용 한도**를 걸고, Cloudflare의 속도 제한(Rate limiting) 규칙을 추가하세요.
- 화면이 보내는 `system`(시스템 프롬프트)은 길이만 제한합니다. 프롬프트를 서버에 고정하고 싶으면 Worker 코드에 넣어 `body.system` 대신 쓰면 됩니다.

## 키를 잘못 노출했다면
AI 서비스 콘솔에서 그 키를 바로 삭제(폐기)하고 새 키를 발급받아 3단계를 다시 하세요.

## 내 컴퓨터에서 시험하기 (선택)
`proxy/.dev.vars` 파일(저장소에 안 올라가게 `.gitignore`에 있음)에 `GEMINI_API_KEY=...`를 적고 `npx wrangler dev`를 실행합니다. 이때는 `ALLOWED_ORIGINS`에 화면을 여는 주소(예: `http://localhost:8000`)가 있어야 합니다.
