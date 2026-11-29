// [MINE] 재사용 가구 (11/29, 설계 기록 187·188번): 책상 · 키 큰 수납 · 수납장 · 실험대 · 열린 선반 · 갱의 벤치 · 종이 상자
//  원칙(본인 결정): 필수 가구만, 흰색 한 가지(WHITE), 새 재질·텍스처 없음 — 슈퍼핫처럼 '같은 색의 모양'으로만 읽히게.
//  셰이더 무늬 대신 '상자 몇 개 조합': 상자마다 외곽선이 자동으로 그려지므로 실루엣만 맞추면 선이 생김(셰이더 코드 0줄).
//  · props  = 판정 상자(충돌·발각) — 빛을 가리는 부분은 전부 여기 → 화면 = 판정 (책상 밑 빈 공간은 화면·판정 모두 빔)
//  · decals = 2 cm 이하 얇은 판(문 이음매·손잡이·테이프·모니터 받침) — 그리기만. 해킹 모드 투시에서는 5 cm 미만이라 빠짐
//  · 판정에 쓰는 판은 5 cm 이상(해킹 모드 투시 테두리에 보이게 — 안 보이면 해킹 모드에서 가구에 부딪힘)
//  face = 앞(사람이 서는 쪽)이 향하는 방향 '+x' '-x' '+z' '-z'. 크기 w = 앞에서 본 폭, d = 깊이
import { MAT } from '../render/mat.js';

const W = MAT.WHITE;
const FACE = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] };
/** 앞 방향 기준 지역 좌표(u = 폭 방향, v = 앞쪽) → 월드 상자 */
function frame(x, z, face) {
  const [fx, fz] = FACE[face], ax = fx !== 0;   // 앞이 x축이면 폭 방향은 z축
  return (u, y, v, hu, hy, hv, mat = W) => [[x + (ax ? v * fx : u), y, z + (ax ? u : v * fz)], ax ? [hv, hy, hu] : [hu, hy, hv], mat, 0];
}

/**
 * 책상: 상판(5 cm) + 양옆 판(5 cm) + 뒤 가림판. 다리 사이는 비어 있음(빛·시선 통과 = 판정도 통과).
 *  monitors = 뒤쪽 가장자리 모니터 수(경비실 관제 콘솔 3, 공정 제어실 2) / panel = 뒤 칸막이 높이(사무실 1.2 m, 0이면 낮은 가림판)
 */
export function desk(x, z, { w = 1.4, d = 0.7, h = 0.75, face = '+z', monitors = 0, panel = 0 } = {}) {
  const B = frame(x, z, face), props = [], decals = [];
  props.push(B(0, h - 0.025, 0, w / 2, 0.025, d / 2));                                         // 상판
  for (const s of [-1, 1]) props.push(B(s * (w / 2 - 0.025), (h - 0.05) / 2, 0, 0.025, (h - 0.05) / 2, d / 2 - 0.03));   // 옆판
  if (panel > h) props.push(B(0, panel / 2, -d / 2 - 0.025, w / 2, panel / 2, 0.025));         // 칸막이 (책상 뒤, 바닥부터)
  else props.push(B(0, (0.3 + h - 0.05) / 2, -d / 2 + 0.05, w / 2 - 0.05, (h - 0.05 - 0.3) / 2, 0.025));   // 낮은 가림판
  if (monitors > 0) {
    const mw = Math.min(0.52, (w - 0.1) / monitors - 0.04), gap = (w - 0.1) / monitors;
    for (let i = 0; i < monitors; i++) {
      const u = -w / 2 + 0.05 + gap * (i + 0.5);
      props.push(B(u, h + 0.09 + 0.16, -d / 2 + 0.18, mw / 2, 0.16, 0.03));                    // 화면 (판정: 빛을 가림)
      decals.push(B(u, h + 0.045, -d / 2 + 0.2, 0.05, 0.045, 0.02));                           // 받침 (그리기만)
    }
  }
  return { props, decals };
}

/** 키 큰 수납: 사물함(doors 2~3) · 냉장고(doors 1) · 장비 랙. 몸통 판정 하나 + 앞면 문짝 얇은 판(문 사이 1.2 cm 틈 = 이음매 선) + 손잡이 */
export function tall(x, z, { w = 0.9, d = 0.5, h = 1.9, face = '+z', doors = 2 } = {}) {
  const B = frame(x, z, face), props = [B(0, h / 2, 0, w / 2, h / 2, d / 2)], decals = [];
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const u = -w / 2 + dw * (i + 0.5);
    decals.push(B(u, h / 2, d / 2 + 0.01, dw / 2 - 0.006, h / 2 - 0.03, 0.01));                 // 문짝
    const hu = u + (i % 2 ? -1 : 1) * (dw / 2 - 0.07) * (doors === 1 ? -1 : 1);
    decals.push(B(hu, h * 0.55, d / 2 + 0.025, 0.012, 0.08, 0.01));                              // 손잡이
  }
  return { props, decals };
}

/**
 * 수납장 (11/29 3차, tall을 넓힌 것): 폭이 넓으면 문을 여러 짝(약 0.6 m마다), 낮은 것(1.2 m 이하)은 위에 서랍 한 줄 + 위판이 앞으로 조금 나온 조리대·작업대 모양.
 *  vend = 자판기(문 1짝 + 위쪽 큰 진열 창 판 + 아래 배출구)
 */
export function cabinet(x, z, { w = 1.2, d = 0.6, h = 1.0, face = '+z', doors = null, vend = false } = {}) {
  const B = frame(x, z, face), props = [B(0, h / 2, 0, w / 2, h / 2, d / 2)], decals = [];
  const low = h <= 1.2, n = doors ?? Math.max(1, Math.round(w / 0.6)), dw = w / n;
  const doorTop = low ? h - 0.24 : h - 0.03, doorH = doorTop - 0.08;
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + dw * (i + 0.5);
    decals.push(B(u, 0.08 + doorH / 2, d / 2 + 0.01, dw / 2 - 0.006, doorH / 2, 0.01));            // 문짝
    if (low) decals.push(B(u, h - 0.135, d / 2 + 0.01, dw / 2 - 0.006, 0.075, 0.01));                // 서랍
    if (!vend) decals.push(B(u + (i % 2 || n === 1 ? -1 : 1) * (dw / 2 - 0.07), low ? doorTop - 0.12 : h * 0.55, d / 2 + 0.025, 0.012, low ? 0.05 : 0.08, 0.01));   // 손잡이
  }
  if (low) decals.push(B(0, h + 0.012, 0.03, w / 2 + 0.02, 0.012, d / 2 + 0.03));                     // 위판 (앞으로 3 cm)
  if (vend) {
    decals.push(B(-0.08, h * 0.62, d / 2 + 0.025, w / 2 - 0.2, h * 0.26, 0.01));                     // 진열 창
    decals.push(B(-0.08, 0.32, d / 2 + 0.025, w / 2 - 0.2, 0.08, 0.01));                             // 배출구
    decals.push(B(w / 2 - 0.1, h * 0.55, d / 2 + 0.025, 0.05, 0.18, 0.01));                          // 버튼 줄
  }
  return { props, decals };
}

/**
 * 실험대(섬형, 11/29 3차): 가운데 얇은 칸막이(partition 높이, 10 cm) 양쪽으로 하부장 달린 작업대(높이 0.9 m).
 *  '벽 역할'(원래 2.2 m 통짜 상자)은 칸막이를 얇게 세워 벽 느낌으로, 1.1 m짜리는 칸막이가 작업대 위로 조금만 올라옴.
 *  칸막이가 2 m 넘으면 양쪽에 시약 선반(1.55 m, 판정 포함 — 빛을 가림). 축 = 길이 방향 'x' | 'z'
 */
export function bench(x, z, { len = 3.0, depth = 1.8, partition = 2.2, axis = 'x', h = 0.9 } = {}) {
  const props = [], decals = [], half = (depth - 0.1) / 2;
  const faces = axis === 'x' ? ['+z', '-z'] : ['+x', '-x'];
  for (const f of faces) {
    const [fx, fz] = FACE[f], off = 0.05 + half / 2;
    const c = cabinet(x + fx * off, z + fz * off, { w: len, d: half, h, face: f });
    props.push(...c.props); decals.push(...c.decals);
    if (partition > 2.0) props.push(frame(x, z, f)(0, 1.55, 0.05 + 0.14, len / 2 - 0.05, 0.025, 0.14));   // 시약 선반
  }
  const B = frame(x, z, faces[0]);
  props.push(B(0, partition / 2, 0, len / 2, partition / 2, 0.05));                                       // 가운데 칸막이
  return { props, decals };
}

/** 열린 선반(창고): 기둥 4개 + 선반판(5 cm) levels장 — 판 사이로 빛이 지나감(화면 = 판정). 판 윗면 높이 목록을 tops로 돌려줌 */
export function shelf(x, z, { w = 2.2, d = 0.8, h = 2.2, face = '+x', levels = 4 } = {}) {
  const B = frame(x, z, face), props = [], tops = [];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) props.push(B(su * (w / 2 - 0.03), h / 2, sv * (d / 2 - 0.03), 0.03, h / 2, 0.03));
  for (let k = 0; k < levels; k++) {
    const y = 0.1 + (h - 0.125) * k / (levels - 1);
    props.push(B(0, y, 0, w / 2 - 0.06, 0.025, d / 2 - 0.01)); tops.push(y + 0.025);
  }
  return { props, decals: [], tops };
}

/** 갱의 벤치(탈의실, 11/29 3차): 앉는 판(0.45 m) + 가운데 얇은 가림벽(평상복 쪽/방진복 쪽을 나눔, 실제 cross-over bench 배치) */
export function gownBench(x, z, { w = 2.4, d = 0.7, h = 1.0, face = '+z' } = {}) {
  const B = frame(x, z, face);
  return { props: [B(0, 0.225, 0, w / 2, 0.225, d / 2), B(0, h / 2, 0, w / 2, h / 2, 0.04)], decals: [] };
}

/** 종이 상자 더미: layers단(0.35 m씩) 쌓은 상자, 단마다 2~3 cm 어긋남. 각 단이 판정 상자 → 쌓인 높이 그대로 숨는 곳 / 맨 위에 테이프 */
export function boxes(x, z, { layers = 2, face = '+z', w = 0.5, d = 0.4, seed = 1, y0 = 0 } = {}) {
  const B = frame(x, z, face), props = [], decals = [];
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
  let du = 0, dv = 0;
  for (let k = 0; k < layers; k++) {
    if (k > 0) { du = rnd() * 0.05; dv = rnd() * 0.04; }
    props.push(B(du, y0 + 0.175 + 0.35 * k, dv, w / 2, 0.175, d / 2));
  }
  decals.push(B(du, y0 + 0.35 * layers + 0.002, dv, 0.03, 0.002, d / 2));                       // 위 테이프
  return { props, decals };
}

/** 여러 가구 결과를 한 번에 펼침 */
export const furnish = (...items) => ({ props: items.flatMap(i => i.props), decals: items.flatMap(i => i.decals) });
