// [MINE] 재사용 가구 (11/29, 설계 기록 187·188번): 책상 · 키 큰 수납 · 수납장 · 실험대 · 열린 선반 · 갱의 벤치 · 종이 상자
//  원칙(본인 결정): 필수 가구만, 흰색 한 가지(WHITE), 새 재질·텍스처 없음 — 슈퍼핫처럼 '같은 색의 모양'으로만 읽히게.
//  처음(187·188번)엔 '상자 몇 개 조합'(문짝·서랍·손잡이·테이프를 얇은 상자로) → 상자 516개·삼각형 7,500개(가구 전 2,600개)로 늘어
//  노트북에서 그림자 패스 1.9 → 3.5 ms, 장면 패스 8 → 10~12 ms(본인 측정, 40 fps) → 5차(189번): 수납장은 상자 하나 + 셰이더 무늬(cabinetPattern),
//  얇은 장식 판·열린 선반·시약 선반·모니터 받침·테이프는 뺌. 책상(상판·옆판·가림판)만 실루엣이 필요해 상자 조합 유지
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
      props.push(B(u, h + 0.25, -d / 2 + 0.18, mw / 2, 0.25, 0.03));                           // 화면 + 받침을 상자 하나로 (판정: 빛을 가림)
    }
  }
  return { props, decals };
}

const CAB = { '+x': MAT.CABINET_PX, '-x': MAT.CABINET_NX, '+z': MAT.CABINET_PZ, '-z': MAT.CABINET_NZ };
/**
 * 수납장 = 상자 하나(판정 그대로) + 앞면 무늬(문 이음매 약 0.6 m마다·손잡이, 1.2 m 이하는 서랍 줄·위판 — shaders/world.js cabinetPattern).
 *  사물함·냉장고·자판기·하부장·조리대·실험대 하부장 모두 이것 하나 (5차: 문짝·손잡이 얇은 상자 → 무늬)
 */
export function cabinet(x, z, { w = 1.2, d = 0.6, h = 1.0, face = '+z' } = {}) {
  return { props: [frame(x, z, face)(0, h / 2, 0, w / 2, h / 2, d / 2, CAB[face])], decals: [] };
}
/** 키 큰 수납 (사물함·냉장고) — cabinet과 같음, 기본 크기만 다름 */
export const tall = (x, z, { w = 0.9, d = 0.5, h = 1.9, face = '+z' } = {}) => cabinet(x, z, { w, d, h, face });

/**
 * 실험대(섬형): 가운데 얇은 칸막이(partition 높이, 10 cm) 양쪽으로 하부장(0.9 m) — '벽 역할'(예전 2.2 m 통짜 상자)은 칸막이를 얇게 세워 벽 느낌으로.
 *  5차: 시약 선반(얇은 판) 뺌. 상자 3개. 축 = 길이 방향 'x' | 'z'
 */
export function bench(x, z, { len = 3.0, depth = 1.8, partition = 2.2, axis = 'x', h = 0.9 } = {}) {
  const props = [], half = (depth - 0.1) / 2;
  const faces = axis === 'x' ? ['+z', '-z'] : ['+x', '-x'];
  for (const f of faces) { const [fx, fz] = FACE[f], off = 0.05 + half / 2; props.push(...cabinet(x + fx * off, z + fz * off, { w: len, d: half, h, face: f }).props); }
  props.push(frame(x, z, faces[0])(0, partition / 2, 0, len / 2, partition / 2, 0.05));   // 가운데 칸막이
  return { props, decals: [] };
}

/** 갱의 벤치(탈의실): 앉는 판(0.45 m) + 가운데 얇은 가림벽(평상복 쪽/방진복 쪽을 나눔, 실제 cross-over bench 배치) */
export function gownBench(x, z, { w = 2.4, d = 0.7, h = 1.0, face = '+z' } = {}) {
  const B = frame(x, z, face);
  return { props: [B(0, 0.225, 0, w / 2, 0.225, d / 2), B(0, h / 2, 0, w / 2, h / 2, 0.04)], decals: [] };
}

/** 종이 상자 더미: layers단(0.35 m씩) 쌓은 상자, 단마다 2~3 cm 어긋남. 각 단이 판정 상자 → 쌓인 높이 그대로 숨는 곳 (5차: 테이프 판 뺌) */
export function boxes(x, z, { layers = 2, face = '+z', w = 0.5, d = 0.4, seed = 1, y0 = 0 } = {}) {
  const B = frame(x, z, face), props = [], decals = [];
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
  let du = 0, dv = 0;
  for (let k = 0; k < layers; k++) {
    if (k > 0) { du = rnd() * 0.05; dv = rnd() * 0.04; }
    props.push(B(du, y0 + 0.175 + 0.35 * k, dv, w / 2, 0.175, d / 2));
  }
  return { props, decals };
}

/** 여러 가구 결과를 한 번에 펼침 */
export const furnish = (...items) => ({ props: items.flatMap(i => i.props), decals: items.flatMap(i => i.decals) });
