// [MINE] 해킹 대상 고르기: 화면 가운데 조준선에서 가장 가까운 대상(각도 기준) + 해킹 가능 여부(거리·시야).
//  · 고르기: 조준선이 대상의 경계 구(반지름 radius)와 겹치는 것 중 가장 가까운 것 (광선–구 교차)
//  · 해킹 가능: 거리 ≤ range — 결정 D2 변경(11/29 본인): 처음엔 '직접 보일 때만'이었으나 벽 너머에서도 됨(거리만).
//    '직접 보임 / 벽 너머'는 정보 창 표시용으로만 계산
// 수업 연결: W09 광선·가시성(광선–상자 교차, 발각 판정과 같은 함수).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { segmentHitsBox, rayHitDist } from '../stealth/detect.js';

const fwd = new THREE.Vector3(), to = new THREE.Vector3(), eye = new THREE.Vector3();

/** targets: devices.targets(), cam: 1인칭 카메라, boxes: 충돌 상자 → 고른 대상(또는 null). 모든 대상의 reachable·avail도 갱신 */
export function updateTargets(targets, cam, boxes, prev = null) {
  cam.getWorldDirection(fwd); cam.getWorldPosition(eye);
  let best = null;
  for (const t of targets) {
    const c = t.center();
    to.copy(c).sub(eye); const dist = to.length(); to.divideScalar(dist);
    let blocked = false;
    for (const b of boxes) if (segmentHitsBox(eye, c, b, 0.02)) { blocked = true; break; }
    t.dist = dist;
    t.blocked = blocked;
    t.reachable = dist <= CONFIG.hack.range;
    t.why = t.reachable ? '' : `너무 멂 (${dist.toFixed(0)} m > ${CONFIG.hack.range} m)`;
    t.avail = t.reachable ? 1 : 0.35;
    // 조준선(화면 가운데 광선)이 대상의 경계 구와 실제로 겹칠 때만 고름 (광선–구 교차를 각도로: 조준선과 중심 방향의 각 ≤ 구가 보이는 반각)
    // 1차(19시)는 4° 여유 + '끈끈함'(허용 각 2배)이 있어 고개를 돌려도 창이 남았음 → 본인 요청으로 제거
    // 단말기(11/27)처럼 길쭉한 대상은 구 대신 실제 모양 상자(pick)와 광선–상자 교차 → 몸체 어디를 봐도, 멀리서도 고를 수 있음
    //  (1차는 화면 근처 반지름 0.4 m 구 하나라 아래쪽을 보면 안 골라지고, 멀면 구가 작아져 사실상 거리 제한처럼 느껴졌음)
    const hit = t.pick ? rayHitDist(eye, fwd, t.pick, 80) < 80
      : Math.acos(Math.min(1, fwd.dot(to))) <= Math.asin(Math.min(1, t.radius / dist));
    if (hit && (!best || dist < best.dist)) best = t;   // 겹치면 가까운 것
  }
  for (const t of targets) t.sel = t === best;
  return best;
}
