// [MINE] 해킹 모드의 선: ① 분석한 감시 카메라의 원뿔 모선 8개 (지금 향한 방향, 처음 닿는 물체까지)
//                      ② 분석한 드론의 순찰 경로 (비행 높이의 실선 + 바닥에 내린 점선) — 11/27 본인 요청: 드론은 빗금 대신 경로
// 모선 방향: 빛 축 a와 수직인 두 벡터 u, v로 g(φ) = cosθ·a + sinθ·(cosφ·u + sinφ·v), θ = 바깥 원뿔 반각
// 모선 길이 = 광선–상자 교차(stealth/detect.js의 rayHitDist, 판정과 같은 상자 목록)
// 수업 연결: W09 광선, 좌표계(정규 직교 기저 만들기)
import * as THREE from 'three';
import { rayHitDist } from '../stealth/detect.js';

const N = 8, MAXV = 2 * (5 * N + 5 * 2 * 24);   // 선분 끝점 수 상한: 빛 5개(11/29: 3 → 5) — 카메라 5 × 모선 8 + 드론 5 × (경로 24구간 × 2줄)
const u = new THREE.Vector3(), v = new THREE.Vector3(), g = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

export class HackLines {
  constructor() {
    this.pos = new Float32Array(MAXV * 3); this.t = new Float32Array(MAXV); this.dash = new Float32Array(MAXV);
    this.geometry = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.pos, 3], ['aT', this.t, 1], ['aDash', this.dash, 1]])
      this.geometry.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    this.count = 0;
  }
  seg(a, b, ta, tb, da = -1, db = -1) {
    const k = this.count; if (k + 2 > MAXV) return;
    this.pos.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 3); this.t[k] = ta; this.t[k + 1] = tb; this.dash[k] = da; this.dash[k + 1] = db;
    this.count += 2;
  }
  /** lights: devices.lights(), show: { cones: [빛마다 bool], paths: [빛마다 bool] }, boxes: 충돌 상자 목록 */
  update(lights, show, boxes) {
    this.count = 0;
    lights.forEach((L, i) => {
      if (show.cones[i]) {
        const a = L.dir, th = THREE.MathUtils.degToRad(L.outer);
        u.crossVectors(a, Math.abs(a.y) > 0.95 ? X : UP).normalize(); v.crossVectors(a, u);
        for (let j = 0; j < N; j++) {
          const ph = (j / N) * Math.PI * 2;
          g.copy(a).multiplyScalar(Math.cos(th)).addScaledVector(u, Math.sin(th) * Math.cos(ph)).addScaledVector(v, Math.sin(th) * Math.sin(ph)).normalize();
          const len = rayHitDist(L.pos, g, boxes, L.range ?? 26);
          this.seg(L.pos, L.pos.clone().addScaledVector(g, len), 0.35, 1.0);
        }
      }
      if (show.paths[i] && L.src.def.path) {
        const P = L.src.def.path; let dist = 0;
        for (let j = 0; j < P.length; j++) {
          const a = P[j], b = P[(j + 1) % P.length], len = a.distanceTo(b);
          this.seg(a, b, 0.9, 0.9);                                                        // 비행 높이: 실선
          this.seg(new THREE.Vector3(a.x, 0.02, a.z), new THREE.Vector3(b.x, 0.02, b.z), 0.55, 0.55, dist, dist + len);   // 바닥: 점선
          dist += len;
        }
      }
    });
    this.geometry.setDrawRange(0, this.count);
    for (const k of ['position', 'aT', 'aDash']) this.geometry.attributes[k].needsUpdate = true;
  }
}
