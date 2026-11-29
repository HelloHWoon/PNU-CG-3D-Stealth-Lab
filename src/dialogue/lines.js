// [MINE] 연구원 대사 (11/29, 설계 기록 192번 · Project3/P3_튜토리얼_대사표.md v1.0 — 대사·연출은 본인 결정, 문장 초안은 AI, 본인 확인)
//  화자 A = 책임연구원(차분, 지시·설명) / B = 연구원(가벼움, 농담). 자막 = 한국어(음성의 번역), 음성 = 영어(오픈소스 TTS로 미리 만든 파일)
//  조작키는 음성·자막에 넣지 않음 — 키는 화면 안내(HUD의 [키] 형식)로 따로 띄움 (본인 결정: 음성에서 'Tab을 눌러'는 어울리지 않음)
//  say = TTS에 넣는 글(읽는 법이 다를 때만, 예: R-07 → "R zero seven"). 음성 파일 = audio/voice/<ID 소문자>.ogg (tools/voice/make_voice.py)
export const SPEAKER = { A: '책임연구원', B: '연구원' };

export const LINES = {
  // ---- 1스테이지 빈 공간 튜토리얼 ----
  V1:  { who: 'A', ko: '시험 개체 R-07, 시뮬레이션 접속 확인.', en: 'Test unit R-07, simulation link confirmed.', say: 'Test unit R zero seven. Simulation link confirmed.' },
  V2:  { who: 'A', ko: '목표는 하나다. 들키지 말고 출구까지 가라.', en: 'One objective. Reach the exit without being seen.' },
  V3:  { who: 'A', ko: '저게 감시 카메라다. 빨간 빛이 닿는 곳은 전부 감시 구역이야.', en: "That's a security camera. Anything its red light touches is watched." },
  V4:  { who: 'B', ko: '닿으면 어떻게 되냐고? 직접 겪어 보면 알겠지.', en: "What happens if it sees you? You'll find out." },
  V5:  { who: 'A', ko: '해킹 모드로 전환해 봐.', en: 'Switch to hack mode.' },
  V5b: { who: 'B', ko: '뭘 망설여? 그냥 켜 봐.', en: 'What are you waiting for? Switch it on.' },
  V6:  { who: 'A', ko: '해킹 모드에선 시간이 느려지고, 벽 너머까지 보인다.', en: 'In hack mode, time slows down and you can see through walls.' },
  V7:  { who: 'A', ko: '카메라를 잠깐 바라봐. 감시 범위가 바닥에 표시될 거다.', en: 'Hold your gaze on the camera. Its coverage will show on the floor.' },
  V8:  { who: 'B', ko: '로봇이 생각을 할 수 있는진 모르겠지만, 생각할 시간은 준 거야.', en: "Not sure robots can think, but now you've got time to." },
  V9:  { who: 'A', ko: '좋아. 시뮬레이션 개시.', en: 'Good. Starting the simulation.' },
  // ---- 1스테이지 맵 ----
  M1:  { who: 'B', ko: '차 뒤에서 몸을 낮추면 카메라가 못 본다던데.', en: "Stay low behind the cars. The cameras can't see you there." },
  M2:  { who: 'A', ko: '단말기로 문을 열 수 있다. 가까이 가서 접속해.', en: 'Terminals open doors. Get close and plug in.' },
  M3:  { who: 'A', ko: '엘리베이터 호출 확인. 타라.', en: "Elevator's on its way. Get in." },
  // ---- 발각 (모든 스테이지) ----
  D1:  { who: 'A', ko: '발각. 기록하고 리셋.', en: 'Detected. Logged. Resetting.' },
  D2:  { who: 'B', ko: '아, 저건 아프겠다.', en: 'Ooh. That one hurt.' },
  D3:  { who: 'A', ko: '다시. 이번엔 빛을 보고 움직여.', en: 'Again. Watch the light this time.' },
  D4:  { who: 'B', ko: '괜찮아, 로봇은 다시 만들면 되니까.', en: "Don't worry. We can always rebuild you." },
  D5:  { who: 'A', ko: '막히면 해킹 모드를 써. 시간은 충분하다.', en: 'Stuck? Use hack mode. You have time.' },
  // ---- 스테이지 통과 ----
  C1:  { who: 'A', ko: '발각 0회. 나쁘지 않군.', en: 'Zero detections. Not bad.' },
  C2:  { who: 'B', ko: '살아서 나왔으면 된 거지.', en: "You made it out. That's what counts." },
  // ---- 2스테이지 ----
  'S2-1': { who: 'A', ko: '2단계. 이번엔 해킹을 허용한다.', en: 'Phase two. Hacking is now authorized.' },
  'S2-2': { who: 'A', ko: '카메라를 조준해서 강제 종료하면 6초 동안 꺼진다.', en: 'Target a camera and force a shutdown. It stays dark for six seconds.' },
  'S2-3': { who: 'B', ko: '대신 처리 용량을 써. 아주 천천히 차니까 아껴 써.', en: 'It costs capacity, and that refills slowly. Spend it wisely.' },
  'S2-4': { who: 'B', ko: '드론 탐조등은 앞쪽 바닥을 비춰. 뒤로 따라붙어.', en: "A drone's light sweeps the floor ahead. Stay behind it." },
  'S2-5': { who: 'A', ko: '용량 부족. 기다리거나 다른 길을 찾아.', en: 'Not enough capacity. Wait, or find another way.' },
  // ---- 3스테이지 ----
  'S3-1': { who: 'A', ko: '마지막 단계. 클린룸에 들어가려면 카드키와 비밀번호가 필요하다.', en: "Final phase. You'll need a keycard and a passcode to reach the clean room." },
  'S3-2': { who: 'B', ko: '비밀번호는 누가 화이트보드에 적어 놨던데. 보안 훌륭하네.', en: 'Someone wrote the passcode on a whiteboard. Great security.' },
  'S3-3': { who: 'A', ko: "이번엔 '시점 보기'도 된다. 6초 동안 카메라의 눈으로 보는 거지.", en: "Now you can borrow a camera's eyes. Six seconds at a time." },
  'S3-4': { who: 'B', ko: '카드키 없이는 안 열려. 경비실부터 가 봐.', en: "It won't open without a keycard. Try the security office." },
  'S3-5': { who: 'A', ko: '카드키 확보. 리더는 방진복 탈의실 입구에 있다.', en: "Keycard acquired. The reader's by the changing room." },
  'S3-6': { who: 'B', ko: '찍지 말고 화이트보드를 찾아봐.', en: 'Stop guessing. Find the whiteboard.' },
  'S3-7': { who: 'A', ko: '오염 제거 중. 처리 용량도 채워 주지.', en: "Decontaminating. We'll top up your capacity, too." },
  'S3-8': { who: 'B', ko: '로봇 먼지 털어 주는 건 처음 보네.', en: "First time I've seen anyone dust off a robot." },
  'S3-9': { who: 'A', ko: '여기서부턴 돌아갈 수 없다. 출구는 클린룸 안쪽 엘리베이터다.', en: "No going back now. The exit's the elevator inside the clean room." },
  // ---- 마지막 ----
  E1:  { who: 'A', ko: '전 단계 통과. 시험 종료.', en: 'All phases cleared. Test complete.' },
  E2:  { who: 'B', ko: '다음 버전은 커피도 타 줬으면 좋겠다.', en: 'Next version should make coffee.' },
};

/** 음성 파일 이름 (ID 소문자) */
export const voiceFile = (id) => `${id.toLowerCase()}.ogg`;
