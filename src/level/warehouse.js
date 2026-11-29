// [MINE] 물류 창고 소품 (11/29 본인 요청: 하역장·북쪽 통로의 단순한 상자가 맵과 안 어울림 → 설계 기록 180번 추천 조합)
//  ① 랩 감은 팔레트 화물: 판정 상자 = 예전 짐 상자 그대로(1.2 × 1.0 × 1.2 m — 앉으면 숨고 서면 보임) → 분석 도구로 검증한 길이 바뀌지 않음.
//     겉모양(팔레트 판·포크 구멍·상자 이음매·테이프·랩)은 상자 하나 위에 장면 셰이더 무늬로 (shaders/world.js palletPattern, 재질 PALLET)
//  ② 지게차 / ③ 핸드 파렛트 트럭: 1스테이지 택시와 같은 로우폴리 방식(carModel.js의 PolyBuilder·loft, 무게중심 외곽선), 전부 흰색(환경)
//     판정 = 모양을 감싸는 축 정렬 상자(blockers). 가는 손잡이(3 cm)만 판정에서 뺌
//  ④ 도크 레벨러(하역 발판) + 닫힌 하역장 셔터: 상자 + 셰이더 무늬(줄무늬 철판·셔터 살)
//  화면 = 판정: 구멍이 보이는 모양(철망·다리 달린 작업대)·둥근 모양(케이블 드럼)은 상자 판정과 어긋나서 쓰지 않음
import * as THREE from 'three';
import { MAT } from '../render/mat.js';
import { PolyBuilder, loft } from './carModel.js';

/** 랩 감은 팔레트 화물 (판정 = 그리는 상자 하나). h = 높이, s = 반폭 */
export const palletLoad = (x, z, h = 1.0, s = 0.6) => [[x, h / 2, z], [s, h / 2, s], MAT.PALLET, 0];

// ---- 로우폴리 모양 공용: 길이 방향 u(앞 = front 쪽), 옆 s, 높이 y → 월드 ----
const frame = ({ x, z, along = 'z', front = 1 }) => (u, s, y) =>
  along === 'z' ? new THREE.Vector3(x + s, y, z + front * u) : new THREE.Vector3(x + front * u, y, z + s);
/** 상자 하나 (u0..u1, s0..s1, y0..y1) — 뒤틀림(tu: 위쪽 u를 이만큼 밀기)으로 기울어진 기둥도 */
function block(B, W, u0, u1, s0, s1, y0, y1, tu = 0) {
  const ring = (y, d) => [W(u0 + d, s0, y), W(u1 + d, s0, y), W(u1 + d, s1, y), W(u0 + d, s1, y)];
  loft(B, ring(y0, 0), ring(y1, tu));
}
/** 옆에서 본 볼록 다각형 [u, y]를 옆 방향 s0..s1로 밀어 낸 기둥 */
function prism(B, W, prof, s0, s1) { loft(B, prof.map(([u, y]) => W(u, s0, y)), prof.map(([u, y]) => W(u, s1, y))); }
/** 팔각 바퀴 (축 = 옆 방향) */
function wheel(B, W, u, r, s0, s1) {
  const oct = (s) => Array.from({ length: 8 }, (_, k) => { const a = (k + 0.5) / 8 * Math.PI * 2; return W(u + Math.cos(a) * r, s, r + Math.sin(a) * r); });
  loft(B, oct(s0), oct(s1));
}
/** 판정 상자 목록 [u0,u1,s0,s1,y0,y1] → 축 정렬 [중심, 반크기] */
function aabbs(spec, list) {
  const { x, z, along = 'z', front = 1 } = spec;
  return list.map(([u0, u1, s0, s1, y0, y1]) => {
    const a = [front * u0, front * u1].sort((p, q) => p - q), cu = (a[0] + a[1]) / 2, hu = (a[1] - a[0]) / 2, cs = (s0 + s1) / 2, hs = (s1 - s0) / 2;
    return along === 'z' ? [[x + cs, (y0 + y1) / 2, z + cu], [hs, (y1 - y0) / 2, hu]] : [[x + cu, (y0 + y1) / 2, z + cs], [hu, (y1 - y0) / 2, hs]];
  });
}

// ---- 지게차 (카운터밸런스형): 실제 1.5 t급 비율 — 차체 길이 약 2.0 m + 포크 1.1 m, 폭 1.1 m, 헤드가드 2.07 m, 마스트 2.15 m ----
//  u: 포크 쪽 +. 차체 −1.0 ~ 0.35, 마스트 0.38 ~ 0.46, 포크 0.5 ~ 1.6
const FL = {
  body: [[-1.0, 0.12], [0.35, 0.12], [0.35, 0.62], [0.25, 0.7], [-1.0, 0.7]],               // 아래 차체 (앞 위 모서리 깎음)
  weight: [[-1.0, 0.7], [-0.5, 0.7], [-0.5, 1.0], [-0.62, 1.1], [-1.0, 1.1]],              // 뒤 평형추 (앉은 키 높이 = 숨을 수 있는 곳)
};
export function forkliftGeometry(spec, mat) {
  const B = new PolyBuilder(mat), W = frame(spec);
  prism(B, W, FL.body, -0.5, 0.5);
  prism(B, W, FL.weight, -0.5, 0.5);
  block(B, W, -0.5, -0.2, -0.25, 0.25, 0.7, 0.8);                // 좌석
  block(B, W, -0.5, -0.44, -0.25, 0.25, 0.8, 1.08);              // 등받이
  block(B, W, 0.06, 0.13, -0.04, 0.04, 0.7, 0.98, -0.1);         // 핸들 기둥 (뒤로 기울어짐)
  block(B, W, -0.12, 0.08, -0.17, 0.17, 0.98, 1.01);              // 핸들 (판으로 단순화)
  for (const s of [-1, 1]) {                                       // 헤드가드 기둥 4개 + 지붕
    block(B, W, -0.98, -0.92, s * 0.45 - 0.03, s * 0.45 + 0.03, 1.1, 2.02);
    block(B, W, 0.24, 0.3, s * 0.45 - 0.03, s * 0.45 + 0.03, 0.7, 2.02, -0.06);
  }
  block(B, W, -0.98, 0.26, -0.48, 0.48, 2.02, 2.07);
  for (const s of [-1, 1]) block(B, W, 0.38, 0.46, s > 0 ? 0.3 : -0.38, s > 0 ? 0.38 : -0.3, 0.1, 2.15);   // 마스트 기둥
  block(B, W, 0.38, 0.46, -0.38, 0.38, 2.07, 2.15);              // 마스트 위 가로대
  block(B, W, 0.38, 0.46, -0.38, 0.38, 1.18, 1.24);              // 가운데 가로대
  block(B, W, 0.46, 0.54, -0.45, 0.45, 0.06, 0.55);              // 포크 캐리지 (판)
  for (const s of [-1, 1]) block(B, W, 0.54, 1.6, s > 0 ? 0.2 : -0.3, s > 0 ? 0.3 : -0.2, 0.06, 0.11);   // 포크 2개
  wheel(B, W, 0.12, 0.27, 0.48, 0.6); wheel(B, W, 0.12, 0.27, -0.6, -0.48);       // 앞바퀴 (차체 밖으로 조금)
  wheel(B, W, -0.75, 0.2, 0.44, 0.54); wheel(B, W, -0.75, 0.2, -0.54, -0.44);     // 뒷바퀴
  return B.geometry();
}
export const forkliftBlockers = (spec) => aabbs(spec, [
  [-1.0, 0.35, -0.6, 0.6, 0, 0.7],          // 차체 + 바퀴
  [-1.0, -0.44, -0.5, 0.5, 0.7, 1.1],       // 평형추 + 등받이
  [-0.5, -0.2, -0.25, 0.25, 0.7, 0.8],      // 좌석
  [-0.12, 0.13, -0.17, 0.17, 0.7, 1.01],    // 핸들
  [-0.98, -0.92, 0.42, 0.48, 1.1, 2.02], [-0.98, -0.92, -0.48, -0.42, 1.1, 2.02],   // 헤드가드 뒤 기둥
  [0.18, 0.3, 0.42, 0.48, 0.7, 2.02], [0.18, 0.3, -0.48, -0.42, 0.7, 2.02],         // 앞 기둥 (기울어짐 포함)
  [-0.98, 0.26, -0.48, 0.48, 2.02, 2.07],   // 지붕 — 감시 빛이 위에서 비추면 그림자를 만드므로 판정에도 넣음(화면 = 판정)
  [0.38, 0.46, 0.3, 0.38, 0.1, 2.15], [0.38, 0.46, -0.38, -0.3, 0.1, 2.15], [0.38, 0.46, -0.38, 0.38, 2.07, 2.15], [0.38, 0.46, -0.38, 0.38, 1.18, 1.24],
  [0.46, 0.54, -0.45, 0.45, 0.06, 0.55],    // 캐리지
  [0.54, 1.6, 0.2, 0.3, 0.06, 0.11], [0.54, 1.6, -0.3, -0.2, 0.06, 0.11],          // 포크
]);
/** 지게차 + 포크 위 빈 팔레트 (팔레트는 상자 + 무늬, 높이 15 cm면 셰이더가 팔레트만 그림) */
export function forklift(x, z, { along = 'z', front = 1, pallet = true } = {}) {
  const spec = { x, z, along, front };
  const props = pallet ? aabbs(spec, [[0.55, 1.75, -0.6, 0.6, 0.11, 0.255]]).map(([c, h]) => [c, h, MAT.PALLET, 0]) : [];
  return { models: [{ type: 'forklift', ...spec }], blockers: forkliftBlockers(spec), props };
}

// ---- 핸드 파렛트 트럭 (수동 지게): 펌프 몸통 + 포크 2개 + 비스듬한 손잡이. 높이 0.35 m(손잡이 1.2 m) ----
export function palletTruckGeometry(spec, mat) {
  const B = new PolyBuilder(mat), W = frame(spec);
  block(B, W, -0.32, 0.02, -0.16, 0.16, 0.06, 0.34);                         // 펌프 몸통
  for (const s of [-1, 1]) block(B, W, 0.02, 1.15, s > 0 ? 0.17 : -0.33, s > 0 ? 0.33 : -0.17, 0.035, 0.085);   // 포크
  wheel(B, W, -0.18, 0.06, -0.12, 0.12);                                      // 조향 바퀴
  block(B, W, -0.3, -0.26, -0.015, 0.015, 0.34, 1.12, -0.32);                 // 손잡이 막대 (뒤로 기울어짐)
  block(B, W, -0.62, -0.56, -0.16, 0.16, 1.1, 1.16);                          // 손잡이 가로대
  return B.geometry();
}
export function palletTruck(x, z, { along = 'x', front = 1 } = {}) {
  const spec = { x, z, along, front };
  // 판정: 몸통·포크 (손잡이는 3 cm 막대라 뺌 — 그림자도 가는 선 하나)
  return { models: [{ type: 'palletTruck', ...spec }], blockers: aabbs(spec, [[-0.32, 0.02, -0.16, 0.16, 0, 0.34], [0.02, 1.15, -0.33, 0.33, 0, 0.085]]) };
}

// ---- 도크 레벨러(하역 발판) + 닫힌 하역장 셔터 (남쪽 벽) ----
//  레벨러 = 예전 '남동 구석 낮은 단'과 같은 판정 상자. 셔터는 벽에 붙은 판(그리기만, 열리지 않음 — 문처럼 보이지 않게 단말기 꼬리표·틀 없음)
export function dockBay(x, zWall, { w = 2.4, d = 1.0, h = 0.6, shutterW = 3.0, shutterH = 3.2 } = {}) {
  return {
    props: [[[x, h / 2, zWall - d / 2 - 0.1], [w / 2, h / 2, d / 2], MAT.DOCK, 0]],
    decals: [[[x, shutterH / 2, zWall - 0.012], [shutterW / 2, shutterH / 2, 0.012], MAT.SHUTTER, 0]],
  };
}
