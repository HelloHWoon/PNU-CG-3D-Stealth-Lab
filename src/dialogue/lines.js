// [MINE] 연구원 대사 (11/29, 설계 기록 192번 · Project3/P3_튜토리얼_대사표.md v1.0 — 대사·연출은 본인 결정, 문장 초안은 AI, 본인 확인)
//  화자 A = 책임연구원(차분, 지시·설명) / B = 연구원(가벼움, 농담). 자막 = 한국어(음성의 번역), 음성 = 영어(오픈소스 TTS로 미리 만든 파일)
//  조작키는 음성·자막에 넣지 않음 — 키는 화면 안내(HUD의 [키] 형식)로 따로 띄움 (본인 결정: 음성에서 'Tab을 눌러'는 어울리지 않음)
//  say = TTS에 넣는 글(읽는 법이 다를 때만, 예: R-07 → "R zero seven"). 음성 파일 = audio/voice/<ID 소문자>.ogg (tools/voice/make_voice.py)
export const SPEAKER = { A: '책임연구원', B: '연구원' };
export const SPEAKER_EN = { A: 'Lead Researcher', B: 'Researcher' };   // 언어 = 영어일 때 (11/29)

export const LINES = {
  // ---- 1스테이지 빈 공간 튜토리얼 ----
  V1:  { who: 'A', ko: '시험 개체 R-07, 시뮬레이션 접속 확인.', en: 'Test unit R-07, simulation link confirmed.', say: 'Test unit R zero seven. Simulation link confirmed.' },
  V2:  { who: 'A', ko: '목표는 하나다. 들키지 말고 출구까지 가라.', en: 'One objective. Reach the exit without being seen.' },
  V3:  { who: 'A', ko: '저게 감시 카메라다. 빨간 빛이 닿는 곳은 전부 감시 구역이다.', en: "That's a security camera. Anything its red light touches is watched." },
  V4:  { who: 'B', ko: '닿으면 어떻게 되냐고? 직접 겪어 보면 알겠지.', en: "What happens if it sees you? You'll find out." },
  V5:  { who: 'A', ko: '해킹 모드로 전환해 봐.', en: 'Switch to hack mode.' },
  V5b: { who: 'B', ko: '뭘 망설여? 그냥 켜 봐.', en: 'What are you waiting for? Switch it on.' },
  V6:  { who: 'A', ko: '해킹 모드에선 시간이 느려지고, 벽 너머까지 보인다.', en: 'In hack mode, time slows down and you can see through walls.' },
  V7:  { who: 'A', ko: '카메라를 잠깐 바라봐. 감시 범위가 바닥에 표시될 거다.', en: 'Keep your eyes on the camera for a moment. Its coverage will show on the floor.' },
  V7b: { who: 'B', ko: '카메라 말이야. 저기 빨간 거, 잠깐 쳐다봐.', en: 'The camera. The red one. Just look at it.' },   // 11/30: 분석할 때까지 기다림 (8초 뒤 한 번)
  V8:  { who: 'B', ko: '로봇이 생각을 할 수 있는진 모르겠지만, 생각할 시간은 준 거야.', en: "Not sure robots can think, but now you've got time to." },
  V9:  { who: 'A', ko: '좋아. 시뮬레이션 개시.', en: 'Good. Starting the simulation.' },
  // ---- 1스테이지 맵 ----
  M1:  { who: 'B', ko: '차 뒤에서 몸을 낮춰. 거기선 카메라가 못 봐.', en: "Stay low behind the cars. The cameras can't see you there." },
  M2:  { who: 'A', ko: '단말기로 문을 열 수 있다. 가까이 가서 접속해.', en: 'Terminals open doors. Get close and plug in.' },
  M3:  { who: 'A', ko: '엘리베이터 호출 확인. 타라.', en: "Elevator's on its way. Get in." },
  // ---- 발각 (모든 스테이지) ----
  D1:  { who: 'A', ko: '발각. 기록하고 리셋.', en: 'Detected. Logged. Resetting.' },
  D2:  { who: 'B', ko: '아, 저건 아팠겠다.', en: 'Ooh. That one hurt.' },
  D3:  { who: 'A', ko: '다시. 이번엔 빛을 보고 움직여.', en: 'Again. Watch the light this time.' },
  D4:  { who: 'B', ko: '괜찮아, 로봇은 다시 만들면 되니까.', en: "Don't worry. We can always rebuild you." },
  D5:  { who: 'A', ko: '막히면 해킹 모드를 써. 생각할 시간이 생긴다.', en: 'Stuck? Use hack mode. It buys you time to think.' },
  // ---- 스테이지 통과 ----
  C1:  { who: 'A', ko: '발각 0회. 나쁘지 않군.', en: 'Zero detections. Not bad.' },
  C2:  { who: 'B', ko: '살아서 나왔으면 된 거지.', en: "You made it out. That's what counts." },
  // ---- 2스테이지 ----
  'S2-1': { who: 'A', ko: '2단계. 이번엔 해킹을 허용한다.', en: 'Phase two. Hacking is now authorized.' },
  'S2-2': { who: 'A', ko: '카메라를 조준해서 강제 종료하면 6초 동안 꺼진다.', en: 'Target a camera and force a shutdown. It stays dark for six seconds.' },
  'S2-3': { who: 'B', ko: '대신 처리 용량이 들어. 아주 천천히 차니까 아껴 써.', en: 'It costs capacity, and that refills slowly. Spend it wisely.' },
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
  'S3-9': { who: 'A', ko: '여기서부턴 돌아갈 수 없다. 출구는 클린룸 안쪽 엘리베이터다.', en: 'No going back now. Your exit is the elevator at the back of the clean room.' },
  // ---- 마지막 ----
  E1:  { who: 'A', ko: '전 단계 통과. 시험 종료.', en: 'All phases cleared. Test complete.' },
  E2:  { who: 'B', ko: '다음 버전은 커피도 타 줬으면 좋겠다.', en: 'Next version should make coffee.' },
  // ==== 2차 (11/29, 설계 기록 195번 — 본인: 상황 대사·재촉·재시작·스테이지별·발각 누적, 농담 강도 높게. 자막·영어 원문 점검 후 확정) ====
  // ---- 단말기 재촉 (1스테이지: 단말기를 보고도 20초·45초 동안 안 씀, 노출 0일 때) ----
  N1:  { who: 'B', ko: '뭐 해? 저 까만 거 눌러 보라니까.', en: 'What are you doing? Just use the black box.' },
  N2:  { who: 'A', ko: '단말기 앞까지 가서 접속해. 문은 저절로 안 열린다.', en: "Walk up to the terminal. Doors don't open themselves." },
  // ---- 상황 대사 ----
  X1:  { who: 'B', ko: '아, 출구가 코앞이었는데!', en: 'Oh, the exit was right there!' },
  X2:  { who: 'A', ko: '열렸다고 끝난 게 아니다.', en: "An open door isn't a finish line." },
  X3:  { who: 'B', ko: '번호 보고도 틀려? 너 로봇 맞아?', en: 'You saw the number and still got it wrong? Are you even a robot?' },
  X4:  { who: 'A', ko: '세 번째 오답이다. 전부 기록되고 있다.', en: "Third wrong code. It's all on record." },
  X5:  { who: 'B', ko: '찾았다. 이제 그 번호만 기억해.', en: 'There it is. Just remember the number.' },
  X6:  { who: 'B', ko: '휴, 아슬아슬했다.', en: 'Phew. That was close.' },
  X7:  { who: 'A', ko: '해킹 모드라고 안 보이는 건 아니다.', en: "Hack mode doesn't make you invisible." },
  X8:  { who: 'B', ko: '드론 앞은 안 된다니까. 뒤로 붙으라고.', en: 'I told you. Stay behind the drone.' },
  X9:  { who: 'B', ko: '꺼졌다! 6초야, 서둘러.', en: "It's down! Six seconds, move!" },
  X10: { who: 'A', ko: '시작하자마자? 다시.', en: 'Already? Again.' },
  // ---- 발각 원인 ----
  XD1:  { who: 'B', ko: 'CCTV가 영원히 꺼질 줄 알았어?', en: 'Did you think that camera would stay off forever?' },
  XD1b: { who: 'A', ko: '완벽한 타이밍이로군.', en: 'Impeccable timing.' },
  XD2:  { who: 'A', ko: '앉기만 했어도 안 보였을 거다.', en: "If you'd crouched, it wouldn't have seen you." },
  XD3:  { who: 'B', ko: '거기서 왜 뛰어?', en: 'Why would you jump there?' },
  XD4:  { who: 'A', ko: '번호는 숨어서 눌러. 입력하는 동안에도 카메라는 본다.', en: 'Enter the code from cover. The cameras watch while you type.' },
  XD5:  { who: 'B', ko: '남의 눈 빌리다가 네 몸은 잊었지?', en: 'Too busy borrowing eyes to mind your own body?' },
  XD6:  { who: 'B', ko: '경고음 못 들었어?', en: "Didn't you hear the warning?" },
  XD7:  { who: 'B', ko: '또 저 카메라야. 원수라도 졌어?', en: 'That camera again? What did you do to it?' },
  XD8:  { who: 'A', ko: '같은 자리에서 세 번째다. 다른 길을 찾아.', en: 'Third time in the same spot. Find another way.' },
  XD9:  { who: 'B', ko: '카드키는 챙겼는데…', en: 'Well, at least you got the keycard...' },
  XD10: { who: 'A', ko: '클린룸 입장 5초 만에 퇴장. 신기록이다.', en: 'Five seconds in the clean room. A new record.' },
  // ---- 발각 누적 (그 스테이지 3·5·…·17번째) ----
  XM3:  { who: 'A', ko: '괜찮다. 실패도 데이터다.', en: "It's fine. Failure is data too." },
  XM5:  { who: 'B', ko: '다섯 번째. 데이터는 이제 충분하거든?', en: 'Fifth time. We have plenty of data now, thanks.' },
  XM7:  { who: 'A', ko: '학습률: 기대 이하.', en: 'Learning rate: below expectations.' },
  XM9:  { who: 'B', ko: '잠깐 쉬어도 돼. 우린 커피 마시고 있을게.', en: "Take a break. We'll be having coffee." },
  XM11: { who: 'A', ko: '이쯤 되면 설계 결함인지 확인해 봐야겠군.', en: 'At this point, I should check for a design flaw.' },
  XM13: { who: 'B', ko: 'R-07, 혹시 들키는 게 목표야?', en: 'R-07, are you trying to get caught?', say: 'R zero seven, are you trying to get caught?' },
  XM15: { who: 'A', ko: '서두르지 마. 해킹 모드에서 천천히 다시 살펴봐.', en: 'Don\'t rush. Go into hack mode and look around slowly.' },
  XM17: { who: 'B', ko: "보고서에 뭐라고 쓰지… '열심히 함'?", en: 'What do I even write in the report... "tried hard"?' },
  // ---- 발각: 비꼬기 (그 스테이지 3번째 발각부터) ----
  D6:  { who: 'B', ko: '와, 카메라들이 널 진짜 좋아하네.', en: 'Wow, the cameras really love you.' },
  D7:  { who: 'A', ko: "잠입의 '잠' 자도 모르는군.", en: "You don't know the first thing about stealth." },
  D8:  { who: 'B', ko: '로봇 청소기도 이것보단 잘 숨겠다.', en: 'A robot vacuum would hide better than that.' },
  D9:  { who: 'A', ko: "목표 다시 읽어 줄까? '들키지 말고'.", en: 'Should I repeat the objective? "Without being seen."' },
  // ---- 발각: 스테이지별 ----
  DS1a: { who: 'B', ko: '차 뒤에 숨으라니까.', en: 'Behind the cars, remember?' },
  DS1b: { who: 'A', ko: '빨간 빛 안에 너무 오래 있었다.', en: 'You stayed in the red light too long.' },
  DS2a: { who: 'A', ko: '끌 수 있을 때 껐어야지.', en: 'You should have shut it down.' },
  DS2b: { who: 'B', ko: '컨테이너는 숨으라고 있는 거야.', en: 'Containers are there to hide behind.' },
  DS3a: { who: 'B', ko: '여긴 먼지 한 톨까지 다 보이는 곳이야.', en: 'In here, they notice every speck of dust.' },
  DS3b: { who: 'A', ko: '여기선 실수 한 번이 비싸다.', en: 'Mistakes cost a lot here.' },
  // ---- 재시작 (그 스테이지 재시작 1~3번째만) ----
  R0a: { who: 'A', ko: '다시 간다. 이번엔 경로를 먼저 봐.', en: 'Again. Plan your route first this time.' },
  R0b: { who: 'B', ko: '괜찮아, 시뮬레이션이잖아.', en: "It's fine. It's only a simulation." },
  R1a: { who: 'B', ko: '차 뒤에서 앉는 거 잊지 마.', en: 'Remember, crouch behind the cars.' },
  R1b: { who: 'A', ko: '관리실 카메라는 좌우로 돈다. 틈을 기다려.', en: 'The office camera sweeps side to side. Wait for the gap.' },
  R2a: { who: 'A', ko: '용량을 아껴. 길목마다 한 번이면 된다.', en: 'Save capacity. One shutdown per choke point.' },
  R2b: { who: 'B', ko: '드론은 뒤에서 따라가면 안전해.', en: "Follow the drone from behind and you're safe." },
  R3a: { who: 'A', ko: '클린룸 입구부터 다시. 용량은 채워 놨다.', en: "Back at the clean room entrance. Capacity's full." },
  R3b: { who: 'B', ko: '카드키, 비밀번호, 순서대로. 천천히.', en: 'Keycard, then passcode. One step at a time.' },
  // ---- 해킹 ----
  XG1: { who: 'A', ko: '잘했다. 그렇게 하는 거다.', en: "Well done. That's how it's done." },        // 11/30: 2스테이지 첫 강제 종료 (첫 카메라면 X9 대신, 드론이면 XH3 앞)
  XG2: { who: 'A', ko: '좋아. 이제 그 카메라가 보는 걸 너도 본다.', en: 'Good. Now you see what it sees.' },   // 11/30: 3스테이지 첫 시점 보기
  XK1: { who: 'B', ko: '연달아 끄네. 해킹 좀 다룰 줄 아는데?', en: 'Back to back? You actually know how to hack.' },          // 11/30: 해킹 모드 한 번에 강제 종료 2개째
  XK2: { who: 'B', ko: '공중에서 연달아? 참 화려하게도 한다.', en: 'Mid-air, back to back? Showing off, are we?' },          // 11/30: 공중에서 강제 종료 2개째
  XH2: { who: 'B', ko: '용량 바닥. 이제 몸으로 버텨.', en: "Capacity's empty. You're on your own now." },
  XH3: { who: 'B', ko: '오, 가엾어라. 금방 다시 뜨겠지만.', en: "Aw, poor thing. It'll be back up soon, though." },
  XH4: { who: 'B', ko: '생각은 충분히 한 것 같은데?', en: "I think you've thought it through by now." },
  // ---- 진행 ----
  XP1:  { who: 'B', ko: '엘리베이터가 기다리잖아. 안 타?', en: "The elevator's waiting. Getting in?" },
  XP2:  { who: 'B', ko: 'R-07? 멈춘 거 아니지?', en: "R-07? You didn't freeze, did you?", say: "R zero seven? You didn't freeze, did you?" },
  XP3:  { who: 'B', ko: '그건 아까 열었잖아.', en: 'You already opened that one.' },
  XP5:  { who: 'B', ko: '레이저는 못 지나가. 들여다보기만 해.', en: "You can't get past the lasers. Just look." },
  XP6:  { who: 'B', ko: '성질도 급하긴. 누가 만들었는지 알 것 같네.', en: 'So impatient. I can guess who built you.' },
  XP6r: { who: 'A', ko: '…계속하지.', en: '...Moving on.' },
  XP7:  { who: 'A', ko: '설명은 필요 없다 이거지. 시작한다.', en: 'No briefing needed? Starting now.' },
  // ---- 통과 ----
  XC1: { who: 'B', ko: '드디어! 고생했어.', en: 'Finally! Nice work.' },
  XC2: { who: 'A', ko: '해킹 없이 통과라니. 기록해 둔다.', en: 'Cleared without hacking. Noting that.' },
  XC3: { who: 'B', ko: '들키기 직전이었어! 운 좋네.', en: 'You were almost caught! Lucky.' },
};


/** 음성 파일 이름 (ID 소문자) */
export const voiceFile = (id) => `${id.toLowerCase()}.ogg`;
