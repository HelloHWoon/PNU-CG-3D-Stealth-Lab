// [MINE] 시험실 데이터(level/stages/*.js, 형식은 kit.js 머리말) → 실행용 구조.
// 같은 상자 목록 하나를 ① 화면 메시 ② 플레이어 충돌 ③ 발각 판정(광선–상자 교차)에 함께 쓴다 → 화면과 판정이 같은 기하.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';   // 모양만 사용(셰이딩은 직접)
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';         // 그리기 호출 줄이기
import { carGeometry } from './carModel.js';
import { forkliftGeometry, palletTruckGeometry } from './warehouse.js';
const MODELS = { car: carGeometry, forklift: forkliftGeometry, palletTruck: palletTruckGeometry };   // 로우폴리 모양 종류 (방 데이터 models[].type)
import { MAT } from '../render/mat.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const toBox = ([c, h]) => new THREE.Box3(V(c).sub(V(h)), V(c).add(V(h)));

/** 상자 하나 → 지오메트리 (재질 번호를 정점 속성 aMat으로) */
export function boxGeometry([c, h, mat, r = 0, shape = null], edges = true) {
  let g;
  if (shape === 'cylX' || shape === 'cylZ') {   // 원기둥 (차 바퀴): 반지름 = h[1], 축 방향 반길이 = h[0](cylX) / h[2](cylZ). 외곽선 없음
    g = new THREE.CylinderGeometry(h[1], h[1], (shape === 'cylX' ? h[0] : h[2]) * 2, 18);
    if (shape === 'cylX') g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2);
    edges = false;
  } else g = r > 0 ? new RoundedBoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2, 2, r) : new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2);
  g.translate(c[0], c[1], c[2]);
  g = withMat(g, mat);
  if (!edges) return g;   // 바닥 칠 등: 상자 경계 0 → 외곽선·해킹 모드 테두리 없음
  // 해킹 모드 테두리용: 이 면이 속한 상자의 최소·최대 좌표 (셰이더에서 '두 축 이상이 경계에 가까우면 모서리')
  const n = g.attributes.position.count;
  const lo = new Float32Array(n * 3), hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[i * 3 + k] = c[k] - h[k]; hi[i * 3 + k] = c[k] + h[k]; }
  g.setAttribute('aBMin', new THREE.Float32BufferAttribute(lo, 3));
  g.setAttribute('aBMax', new THREE.Float32BufferAttribute(hi, 3));
  return g;
}
/** 어떤 지오메트리든 position·normal만 남기고 aMat 속성을 붙임 (모든 메시를 셰이더 하나로 그리기 위해) */
export function withMat(g, mat) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count;
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(mat), 1));
  // 상자 경계 기본값 0 (외곽선 없음). 레벨 상자는 boxGeometry에서 덮어씀
  g.setAttribute('aBMin', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aBMax', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

/**
 * 시험실 데이터 → { geometry, colliders, terminals, doors, exit, start, cameras, drones, ... }
 *  · geometry: 껍데기·소품·그리기만 하는 것·바닥 칠을 한 메시로 (그리기 호출 1번)
 *  · colliders: 껍데기 + 소품 (문은 따로 — 닫혀 있는 동안만 level/doors.js가 더함)
 */
export function buildRoom(def) {
  const solid = [...def.shell, ...def.props];
  return {
    id: def.id, title: def.title,
    goal: def.goal, tabHint: !!def.tabHint, tutorial: !!def.tutorial,   // tutorial = 새 게임으로 시작하면 빈 공간 튜토리얼(dialogue/director.js)부터
      // 시험실 시작 제목 아래 목표 문장 / 해킹 모드 첫 사용 전 [Tab] 안내
    hacks: def.hacks ?? null,
    smokeDemo: def.smokeDemo ?? null,          // 실험실 연기 시연 (11/30, TEST 01 — 조정 콘솔 버튼으로 뿜음)                 // 쓸 수 있는 해킹 (null = 전부, [] = 해킹 차단)
    bounds: def.bounds,
    ceiling: def.ceiling ?? 4.6,              // 천장 높이 (감시 범위 지도: 이보다 높은 면 = 천장 윗면·벽 꼭대기는 뺌)
    geometry: mergeGeometries([...solid.map(b => boxGeometry(b)), ...(def.decals || []).map(b => boxGeometry(b)), ...(def.paint || []).map(b => boxGeometry(b, false)),
      ...(def.models || []).map(m => MODELS[m.type ?? 'car'](m, MAT.WHITE))]),   // 로우폴리 모양 (차·지게차·핸드 파렛트 트럭)
    colliders: [...solid, ...(def.blockers || [])].map(toBox),
    doors: def.doors.map(d => ({ ...d, gateBox: toBox(d.gate) })),
    elevator: def.elevator ?? null,           // 출구 엘리베이터 칸 (level/elevator.js)
    terminals: def.terminals.map(t => ({ ...t, pos: V(t.pos), face: V(t.face ?? [0, 0, 1]) })),
    items: (def.items ?? []).map(it => ({ ...it, pos: V(it.pos) })),   // 집을 수 있는 물건 (3스테이지 카드키 — main.js가 메시, 주우면 숨김)
    zones: def.zones ? { ...def.zones, airlock: def.zones.airlock && { ...def.zones.airlock, box: toBox(def.zones.airlock.box) } } : null,   // 구역·전실 (game/test.js)
    whiteboard: def.whiteboard ?? null,       // 비밀번호 화이트보드 { x, y, z } — 숫자는 main.js가 그림(매번 무작위)
    exit: { door: def.exit.door, box: toBox(def.exit.box) },
    start: { ...def.start, yaw: THREE.MathUtils.degToRad(def.start.yaw), pitch: THREE.MathUtils.degToRad(def.start.pitch) },
    cameras: def.cameras.map(c => ({ ...c, pos: V(c.pos), aim: V(c.aim), sweep: THREE.MathUtils.degToRad(c.sweep || 0) })),
    drones: def.drones.map(dr => ({ ...dr, path: dr.path.map(([x, z]) => new THREE.Vector3(x, dr.y, z)), pitch: THREE.MathUtils.degToRad(dr.pitch) })),
  };
}
