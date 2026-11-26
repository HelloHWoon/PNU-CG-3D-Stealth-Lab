// [MINE] 해킹 대상 고르기: 화면 가운데 조준선에서 가장 가까운 대상(각도 기준) + 해킹 가능 여부(거리·시야).
//  · 고르기: 카메라 앞 방향과 '카메라 → 대상 중심' 방향의 각도가 aimAngle 이내인 것 중 가장 작은 것
//            (작은 대상도 고르기 쉽게 하는 조준 보조. 광선–구 교차를 각도로 넓힌 것과 같음)
//  · 해킹 가능: 거리 ≤ range 이고, 카메라 → 대상 선분이 레벨 상자에 막히지 않음(직접 보임) — 결정 D2
// 수업 연결: W09 광선·가시성(광선–상자 교차, 발각 판정과 같은 함수).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { segmentHitsBox } from '../stealth/detect.js';

const fwd = new THREE.Vector3(), to = new THREE.Vector3(), eye = new THREE.Vector3();

/** targets: devices.targets(), cam: 1인칭 카메라, boxes: 충돌 상자 → 고른 대상(또는 null). 모든 대상의 reachable·avail도 갱신 */
export function updateTargets(targets, cam, boxes, prev = null) {
  cam.getWorldDirection(fwd); cam.getWorldPosition(eye);
  const cosMax = Math.cos(THREE.MathUtils.degToRad(CONFIG.hack.aimAngle));
  let best = null, bestCos = cosMax;
  for (const t of targets) {
    const c = t.center();
    to.copy(c).sub(eye); const dist = to.length(); to.divideScalar(dist);
    let blocked = false;
    for (const b of boxes) if (segmentHitsBox(eye, c, b, 0.02)) { blocked = true; break; }
    t.dist = dist;
    t.reachable = !blocked && dist <= CONFIG.hack.range;
    t.why = blocked ? '직접 보이지 않음 (벽 너머)' : dist > CONFIG.hack.range ? `너무 멂 (${dist.toFixed(0)} m > ${CONFIG.hack.range} m)` : '';
    t.avail = t.reachable ? 1 : 0.35;
    // 각도 + 대상 크기(멀수록 작게 보임)를 함께: 대상 반지름이 보이는 각만큼 허용 범위를 넓힘
    const c2 = fwd.dot(to), grow = Math.atan2(t.radius, dist);
    const ok = Math.acos(Math.min(1, c2)) <= Math.acos(cosMax) + grow;
    if (ok && c2 > (best ? bestCos : -2)) { best = t; bestCos = c2; }
    t.sel = false;
  }
  // 끈끈함: 방금 고른 대상이 허용 각의 2배 안에 있으면 유지 (확대 중 살짝 흔들려도 창이 깜빡이지 않게)
  if (prev && prev !== best && targets.includes(prev)) {
    to.copy(prev.center()).sub(eye).normalize();
    if (Math.acos(Math.min(1, fwd.dot(to))) <= 2 * Math.acos(cosMax) + Math.atan2(prev.radius, prev.dist)) best = prev;
  }
  for (const t of targets) t.sel = t === best;
  return best;
}
