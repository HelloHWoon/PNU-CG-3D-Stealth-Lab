// [MINE] 언어 (11/29 본인 요청: 옵션에 한국어 / 영어, 기본 한국어)
//  · 화면 글자: 코드에서는 L('한국어', 'English')로 두 말을 나란히 적음 — 문장 하나에 두 말이 같이 보여 고치기 쉬움(사전 파일과 어긋날 일이 없음)
//  · 데이터 이름(스테이지 제목·목표·문·단말기·물건·해킹 이름): 원본은 한국어, 영어는 아래 NAMES 표 — tr(이름)
//  · index.html의 고정 글자: data-en 속성(영어)을 두고 applyStatic()이 바꿔 끼움 (한국어는 처음 내용을 data-ko에 보관)
//  · 연구원 자막: 한국어 = 자막(ko), 영어 = 음성 원문(en) — 음성은 언제나 영어 (dialogue/radio.js)
//  · 개발용 성능 표시(F3)·콘솔 메시지는 한국어 그대로
export let LANG = 'ko';
const listeners = new Set();
export function setLang(l) {
  const n = l === 'en' ? 'en' : 'ko';
  if (n === LANG && document.documentElement.lang === n) return;
  LANG = n; document.documentElement.lang = n; applyStatic();
  for (const f of listeners) f(n);
}
export const onLang = (f) => listeners.add(f);
/** 두 말 중 지금 언어 */
export const L = (ko, en) => (LANG === 'en' ? en : ko);

const NAMES = {
  // 스테이지
  '지하 주차장': 'Underground Parking', '물류 창고': 'Warehouse', '반도체 연구동': 'Semiconductor Lab', '감시 회피': 'Evasion', '메뉴': 'Menu',
  '관리실 문을 열고, 관리실 단말기로 출구 엘리베이터를 불러 타기': 'Open the office door, then call the exit elevator from the office terminal',
  '컨테이너 안 단말기로 보안 게이트를 열고, 관리 부스 단말기로 엘리베이터를 불러 관리실로': 'Open the security gate from the terminal in the container, then call the elevator from the booth terminal',
  '카드키와 비밀번호로 에어 샤워를 지나, 클린룸 출구 엘리베이터로': 'Use the keycard and passcode to pass the air shower, then reach the clean room exit elevator',
  '단말기로 출구 레이저를 끄고, 들키지 않고 나가기': 'Disable the exit laser with the terminal and leave unseen',
  '단말기로 문을 열고, 들키지 않고 출구로 나가기': 'Open doors with terminals and reach the exit unseen',
  // 문
  '관리실 문': 'Office Door', '출구 엘리베이터': 'Exit Elevator', '출구 레이저': 'Exit Laser', '출구 셔터': 'Exit Shutter', '보안 게이트': 'Security Gate',
  '출입 통제 레이저': 'Access Laser', '에어 샤워 안쪽 문': 'Air Shower Inner Door', '에어 샤워 바깥 문': 'Air Shower Outer Door', '탈의실 문': 'Changing Room Door',
  // 단말기·물건·위치
  '단말기': 'Terminal', '카드 리더': 'Card Reader', '키패드': 'Keypad', '카드키': 'Keycard', '카드키 (경비실 책상)': 'Keycard (security desk)',
  '방진복 탈의실 입구': 'Changing room entrance', '에어 샤워 입구': 'Air shower entrance',
  // 문 동사
  '열기': 'open', '열림': 'open', '닫힘': 'closed', '해제': 'disable', '해제됨': 'disabled', '켜짐': 'on',
  // 해킹
  '강제 종료': 'Force Shutdown', '시점 보기': 'Camera View', '감시 카메라': 'Security Camera', '순찰 드론': 'Patrol Drone',
  '이 시험실에서는 해킹 차단 — 보기·분석만': 'Hacking is blocked in this test — view and analyze only', '이 대상에는 쓸 수 없음': 'Not usable on this target',
  '닿지 않음': 'Out of reach', '재사용 대기': 'Cooling down', '이미 꺼져 있음': 'Already off', '꺼져 있음 (볼 수 없음)': 'Off (no view)',
};
/** 데이터 이름: 영어면 표에서, 없으면 원본. '단말기 T-1'처럼 앞말 + 번호는 앞말만 바꿈 */
export function tr(s) {
  if (LANG !== 'en' || s == null) return s;
  if (NAMES[s]) return NAMES[s];
  const m = /^(단말기|카드 리더|키패드)\s+(.+)$/.exec(s);
  if (m) return `${NAMES[m[1]]} ${m[2]}`;
  if (/^처리 용량 부족 \((\d+) 필요\)$/.test(s)) return s.replace(/^처리 용량 부족 \((\d+) 필요\)$/, 'Not enough capacity ($1 needed)');
  if (/^너무 멂/.test(s)) return s.replace('너무 멂', 'Too far');
  return s;
}

/** index.html 고정 글자 바꾸기: data-en이 있는 요소. 처음 한 번 한국어 내용을 data-ko에 보관 */
export function applyStatic() {
  for (const el of document.querySelectorAll('[data-en]')) {
    if (el.dataset.ko == null) el.dataset.ko = el.innerHTML;
    el.innerHTML = LANG === 'en' ? el.dataset.en : el.dataset.ko;
  }
  for (const el of document.querySelectorAll('[data-en-title]')) {
    if (el.dataset.koTitle == null) el.dataset.koTitle = el.title;
    el.title = LANG === 'en' ? el.dataset.enTitle : el.dataset.koTitle;
  }
}
