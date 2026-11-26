// [MINE] 시험실 TEST 01 — 상자(AABB)만으로 만든 방. 같은 상자 목록을 ① 화면용 메시 ② 플레이어 충돌 ③ 발각 판정(광선-상자 교차)에 함께 쓴다.
// 좌표: 미터, y 위. 방 안쪽 x ∈ [−9, 9], z ∈ [−7, 7], 천장 4.6 m. 출구는 뒷벽(z = −7)의 x ∈ [−2.2, −0.4].
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 재질 번호 (셰이더의 aMat과 같음)
export const MAT = { ROOM: 0, BLACK: 1, CRYSTAL: 2, CYAN: 3, RED_GLOW: 4, WHITE: 5 };

// [중심, 반크기, 재질, 둥근 모서리 반지름]
const B = (c, h, mat = MAT.WHITE, r = 0) => ({ c: new THREE.Vector3(...c), h: new THREE.Vector3(...h), mat, r });

export const ROOM = { hx: 9, hz: 7, h: 4.6 };
export const DOOR = { x0: -2.2, x1: -0.4, z: -6.85, h: 2.5 };

// 방 껍데기 (두께 0.5 m 판 — 그림자를 제대로 받으려고 면이 아니라 상자로 만든다)
const SHELL = [
  B([0, -0.25, -0.75], [9.5, 0.25, 8.25], MAT.ROOM),        // 바닥 (출구 복도까지)
  B([0, 4.85, 0], [9.5, 0.25, 7.5], MAT.ROOM),              // 천장
  B([-9.25, 2.3, 0], [0.25, 2.55, 7.5], MAT.ROOM),          // 왼쪽 벽
  B([9.25, 2.3, 0], [0.25, 2.55, 7.5], MAT.ROOM),           // 오른쪽 벽
  B([0, 2.3, 7.25], [9.5, 2.55, 0.25], MAT.ROOM),           // 앞벽
  B([-5.85, 2.3, -7.25], [3.65, 2.55, 0.25], MAT.ROOM),     // 뒷벽 (문 왼쪽)
  B([4.55, 2.3, -7.25], [4.95, 2.55, 0.25], MAT.ROOM),      // 뒷벽 (문 오른쪽)
  B([-1.3, 3.675, -7.25], [0.9, 1.175, 0.25], MAT.ROOM),    // 문 위 상인방
  // 출구 복도
  B([-1.3, 1.5, -9.25], [1.4, 1.5, 0.25], MAT.ROOM),
  B([-2.45, 1.5, -8.25], [0.25, 1.5, 1.0], MAT.ROOM),
  B([-0.15, 1.5, -8.25], [0.25, 1.5, 1.0], MAT.ROOM),
  B([-1.3, 2.75, -8.25], [1.4, 0.25, 1.0], MAT.ROOM),
];
// 엄폐물
const PROPS = [
  B([-3.2, 2.3, -3.6], [0.55, 2.3, 0.55], MAT.WHITE, 0.03),   // 기둥
  B([4.6, 2.3, -3.2], [0.55, 2.3, 0.55], MAT.WHITE, 0.03),
  B([-0.6, 0.65, -0.4], [0.65, 0.65, 0.65], MAT.WHITE, 0.03),  // 상자 무리
  B([0.55, 0.45, 0.05], [0.45, 0.45, 0.45], MAT.WHITE, 0.03),
  B([-0.45, 1.7, -0.55], [0.4, 0.4, 0.4], MAT.WHITE, 0.03),
  B([-4.6, 0.6, 2.6], [1.8, 0.6, 0.18], MAT.WHITE, 0.02),      // 낮은 칸막이
  B([6.6, 0.25, -4.8], [2.4, 0.25, 2.2], MAT.WHITE, 0.02),     // 단
  B([7.4, 0.75, -5.6], [1.6, 0.25, 1.4], MAT.WHITE, 0.02),
  B([3.0, 0.5, 2.8], [0.5, 0.5, 0.5], MAT.WHITE, 0.03),
  B([-6.5, 0.5, 5.0], [0.7, 0.5, 0.5], MAT.WHITE, 0.03),
  B([2.4, 0.9, -4.6], [1.1, 0.9, 0.3], MAT.WHITE, 0.03),       // 뒷벽 앞 가림막
  // 단말기 T-1 (검정) — 화면은 별도(청록 발광)
  B([-5.8, 0.55, -2.0], [0.32, 0.55, 0.22], MAT.BLACK, 0.02),
  B([-5.8, 1.22, -1.86], [0.3, 0.16, 0.03], MAT.BLACK, 0.01),
  // 레이저 문틀 (검정)
  B([-2.32, 1.3, -6.85], [0.12, 1.3, 0.15], MAT.BLACK, 0.01),
  B([-0.28, 1.3, -6.85], [0.12, 1.3, 0.15], MAT.BLACK, 0.01),
];
const TERMINAL_SCREEN = B([-5.8, 1.22, -1.826], [0.25, 0.12, 0.004], MAT.CYAN);
export const TERMINAL = { pos: new THREE.Vector3(-5.8, 1.0, -1.8), range: 2.6 };

export const COLLIDERS = [...SHELL, ...PROPS].map(b => new THREE.Box3(b.c.clone().sub(b.h), b.c.clone().add(b.h)));
// 레이저가 켜져 있는 동안만 막는 문
export const LASER_GATE = new THREE.Box3(new THREE.Vector3(DOOR.x0, 0, DOOR.z - 0.12), new THREE.Vector3(DOOR.x1, DOOR.h, DOOR.z + 0.12));
export const LASER_Y = [0.45, 1.05, 1.65];

export const START = { x: 6.6, z: 5.4, yaw: Math.atan2(7.1, 5.7) };   // yaw: 0이면 −z를 봄. 앞 = (−sin yaw, 0, −cos yaw) → 상자 무리 쪽
export const EXIT_Z = -7.45;

// 감시 장치. kind 'spot' = 빛을 내는 감시 카메라(빛 = 감시 범위), 'view' = 보기만 하는 카메라
export const CAMERAS = [
  { name: 'CAM-01', kind: 'spot', pos: new THREE.Vector3(-8.75, 3.7, 2.4), aim: new THREE.Vector3(-3.5, 0, -1.5), sweep: THREE.MathUtils.degToRad(26), period: 9, inner: 14, outer: 18, intensity: 95 },
  { name: 'CAM-02', kind: 'spot', pos: new THREE.Vector3(2.6, 3.95, -6.75), aim: new THREE.Vector3(-0.6, 0, 0.6), sweep: THREE.MathUtils.degToRad(18), period: 11, inner: 17, outer: 21, intensity: 95 },
  { name: 'CAM-03', kind: 'view', pos: new THREE.Vector3(8.55, 4.45, 6.75), aim: new THREE.Vector3(-2.4, -0.5, -1.8) },
];
// 순찰 드론: 경유점을 일정 속도로 돈다. 아래 앞쪽을 비추는 탐조등이 곧 감시 범위
export const DRONE = {
  path: [[3.5, 4.6], [-2.5, 4.6], [-7.2, 1.0], [-6.8, -5.0], [-3.8, -5.6], [0.8, -2.6], [5.6, 0.4]].map(([x, z]) => new THREE.Vector3(x, 2.4, z)),
  speed: 1.3, inner: 12, outer: 16, intensity: 40, pitch: THREE.MathUtils.degToRad(-52),
};

// ---- 지오메트리 (재질 번호를 정점 속성 aMat에 구워 넣어 셰이더 하나로 그린다) ----
export function boxGeometry(b) {
  const g = b.r > 0 ? new RoundedBoxGeometry(b.h.x * 2, b.h.y * 2, b.h.z * 2, 2, b.r) : new THREE.BoxGeometry(b.h.x * 2, b.h.y * 2, b.h.z * 2);
  g.translate(b.c.x, b.c.y, b.c.z);
  return withMat(g, b.mat);
}
export function withMat(g, mat) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(mat), 1));
  return g;
}
export function buildStatic() {
  return mergeGeometries([...SHELL, ...PROPS, TERMINAL_SCREEN].map(boxGeometry));
}
