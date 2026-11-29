// [MINE] 조작 키 매핑 (11/29 본인 요청: 옵션에서 조작키를 바꿀 수 있게)
//  게임 동작 → 키(KeyboardEvent.code). 코드 곳곳의 'KeyW'·'Tab' 같은 고정 키를 이 표로 바꿈 (player/controls.js · main.js · audio/sound.js · HUD 안내)
//  · code를 씀(e.key가 아님): 키보드 배열·한/영 상태와 무관하게 같은 물리 키
//  · 바꿀 수 없는 키: Esc(브라우저가 마우스 잠금 해제에 씀), 숫자 0–9(키패드·해킹 번호), Enter·R(결과 화면), F3과 성능 비교 키(개발용), 마우스
//  · 화면 안내([Tab] 해킹 모드 등)는 모두 kbd(동작)로 그려 바뀐 키가 그대로 보임. 연구원 음성·자막에는 키 이름이 없음(192번 결정)
export const ACTIONS = ['forward', 'back', 'left', 'right', 'run', 'crouch', 'jump', 'hack', 'interact'];
export const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', run: 'ShiftLeft', crouch: 'KeyC', jump: 'Space', hack: 'Tab', interact: 'KeyE' };
export const RESERVED = new Set(['Escape', 'Enter', 'NumpadEnter', 'F3', 'KeyR', 'Backspace', 'MetaLeft', 'MetaRight']);   // 바꿀 수 없는 키에 쓰는 것들
export const KEYS = { ...DEFAULT_KEYS };

/** 저장된 매핑을 적용 (없거나 잘못된 값은 기본값) */
export function setKeys(map = {}) {
  for (const a of ACTIONS) KEYS[a] = typeof map[a] === 'string' && map[a] && !RESERVED.has(map[a]) && !/^(Digit|Numpad)\d$/.test(map[a]) ? map[a] : DEFAULT_KEYS[a];
}
/** 왼쪽·오른쪽 Shift·Ctrl·Alt는 같은 키로 봄 */
const norm = (c) => c.replace(/Right$/, 'Left');
/** 이 키 코드가 이 동작인가 */
export const isKey = (code, action) => norm(code) === norm(KEYS[action]);
/** 눌려 있는 키 집합(Set of code)에서 이 동작이 눌렸는가 */
export const held = (set, action) => set.has(KEYS[action]) || set.has(KEYS[action].replace(/Left$/, 'Right'));

/** 키 코드 → 화면에 보일 이름 (영문 그대로, 짧게) */
export function keyName(code) {
  if (!code) return '?';
  const m = /^Key([A-Z])$/.exec(code) || /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  const T = { Space: 'Space', Tab: 'Tab', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
    CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn' };
  return T[code] ?? code.replace(/^Numpad/, 'Num ');
}
/** 동작의 키 아이콘 HTML (화면 안내 공통 모양) */
export const kbd = (action) => `<kbd>${keyName(KEYS[action])}</kbd>`;
/** 고정 키 아이콘 */
export const kbdRaw = (name) => `<kbd>${name}</kbd>`;
