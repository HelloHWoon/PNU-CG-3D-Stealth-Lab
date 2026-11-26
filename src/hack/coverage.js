// [MINE] 해킹 모드의 원뿔 윤곽선: 분석한 감시 장치마다 원뿔 바깥 면의 모선(꼭짓점에서 뻗는 선) 8개를
//   처음 닿는 물체(벽·바닥·상자)까지 그린다. 길이 = 광선–상자 교차(stealth/detect.js의 rayHitDist, 판정과 같은 상자 목록).
// 모선 방향: 빛 축 a와 수직인 두 벡터 u, v로 g(φ) = cosθ·a + sinθ·(cosφ·u + sinφ·v), θ = 바깥 원뿔 반각
// 수업 연결: W09 광선, 좌표계(정규 직교 기저 만들기)
import * as THREE from 'three';
import { rayHitDist } from '../stealth/detect.js';

const N = 8, MAXL = 3;
const u = new THREE.Vector3(), v = new THREE.Vector3(), g = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

export class ConeLines {
  constructor() {
    this.pos = new Float32Array(MAXL * N * 2 * 3);
    const t = new Float32Array(MAXL * N * 2); for (let i = 0; i < t.length; i++) t[i] = i % 2;
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aT', new THREE.BufferAttribute(t, 1));
    this.geometry.setDrawRange(0, 0);
    this.count = 0;
  }
  /** lights: devices.lights(), mask: 표시할 빛, boxes: 충돌 상자 목록 */
  update(lights, mask, boxes) {
    let k = 0;
    lights.forEach((L, i) => {
      if (i >= MAXL || !mask[i]) return;
      const a = L.dir, th = THREE.MathUtils.degToRad(L.outer);
      u.crossVectors(a, Math.abs(a.y) > 0.95 ? X : UP).normalize(); v.crossVectors(a, u);
      for (let j = 0; j < N; j++) {
        const ph = (j / N) * Math.PI * 2;
        g.copy(a).multiplyScalar(Math.cos(th)).addScaledVector(u, Math.sin(th) * Math.cos(ph)).addScaledVector(v, Math.sin(th) * Math.sin(ph)).normalize();
        const len = rayHitDist(L.pos, g, boxes, L.range ?? 26);
        this.pos.set([L.pos.x, L.pos.y, L.pos.z, L.pos.x + g.x * len, L.pos.y + g.y * len, L.pos.z + g.z * len], k * 6); k++;
      }
    });
    this.count = k * 2;
    this.geometry.setDrawRange(0, this.count);
    this.geometry.attributes.position.needsUpdate = true;
  }
}
