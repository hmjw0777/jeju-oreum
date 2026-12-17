// AI 연결 설정은 이 파일 한 곳에서만 바꿉니다.
// 지금은 '연결 안 함'이라 AI를 부르지 않고 규칙 추천만 보여 줍니다.
//
// 주의: 이 저장소는 공개라서 API 키를 여기에 쓰면 안 됩니다.
// AI에 연결할 때는 키를 서버(프록시)에만 두고, 이 파일에는 프록시 주소만 적으세요. (docs/AI연결구조.md)
window.AI_CONFIG = {
  // 'none'  : 연결 안 함 (규칙 추천만)  ← 지금 상태
  // 'proxy' : 내가 만든 프록시 서버를 거쳐 AI에 물어봄
  mode: 'none',

  // mode가 'proxy'일 때: 프록시 주소 (POST로 {system, input}을 받아 {text}를 돌려줌)
  endpoint: '',

  // 프록시가 AI에 요청할 모델 이름(프록시가 쓰면 전달됨, 비워 두면 프록시 기본값)
  model: '',

  // AI 답을 기다리는 최대 시간(밀리초). 넘으면 규칙 추천을 대신 보여 줌
  timeoutMs: 20000,

  // 추천할 곳 수
  count: 3,

  // 매번 똑같이 보내는 고정 지시(시스템 프롬프트) 파일 위치
  systemPromptPath: 'prompts/system-prompt.md'
};
