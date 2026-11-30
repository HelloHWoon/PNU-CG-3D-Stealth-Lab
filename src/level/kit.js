// [MINE] 시험실을 숫자 몇 개로 만드는 도우미 (11/27: rooms.js에서 분리, 스테이지를 파일 하나씩 추가할 수 있게).
// 모든 형태는 축 정렬 상자(AABB): [중심 xyz, 반크기 xyz, 재질, 둥근 모서리 반지름].
// 좌표: 미터, y 위. 방 안쪽 x ∈ [−xh, xh], z ∈ [−zh, zh]. 출구는 뒷벽(−z) 쪽.
// 각도: 도. yaw 0 = −z를 봄, 앞 = (−sin yaw, 0, −cos yaw).
//
// 시험실 데이터 형식 (buildRoom이 읽는 것):
//  id, title, goal             이름 · 시작 제목 아래 목표 문장
//  shell, props, decals, paint 방 껍데기 / 엄폐물(충돌·판정) / 그리기만(충돌 없음) / 바닥 칠(외곽선 없음, 충돌 없음)
//  models, blockers          상자가 아닌 모양(로우폴리 차 등, 그리기만) / 그 모양의 판정 상자(그리지 않음)
//  doors     [{ id, name, kind: 'laser'|'shutter'|'slide', ... }]  단말기로 여는 문. 닫혀 있는 동안만 막음(충돌 + 빛)
//  terminals [{ name, short, pos, face, opens: 문 id }]           [E]로 연결된 문을 엶
//  exit      { door: 문 id, box: [중심, 반크기] }                   이 문이 열린 뒤 box 안에 들어가면 통과
//  hacks     쓸 수 있는 해킹 id 목록 (없으면 전부, [] = 해킹 차단 — 해킹 모드로 보기·분석만)
//  start, cameras, drones, bounds, tabHint
import { MAT } from '../render/mat.js';
import { carBlockers } from './carModel.js';

export { MAT };
export const W = MAT.WHITE;

/** 방 껍데기: 바닥·천장·좌우·앞벽 + 뒷벽(−z)에 문(x0..x1, 높이 doorH) + 문 뒤 2 m 출구 복도. 안쪽 x ∈ [−xh, xh], z ∈ [−zh, zh] */
export function makeShell(xh, zh, [x0, x1], H = 4.6, doorH = 2.5, corridor = true) {
  const lw = x0 + xh + 0.5, rw = xh + 0.5 - x1, cx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
  const shell = [
    [[0, -0.25, -1.25], [xh + 0.5, 0.25, zh + 1.25], MAT.ROOM],                       // 바닥 (출구 복도까지)
    [[0, H + 0.25, 0], [xh + 0.5, 0.25, zh + 0.5], MAT.ROOM],                          // 천장
    [[-xh - 0.25, H / 2, 0], [0.25, H / 2 + 0.25, zh + 0.5], MAT.ROOM],                // 왼쪽 벽
    [[xh + 0.25, H / 2, 0], [0.25, H / 2 + 0.25, zh + 0.5], MAT.ROOM],                 // 오른쪽 벽
    [[0, H / 2, zh + 0.25], [xh + 0.5, H / 2 + 0.25, 0.25], MAT.ROOM],                 // 앞벽
    [[-xh - 0.5 + lw / 2, H / 2, -zh - 0.25], [lw / 2, H / 2 + 0.25, 0.25], MAT.ROOM], // 뒷벽 (문 왼쪽)
    [[x1 + rw / 2, H / 2, -zh - 0.25], [rw / 2, H / 2 + 0.25, 0.25], MAT.ROOM],        // 뒷벽 (문 오른쪽)
    [[cx, (doorH + H) / 2, -zh - 0.25], [hw, (H - doorH) / 2, 0.25], MAT.ROOM],        // 문 위 상인방
  ];
  if (corridor) shell.push(
    [[cx, 1.5, -zh - 2.75], [hw + 0.5, 1.5, 0.25], MAT.ROOM],                          // 출구 복도 끝
    [[x0 - 0.25, 1.5, -zh - 1.5], [0.25, 1.5, 1.0], MAT.ROOM],
    [[x1 + 0.25, 1.5, -zh - 1.5], [0.25, 1.5, 1.0], MAT.ROOM],
    [[cx, 2.75, -zh - 1.5], [hw + 0.5, 0.25, 1.0], MAT.ROOM],
  );
  return shell;
}
/** 출구 판정 상자: 뒷벽 문 뒤 복도 (문을 지나 0.45 m 들어가면 통과) */
const exitBox = (zh, [x0, x1]) => [[(x0 + x1) / 2, 1.5, -zh - 1.6], [(x1 - x0) / 2 + 0.3, 2.0, 1.15]];

// ---- 문 (단말기로 엶). 문 판은 장치처럼 따로 그리는 메시라 열리는 움직임이 있음 ----
/** 레이저 문: 문틀 기둥 2개(소품) + 빨간 레이저 3줄. 열면 바로 꺼짐. 레이저는 빛을 막지 않음 */
export function laserDoor(id, name, zh, [x0, x1]) {
  const z = -zh + 0.15;
  return {
    props: [[[x0 - 0.12, 1.3, z], [0.12, 1.3, 0.15], MAT.BLACK, 0.01], [[x1 + 0.12, 1.3, z], [0.12, 1.3, 0.15], MAT.BLACK, 0.01]],
    door: { id, name, kind: 'laser', gate: [[(x0 + x1) / 2, 1.25, z], [(x1 - x0) / 2, 1.25, 0.12]], beams: [0.45, 1.05, 1.65].map(y => [[(x0 + x1) / 2, y, z], [(x1 - x0) / 2, 0.009, 0.009]]) },
  };
}
/** 셔터: 문 구멍을 막는 검은 판. 열면 위로 말려 올라감(상인방 속으로). 닫혀 있는 동안 빛도 막음 */
export function shutterDoor(id, name, zh, [x0, x1], h = 2.5) {
  const z = -zh - 0.25;
  const panel = [[(x0 + x1) / 2, h / 2, z], [(x1 - x0) / 2, h / 2, 0.06]];
  return { door: { id, name, kind: 'shutter', gate: [panel[0], [panel[1][0], panel[1][1], 0.12]], panels: [{ panel, move: [0, h - 0.05, 0] }] } };
}
/**
 * 출구 엘리베이터 (11/27 본인 요청, 포탈 2처럼 '엘리베이터를 타고 올라가며 다음 방으로' — 방식만 참고, 생김새는 흰 상자 그대로):
 *  뒷벽 문 구멍(x0..x1, 높이 doorH) 뒤에 위로 긴 승강로(위로 H + 6 m)와 그 안의 칸(바닥·좌우·뒤 벽·천장, 앞이 트임).
 *  문 = 검은 판 두 장이 좌우 벽 속으로 갈라져 열림(시험장 기계 = 검정). 칸에 들어서면 통과 → 문이 닫히고 칸이 올라감(game/test.js)
 *  칸은 움직이므로 방 메시가 아니라 따로 그림(level/elevator.js). 올라가는 동안 승강로 벽(판 이음매·외곽선)이 아래로 지나가는 것이 움직임 단서
 */
export function elevatorExit(id, name, zh, [x0, x1], H, doorH = 2.4) {
  const cx = (x0 + x1) / 2, hw = (x1 - x0) / 2, sx = hw + 0.4, zf = -zh - 0.5, zb = -zh - 2.5, zc = (zf + zb) / 2, hd = (zf - zb) / 2, Ht = H + 11;   // 11/27 2차: 더 길게 타도록 승강로 +6 → +11 m
  const z = -zh - 0.12, ph = doorH / 2;
  return {
    shell: [
      [[cx, Ht / 2, zb - 0.25], [sx + 0.5, Ht / 2, 0.25], MAT.ROOM],                    // 승강로 뒤 벽
      [[cx - sx - 0.25, Ht / 2, zc], [0.25, Ht / 2, hd], MAT.ROOM],                      // 승강로 왼쪽 벽
      [[cx + sx + 0.25, Ht / 2, zc], [0.25, Ht / 2, hd], MAT.ROOM],                      // 승강로 오른쪽 벽
      [[cx, (H + 0.5 + Ht) / 2, -zh - 0.25], [sx + 0.5, (Ht - H - 0.5) / 2, 0.25], MAT.ROOM],   // 방 천장 위로 이어지는 승강로 앞 벽
      [[cx, Ht + 0.25, zc], [sx + 0.5, 0.25, hd + 0.5], MAT.ROOM],                      // 승강로 꼭대기
    ],
    door: { id, name, kind: 'elevator', gate: [[cx, ph, z], [hw, ph, 0.12]],
      panels: [{ panel: [[cx - hw / 2, ph, z], [hw / 2, ph, 0.04]], move: [-hw - 0.02, 0, 0] },    // 왼쪽 판 → 왼쪽 벽 속으로
               { panel: [[cx + hw / 2, ph, z], [hw / 2, ph, 0.04]], move: [hw + 0.02, 0, 0] }] },  // 오른쪽 판 → 오른쪽 벽 속으로
    // 승강로 앞 벽 안쪽의 가는 청록 줄 (0.7 m 간격): 칸이 올라갈 때 열린 앞쪽으로 아래로 지나가며 '올라간다'를 보여 줌 (흰 벽만으로는 움직임이 안 보였음)
    decals: Array.from({ length: Math.floor((Ht - 3.0) / 0.7) }, (_, i) => [[cx, 2.9 + i * 0.7, zf - 0.006], [sx, 0.022, 0.006], MAT.CYAN]),
    elevator: { cx, zc, sx: sx - 0.03, hd: hd - 0.03, h: 2.5, rise: 6.5 },   // 3.5초 동안 6.5 m (2차 4.5초·8 m와 비슷한 빠르기)              // 칸 (안쪽 폭·깊이 반, 천장 높이, 올라가는 높이)
    exitBox: [[cx, 1.5, zc - 0.15], [sx - 0.1, 2.0, hd - 0.25]],                       // 칸 안쪽 (문턱을 넘어 0.3 m 들어서면 통과)
    doorH,
  };
}
/** 미닫이 문: 벽 구멍(x0..x1, 벽 z, 높이 h)을 막는 검은 판. 열면 dir(−1 왼쪽 / +1 오른쪽) 쪽 벽 속으로 밀려 들어감. 위 상인방은 소품으로 함께 */
export function slideDoor(id, name, { x0, x1, z, h = 2.2, H = 3.2, t = 0.15, dir = -1 }) {
  const cx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
  return {
    props: H > h ? [[[cx, (h + H) / 2, z], [hw, (H - h) / 2, t], W, 0.01]] : [],
    door: { id, name, kind: 'slide', gate: [[cx, h / 2, z], [hw, h / 2, 0.12]], panels: [{ panel: [[cx, h / 2, z], [hw, h / 2, 0.04]], move: [dir * (x1 - x0 + 0.05), 0, 0] }] },
  };
}

// ---- 단말기 ----
const FACE = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] };

// ---- 3스테이지 상호작용 (11/29, 설계 기록 185번): 카드키 줍기 · 카드 리더 · 키패드 — 모두 단말기의 종류(kind)로 같은 조준·괄호 안내를 씀 ----
/** 집는 물건 (카드키 등). 그리기는 main.js가 room.items로 따로(주우면 사라짐). pos = 물건 자리, item = 물건 id */
export function pickupAt(name, [x, y, z], { item, label = name, zone = null } = {}) {
  return {
    items: [{ id: item, name: label, pos: [x, y, z] }],
    terminal: { name, short: label, kind: 'pickup', item, zone, pos: [x, y, z], face: [0, 0, 1], aimY: y, range: 1.8, opens: null, boxes: [] },
  };
}
/** 벽 패널 (카드 리더·키패드): 벽 면 앞의 작은 검은 판 + 청록 화면. kind = 'reader'(물건 item 필요) | 'keypad'(비밀번호) */
/** where = 어디에 있는지(꼬리표·정보 창의 둘째 줄, 예: '에어 샤워 입구'). 이름(name)은 기기 이름 그대로 표시 (11/29: 짧은 이름에 방 이름을 넣어 '키패드'가 '에어 샤워'로 보였음) */
export function wallPanelAt(name, x, zc, { face = '+z', kind, opens, item = null, short = null, where = null, zone = null, y = 1.25 } = {}) {
  if (kind === 'keypad') return keypadAt(name, x, zc, { face, opens, short, where, zone, y });
  const [fx, fz] = FACE[face], ax = fx !== 0;
  const box = (off, half, yy, hy) => [[x + fx * off, yy, zc + fz * off], ax ? [half[1], hy, half[0]] : [half[0], hy, half[1]]];
  const body = box(0.03, [0.11, 0.03], y, 0.16), screen = box(0.062, [0.08, 0.004], y + 0.05, 0.06);
  return {
    props: [[...body, MAT.BLACK, 0]],
    decals: [[...screen, MAT.CYAN]],
    terminal: { name, short: short ?? name, where, zone, kind, item, pos: [x + fx * 0.2, 1.0, zc + fz * 0.2], face: [fx, 0, fz], aimY: y, range: 1.8, opens, boxes: [body, screen] },
  };
}
/**
 * 키패드 (11/30 본인 '키패드 크기 키워서, 마우스 클릭으로' → '상호작용 없이 바로 누르기'): 40 × 54 cm 검은 판 + 위쪽 화면(입력 숫자) + 버튼 12개(3 × 4, 1 cm 튀어나옴).
 * 버튼 글자 = 화이트보드 숫자와 같은 7분절 막대 상자(청록 발광, 어두운 곳에서도 보임). 판은 소품(충돌·빛 가림), 버튼·글자는 그리기만 —
 * 전부 방 메시 한 덩어리에 합쳐지므로 그리기 호출이 늘지 않음. keys = 버튼별 { key, box } (조준점 광선–상자로 고르기, game/test.js)
 * 판 안 좌표: u = 판을 바라볼 때 오른쪽, v = 위, off = 벽에서 앞으로
 */
const SEG7 = { a: [0, 1, 1], b: [1, 0.5, 0], c: [1, -0.5, 0], d: [0, -1, 1], e: [-1, -0.5, 0], f: [-1, 0.5, 0], g: [0, 0, 1] };   // [u, v, 가로?] (반폭·반높이 단위) — main.js 화이트보드와 같은 표
const DIGIT7 = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', C: 'adef',
  _: 'd', O: 'abcdef', P: 'abefg', E: 'adefg', n: 'ceg', r: 'eg', ' ': '' };   // 화면 글자: _ = 빈 칸, OPEn = 열림, Err = 틀림
export const KEYPAD_KEYS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['back', '0', 'C']];   // back = 한 칸 지우기, C = 모두 지우기
/** 판 안 좌표 (u = 판을 바라볼 때 오른쪽, v = 위, off = 벽에서 앞으로, 반크기 hu·hv·hd) → 월드 상자 [중심, 반크기] */
function panelFrame({ x, zc, y, face }) {
  const [fx, fz] = FACE[face], ax = fx !== 0, rx = fz, rz = -fx;   // 오른쪽 = (fz, 0, −fx)
  return (u, v, off, hu, hv, hd) => [[x + fx * off + rx * u, y + v, zc + fz * off + rz * u], ax ? [hd, hv, hu] : [hu, hv, hd]];
}
/** 7분절 글자 하나 → 막대 상자들 (판 안 좌표 u·v 중심, 반폭 W, 반높이 H, 굵기 T, 앞면 off) */
function seg7(at, ch, u, v, W, H, T, off, out, mat = MAT.CYAN) {
  for (const sg of DIGIT7[ch] ?? '') {
    const [su, sv, horiz] = SEG7[sg];
    out.push([...at(u + su * W, v + sv * H, off, horiz ? W + T / 2 : T / 2, horiz ? T / 2 : H / 2, 0.0015), mat]);
  }
}
/** 키패드 화면 글자 (11/30): 입력한 숫자 4칸(빈 칸 = _) 또는 'OPEn' · 'Err' — main.js가 글자가 바뀔 때만 이 상자들로 메시를 다시 만듦 */
export function keypadScreenBoxes(panel, text) {
  const at = panelFrame(panel), out = [];
  [...text.padEnd(4, ' ').slice(0, 4)].forEach((ch, i) => seg7(at, ch, (i - 1.5) * 0.065, 0.2, 0.013, 0.019, 0.006, 0.0655, out));
  return out;
}
export function keypadAt(name, x, zc, { face = '+z', opens, short = null, where = null, zone = null, y = 1.25 } = {}) {
  const [fx, fz] = FACE[face], ax = fx !== 0, panel = { x, zc, y, face }, at = panelFrame(panel);
  // 화면 = 검은 판(2 mm 튀어나옴, 외곽선으로 테두리) 위 청록 7분절 글자 (11/30 '바로 누르기': 입력을 세상 안 화면에 표시)
  const body = at(0, 0, 0.03, 0.2, 0.27, 0.03), screen = at(0, 0.2, 0.062, 0.15, 0.035, 0.002);
  const KU = 0.042, KV = 0.033, W7 = 0.015, H7 = 0.024, T7 = 0.008, LO = 0.0815;   // 버튼 반크기 · 글자 반폭·반높이·굵기 · 글자 앞면 위치 — 굵기 8 mm: 1.8 m에서 1080p 약 4픽셀 (5.5 mm는 저해상도에서 흐려져 회색으로 보였음)
  const decals = [[...screen, MAT.BLACK]], paint = [], keys = [];
  KEYPAD_KEYS.forEach((row, r) => row.forEach((key, c) => {
    const u = (c - 1) * 0.11, v = 0.08 - r * 0.09;
    const kb = at(u, v, 0.07, KU, KV, 0.01);
    decals.push([...kb, MAT.BLACK, 0.004]); keys.push({ key, box: kb });
    if (key === 'back') {   // ◀━ : 가로 막대 + 왼쪽으로 갈수록 낮아지는 세로 막대 3개 (축 정렬 상자로 그린 화살표)
      const bar = (du, dv, hu, hv) => paint.push([...at(u + du, v + dv, LO, hu, hv, 0.0015), MAT.CYAN]);
      bar(W7 * 0.3, 0, W7 * 0.75, T7 / 2);
      [[-1.05, 0.12], [-0.8, 0.3], [-0.55, 0.5]].forEach(([k, h]) => bar(W7 * k, 0, T7 / 2, H7 * h));
    } else seg7(at, key, u, v, W7, H7, T7, LO, paint);
  }));
  return {
    props: [[...body, MAT.BLACK, 0]],
    decals, paint,
    terminal: { name, short: short ?? name, where, zone, kind: 'keypad', item: null, pos: [x + fx * 0.2, 1.0, zc + fz * 0.2], face: [fx, 0, fz], aimY: y, range: 1.8, opens, boxes: [body, screen], keys, panel,
      keyHalf: ax ? [0.01, KV, KU] : [KU, KV, 0.01] },   // keyHalf = 버튼 하나의 반크기(월드 축) — 강조 테두리 크기, panel = 화면 글자 자리 (main.js)
  };
}
/**
 * 단말기: 몸체·화면 틀(소품) + 화면(그리기만) + 상호작용 위치. (x, zc) = 몸체 중심, face = 화면이 보는 쪽('+z' 등)
 * opens = 이 단말기로 여는 문 id, short = 짧은 이름(꼬리표용, 예: 'T-1')
 */
/** zone = 이 단말기가 속한 구역(3스테이지 'A'·'B', 없으면 모든 구역) — 다른 구역이면 해킹 모드 대상·경로에서 빠짐 */
export function terminalAt(name, x, zc, { face = '+z', opens = null, short = null, zone = null } = {}) {
  const [fx, fz] = FACE[face], ax = fx !== 0;   // 화면이 x축을 보면 몸체 폭·깊이를 바꿔 씀
  const box = (off, half, y, hy) => [[x + fx * off, y, zc + fz * off], ax ? [half[1], hy, half[0]] : [half[0], hy, half[1]]];
  const body = box(0, [0.32, 0.22], 0.55, 0.55), frame = box(0.14, [0.3, 0.03], 1.22, 0.16), screen = box(0.174, [0.25, 0.004], 1.22, 0.12);
  return {
    props: [[...body, MAT.BLACK, 0.02], [...frame, MAT.BLACK, 0.01]],
    decals: [[...screen, MAT.CYAN]],
    terminal: { name, short: short ?? name.replace(/^단말기\s*/, ''), zone, pos: [x + fx * 0.2, 1.0, zc + fz * 0.2], face: [fx, 0, fz], range: 2.6, opens,
      boxes: [body, frame, screen] },   // 해킹 모드에서 '고른 대상'으로 빛낼 대리 메시 모양
  };
}

/**
 * 조각들을 합쳐 시험실 하나로.
 * exit: 뒷벽 출구 문 구멍 [x0, x1], exitKind: 'laser' | 'shutter'
 * parts: 단말기·문 등 { props, decals, terminal, door } 조각 목록 (terminalAt·slideDoor 결과를 그대로)
 */
export function makeRoom({ xh, zh, exit, exitKind = 'laser', exitName, H = 4.6, props = [], decals = [], paint = [], parts = [], ...rest }) {
  const ex = exitKind === 'shutter' ? shutterDoor('exit', exitName ?? '출구 셔터', zh, exit)
    : exitKind === 'elevator' ? elevatorExit('exit', exitName ?? '출구 엘리베이터', zh, exit, H)
    : laserDoor('exit', exitName ?? '출구 레이저', zh, exit);
  const all = [ex, ...parts];
  return {
    ...rest,
    bounds: { x: [-xh, xh], z: [-zh, zh] }, ceiling: H,
    shell: exitKind === 'elevator' ? [...makeShell(xh, zh, exit, H, ex.doorH, false), ...ex.shell] : makeShell(xh, zh, exit, H),
    elevator: ex.elevator ?? null,
    props: [...props, ...all.flatMap(p => p.props ?? [])],
    decals: [...decals, ...all.flatMap(p => p.decals ?? [])],
    paint: [...paint, ...all.flatMap(p => p.paint ?? [])],   // 조각의 외곽선 없는 그림 (키패드 글자 막대 — 작은 막대마다 외곽선·해킹 모드 테두리가 생기지 않게)
    terminals: all.filter(p => p.terminal).map(p => p.terminal),
    items: all.flatMap(p => p.items ?? []),   // 집을 수 있는 물건 (3스테이지 카드키)
    doors: all.filter(p => p.door).map(p => p.door),
    exit: { door: 'exit', box: ex.exitBox ?? exitBox(zh, exit) },
  };
}

// ---- 주차된 차 (11/27 본인 요청: 로우폴리 택시 모양, 전부 흰색 — level/carModel.js) ----
// 그리는 모양 = models(로우폴리 메시), 판정(충돌·빛) = blockers(그 모양을 감싸는 축 정렬 상자). 둘 다 방 데이터에 그대로 넣음
// along = 'z'(앞뒤가 z) | 'x', front = 앞(보닛) 방향 부호 (+1 / −1)
//  1차(밴형) 기록: 세단형은 보닛이 낮아 그 위로 감시 빛이 넘어와 '앞줄 차 앞에 앉아 숨기'가 사라졌음 → 로우폴리 택시는 아래 차체를 1.0 m로 높여 해결(분석 도구로 확인)
export function car(x, z, { along = 'z', front = -1 } = {}) {
  const spec = { x, z, along, front };
  return { models: [{ type: 'car', ...spec }], blockers: carBlockers(spec) };
}

// ---- 바닥 칠 (주차선 등): 바닥 위 2 mm 얇은 판, 충돌·판정에 안 들어감 ----
const PY = 0.002, PH = 0.002;
/** 선분 (x0, z0) → (x1, z1), 축 방향만. w = 선 폭 */
export const line = (x0, z0, x1, z1, w = 0.1) => [[(x0 + x1) / 2, PY, (z0 + z1) / 2], [Math.abs(x1 - x0) / 2 + (x0 === x1 ? w / 2 : 0), PH, Math.abs(z1 - z0) / 2 + (z0 === z1 ? w / 2 : 0)], MAT.PAINT];
/** 점선: (x0, z) → (x1, z) 가로, dash 길이 / gap 간격 */
export function dashX(x0, x1, z, { dash = 1.0, gap = 0.8, w = 0.12 } = {}) {
  const out = [];
  for (let x = x0; x < x1 - 0.05; x += dash + gap) out.push(line(x, z, Math.min(x + dash, x1), z, w));
  return out;
}

/** 시험실 데이터 점검: 스테이지를 추가하다 잘못 적은 곳을 로드 전에 알려 줌 (문 id·단말기 연결·빛 개수) */
export function checkStage(def, maxLights = 3) {
  const err = [], ids = new Set();
  for (const d of def.doors ?? []) { if (ids.has(d.id)) err.push(`문 id 중복: ${d.id}`); ids.add(d.id); }
  for (const t of def.terminals ?? []) if (t.opens && !ids.has(t.opens)) err.push(`${t.name}: 없는 문(${t.opens})을 엶`);
  if (def.exit && !ids.has(def.exit.door)) err.push(`출구 문(${def.exit.door})이 없음`);
  if (def.exit && !(def.terminals ?? []).some(t => t.opens === def.exit.door)) err.push('출구 문을 여는 단말기가 없음');
  // 감시 빛 개수: 구역(zone)이 있으면 구역마다 (3스테이지: 에어 샤워에서 빛 세트를 바꿔 끼움 — 한 번에 그리는 빛만 셰이더 배열 크기 안이면 됨)
  const lights = [...(def.cameras ?? []).filter(c => c.kind === 'spot'), ...(def.drones ?? [])];
  for (const z of new Set(lights.map(l => l.zone ?? null))) {
    const nl = lights.filter(l => (l.zone ?? null) === z || (l.zone ?? null) === null).length;
    if (nl > maxLights) err.push(`감시 빛 ${nl}개${z ? ` (구역 ${z})` : ''} > 최대 ${maxLights}개 (셰이더 배열 크기)`);
  }
  if (err.length) throw new Error(`[${def.id}] 시험실 데이터 오류\n · ${err.join('\n · ')}`);
  return def;
}
