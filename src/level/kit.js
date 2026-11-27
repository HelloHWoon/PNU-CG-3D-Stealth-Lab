// [MINE] 시험실을 숫자 몇 개로 만드는 도우미 (11/27: rooms.js에서 분리, 스테이지를 파일 하나씩 추가할 수 있게).
// 모든 형태는 축 정렬 상자(AABB): [중심 xyz, 반크기 xyz, 재질, 둥근 모서리 반지름].
// 좌표: 미터, y 위. 방 안쪽 x ∈ [−xh, xh], z ∈ [−zh, zh]. 출구는 뒷벽(−z) 쪽.
// 각도: 도. yaw 0 = −z를 봄, 앞 = (−sin yaw, 0, −cos yaw).
//
// 시험실 데이터 형식 (buildRoom이 읽는 것):
//  id, title, goal             이름 · 시작 제목 아래 목표 문장
//  shell, props, decals, paint 방 껍데기 / 엄폐물(충돌·판정) / 그리기만(충돌 없음) / 바닥 칠(외곽선 없음, 충돌 없음)
//  doors     [{ id, name, kind: 'laser'|'shutter'|'slide', ... }]  단말기로 여는 문. 닫혀 있는 동안만 막음(충돌 + 빛)
//  terminals [{ name, short, pos, face, opens: 문 id }]           [E]로 연결된 문을 엶
//  exit      { door: 문 id, box: [중심, 반크기] }                   이 문이 열린 뒤 box 안에 들어가면 통과
//  hacks     쓸 수 있는 해킹 id 목록 (없으면 전부, [] = 해킹 차단 — 해킹 모드로 보기·분석만)
//  start, cameras, drones, bounds, tabHint
import { MAT } from '../render/mat.js';

export { MAT };
export const W = MAT.WHITE;

/** 방 껍데기: 바닥·천장·좌우·앞벽 + 뒷벽(−z)에 문(x0..x1, 높이 doorH) + 문 뒤 2 m 출구 복도. 안쪽 x ∈ [−xh, xh], z ∈ [−zh, zh] */
export function makeShell(xh, zh, [x0, x1], H = 4.6, doorH = 2.5) {
  const lw = x0 + xh + 0.5, rw = xh + 0.5 - x1, cx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
  return [
    [[0, -0.25, -1.25], [xh + 0.5, 0.25, zh + 1.25], MAT.ROOM],                       // 바닥 (출구 복도까지)
    [[0, H + 0.25, 0], [xh + 0.5, 0.25, zh + 0.5], MAT.ROOM],                          // 천장
    [[-xh - 0.25, H / 2, 0], [0.25, H / 2 + 0.25, zh + 0.5], MAT.ROOM],                // 왼쪽 벽
    [[xh + 0.25, H / 2, 0], [0.25, H / 2 + 0.25, zh + 0.5], MAT.ROOM],                 // 오른쪽 벽
    [[0, H / 2, zh + 0.25], [xh + 0.5, H / 2 + 0.25, 0.25], MAT.ROOM],                 // 앞벽
    [[-xh - 0.5 + lw / 2, H / 2, -zh - 0.25], [lw / 2, H / 2 + 0.25, 0.25], MAT.ROOM], // 뒷벽 (문 왼쪽)
    [[x1 + rw / 2, H / 2, -zh - 0.25], [rw / 2, H / 2 + 0.25, 0.25], MAT.ROOM],        // 뒷벽 (문 오른쪽)
    [[cx, (doorH + H) / 2, -zh - 0.25], [hw, (H - doorH) / 2, 0.25], MAT.ROOM],        // 문 위 상인방
    [[cx, 1.5, -zh - 2.75], [hw + 0.5, 1.5, 0.25], MAT.ROOM],                          // 출구 복도 끝
    [[x0 - 0.25, 1.5, -zh - 1.5], [0.25, 1.5, 1.0], MAT.ROOM],
    [[x1 + 0.25, 1.5, -zh - 1.5], [0.25, 1.5, 1.0], MAT.ROOM],
    [[cx, 2.75, -zh - 1.5], [hw + 0.5, 0.25, 1.0], MAT.ROOM],
  ];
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
  return { door: { id, name, kind: 'shutter', panel: [[(x0 + x1) / 2, h / 2, z], [(x1 - x0) / 2, h / 2, 0.06]], move: [0, h - 0.05, 0] } };
}
/** 미닫이 문: 벽 구멍(x0..x1, 벽 z, 높이 h)을 막는 검은 판. 열면 dir(−1 왼쪽 / +1 오른쪽) 쪽 벽 속으로 밀려 들어감. 위 상인방은 소품으로 함께 */
export function slideDoor(id, name, { x0, x1, z, h = 2.2, H = 3.2, t = 0.15, dir = -1 }) {
  const cx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
  return {
    props: H > h ? [[[cx, (h + H) / 2, z], [hw, (H - h) / 2, t], W, 0.01]] : [],
    door: { id, name, kind: 'slide', panel: [[cx, h / 2, z], [hw, h / 2, 0.04]], move: [dir * (x1 - x0 + 0.05), 0, 0] },
  };
}

// ---- 단말기 ----
const FACE = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] };
/**
 * 단말기: 몸체·화면 틀(소품) + 화면(그리기만) + 상호작용 위치. (x, zc) = 몸체 중심, face = 화면이 보는 쪽('+z' 등)
 * opens = 이 단말기로 여는 문 id, short = 짧은 이름(꼬리표용, 예: 'T-1')
 */
export function terminalAt(name, x, zc, { face = '+z', opens = null, short = null } = {}) {
  const [fx, fz] = FACE[face], ax = fx !== 0;   // 화면이 x축을 보면 몸체 폭·깊이를 바꿔 씀
  const box = (off, half, y, hy) => [[x + fx * off, y, zc + fz * off], ax ? [half[1], hy, half[0]] : [half[0], hy, half[1]]];
  const body = box(0, [0.32, 0.22], 0.55, 0.55), frame = box(0.14, [0.3, 0.03], 1.22, 0.16), screen = box(0.174, [0.25, 0.004], 1.22, 0.12);
  return {
    props: [[...body, MAT.BLACK, 0.02], [...frame, MAT.BLACK, 0.01]],
    decals: [[...screen, MAT.CYAN]],
    terminal: { name, short: short ?? name.replace(/^단말기\s*/, ''), pos: [x + fx * 0.2, 1.0, zc + fz * 0.2], face: [fx, 0, fz], range: 2.6, opens },
  };
}

/**
 * 조각들을 합쳐 시험실 하나로.
 * exit: 뒷벽 출구 문 구멍 [x0, x1], exitKind: 'laser' | 'shutter'
 * parts: 단말기·문 등 { props, decals, terminal, door } 조각 목록 (terminalAt·slideDoor 결과를 그대로)
 */
export function makeRoom({ xh, zh, exit, exitKind = 'laser', exitName, H = 4.6, props = [], decals = [], paint = [], parts = [], ...rest }) {
  const ex = exitKind === 'shutter' ? shutterDoor('exit', exitName ?? '출구 셔터', zh, exit) : laserDoor('exit', exitName ?? '출구 레이저', zh, exit);
  const all = [ex, ...parts];
  return {
    ...rest,
    bounds: { x: [-xh, xh], z: [-zh, zh] },
    shell: makeShell(xh, zh, exit, H),
    props: [...props, ...all.flatMap(p => p.props ?? [])],
    decals: [...decals, ...all.flatMap(p => p.decals ?? [])],
    paint,
    terminals: all.filter(p => p.terminal).map(p => p.terminal),
    doors: all.filter(p => p.door).map(p => p.door),
    exit: { door: 'exit', box: exitBox(zh, exit) },
  };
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
  const nl = (def.cameras ?? []).filter(c => c.kind === 'spot').length + (def.drones ?? []).length;
  if (nl > maxLights) err.push(`감시 빛 ${nl}개 > 최대 ${maxLights}개 (셰이더 배열 크기)`);
  if (err.length) throw new Error(`[${def.id}] 시험실 데이터 오류\n · ${err.join('\n · ')}`);
  return def;
}
