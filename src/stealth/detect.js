// [MINE] 발각 판정 (CPU): 화면에 그리는 빛과 같은 규칙 — ① 원뿔 안(cos 비교, 같은 안쪽/바깥쪽 각) ② 빛에서 그 점까지 선분이 어떤 상자에도 막히지 않음.
// 화면의 그림자는 그림자 맵(GPU)으로, 판정은 같은 상자 목록에 대한 광선-상자 교차(CPU)로 계산한다.
// 수업 연결: W09 광선(광선–상자 교차, 슬랩 방법), 가시성.
// 둘은 같은 기하를 쓰므로 그림자 맵 해상도·바이어스 차이(수 cm)만큼만 어긋난다 → 보고서에서 실측해 볼 항목.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

// 선분 p0→p1이 상자를 지나는지 (슬랩 방법). 양 끝 eps는 빛 장치·몸 표면 자체를 무시하려고.
export function segmentHitsBox(p0, p1, box, eps = 0.05) {
  let t0 = eps, t1 = 1 - eps;
  for (const a of ['x', 'y', 'z']) {
    const d = p1[a] - p0[a];
    if (Math.abs(d) < 1e-9) { if (p0[a] < box.min[a] || p0[a] > box.max[a]) return false; continue; }
    let ta = (box.min[a] - p0[a]) / d, tb = (box.max[a] - p0[a]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

const smooth = (e0, e1, x) => { const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/** 빛 하나가 점 하나를 얼마나 보는지 (0~1). light: {on, pos, dir, inner, outer, range} */
export function lightSees(light, p, boxes) {
  if (!light.on) return 0;
  const d = p.clone().sub(light.pos); const dist = d.length();
  if (dist > (light.range ?? 26)) return 0;
  const c = d.divideScalar(dist).dot(light.dir);
  const cone = smooth(Math.cos(THREE.MathUtils.degToRad(light.outer)), Math.cos(THREE.MathUtils.degToRad(light.inner)), c);
  if (cone <= 0) return 0;
  for (const b of boxes) if (segmentHitsBox(light.pos, p, b)) return 0;
  return cone;
}

/** 빛마다: 플레이어 몸의 표본점(발·가슴·머리)이 몇 % 보이는지 (0~1 배열, lights와 같은 순서) */
export function exposureEach(lights, foot, boxes, heights = CONFIG.detect.sampleHeights) {
  const p = new THREE.Vector3();
  return lights.map(L => { let s = 0; for (const h of heights) s += lightSees(L, p.set(foot.x, foot.y + h, foot.z), boxes); return s / heights.length; });
}

/** 플레이어 몸의 표본점(발·가슴·머리)이 몇 % 보이는지와, 가장 많이 본 빛 번호 (자동 시험용) */
export function exposure(lights, foot, boxes, heights = CONFIG.detect.sampleHeights) {
  let best = 0, who = -1;
  lights.forEach((L, i) => {
    let s = 0; for (const h of heights) s += lightSees(L, new THREE.Vector3(foot.x, foot.y + h, foot.z), boxes);
    s /= heights.length;
    if (s > best) { best = s; who = i; }
  });
  return { amount: best, who };
}

/** 광선 p + t·d (d 단위 벡터)가 상자들 중 처음 닿는 거리 (없으면 maxT). 원뿔 윤곽선 길이 계산용 (슬랩 방법) */
export function rayHitDist(p, d, boxes, maxT) {
  let best = maxT;
  for (const b of boxes) {
    let t0 = 0, t1 = best, ok = true;
    for (const k of ['x', 'y', 'z']) {
      if (Math.abs(d[k]) < 1e-9) { if (p[k] < b.min[k] || p[k] > b.max[k]) { ok = false; break; } continue; }
      let ta = (b.min[k] - p[k]) / d[k], tb = (b.max[k] - p[k]) / d[k];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 > 0.05) best = Math.min(best, t0);
  }
  return best;
}
