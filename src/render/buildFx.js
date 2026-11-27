// [MINE] 생성 연출 입자 만들기: 방 메시의 삼각형마다 넓이를 구하고, 누적 넓이에 비례해 무작위 삼각형을 고른 뒤
//  무게중심 좌표(√u 방법)로 삼각형 안의 균일한 점을 뽑는다 → 표면에 고르게 퍼진 점 N개 (위치·법선·무작위 값)
//  방 바깥 면(천장 위·바닥 아래)은 보이지 않으므로 뺌. 시드 고정이라 매번 같은 배치.
import * as THREE from 'three';

function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function sampleSurface(geo, n = 30000, seed = 11) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const vi = (t, k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const cum = new Float64Array(triCount); let total = 0;
  for (let t = 0; t < triCount; t++) {
    a.fromBufferAttribute(pos, vi(t, 0)); b.fromBufferAttribute(pos, vi(t, 1)); c.fromBufferAttribute(pos, vi(t, 2));
    const cy = (a.y + b.y + c.y) / 3, ny = nor.getY(vi(t, 0));
    let area = e1.subVectors(b, a).cross(e2.subVectors(c, a)).length() / 2;
    if ((ny > 0.5 && cy > 4.3) || (ny < -0.5 && cy < -0.2)) area = 0;   // 천장 윗면·바닥 아랫면(방 밖)
    total += area; cum[t] = total;
  }
  const rnd = seeded(seed), P = new Float32Array(n * 3), N = new Float32Array(n * 3), S = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = rnd() * total; let lo = 0, hi = triCount - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m; }
    a.fromBufferAttribute(pos, vi(lo, 0)); b.fromBufferAttribute(pos, vi(lo, 1)); c.fromBufferAttribute(pos, vi(lo, 2));
    const r1 = Math.sqrt(rnd()), r2 = rnd();
    const p = a.multiplyScalar(1 - r1).add(b.multiplyScalar(r1 * (1 - r2))).add(c.multiplyScalar(r1 * r2));
    P.set([p.x, p.y, p.z], i * 3);
    N.set([nor.getX(vi(lo, 0)), nor.getY(vi(lo, 0)), nor.getZ(vi(lo, 0))], i * 3);
    S.set([rnd(), rnd(), rnd()], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('aN', new THREE.BufferAttribute(N, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(S, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  return g;
}
