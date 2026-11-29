// [MINE] 재사용 가구 3종 (11/29, 설계 기록 187번): 책상 · 키 큰 수납 · 종이 상자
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

/** 종이 상자 더미: layers단(0.35 m씩) 쌓은 상자, 단마다 2~3 cm 어긋남. 각 단이 판정 상자 → 쌓인 높이 그대로 숨는 곳 / 맨 위에 테이프 */
export function boxes(x, z, { layers = 2, face = '+z', w = 0.5, d = 0.4, seed = 1 } = {}) {
  const B = frame(x, z, face), props = [], decals = [];
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
  let du = 0, dv = 0;
  for (let k = 0; k < layers; k++) {
    if (k > 0) { du = rnd() * 0.05; dv = rnd() * 0.04; }
    props.push(B(du, 0.175 + 0.35 * k, dv, w / 2, 0.175, d / 2));
  }
  decals.push(B(du, 0.35 * layers + 0.002, dv, 0.03, 0.002, d / 2));                            // 위 테이프
  return { props, decals };
}

/** 여러 가구 결과를 한 번에 펼침 */
export const furnish = (...items) => ({ props: items.flatMap(i => i.props), decals: items.flatMap(i => i.decals) });
