// [MINE] 로우폴리 자동차 (11/27 본인 요청: W12L1 56쪽 'The Great Taxi Assignment'의 택시처럼 완전 로우폴리, 전부 흰색)
//  참고한 것은 '모양 문법'만: 넓은 아래 차체 + 좁고 위가 더 좁은 실내(사다리꼴) + 지붕 위 작은 표시등 + 차체 밑으로 보이는 바퀴, 면마다 평평한 셰이딩.
//  색·로고·글자는 가져오지 않음 (세계 색 규칙: 흰색 = 환경, 검정 = 시험장 기계 — 차는 환경이라 전부 흰색)
//
// 외곽선: 상자가 아닌 비스듬한 면은 '상자 경계까지 거리' 외곽선(world.js boxEdge)이 맞지 않음 → 삼각형 무게중심 좌표로 그림
//  정점마다 aBMin = 무게중심 좌표(1,0,0)/(0,1,0)/(0,0,1), aBMax = (이 삼각형 세 변 중 진짜 모서리인 것: 1/0) − 10
//  aBMax < aBMin 이면 셰이더가 '무게중심 모드'로 알아봄 → 사각형을 나눈 대각선은 그리지 않고 진짜 모서리만 (fwidth로 화면 픽셀 폭)
//
// 판정(충돌·빛)은 축 정렬 상자로 따로 (kit.js car의 blockers): 차체·실내·표시등·바퀴를 감싸는 상자.
//  사다리꼴 실내·모서리 깎기 때문에 상자가 화면 모양보다 조금 큼 → 어긋나는 곳에서는 '화면엔 빛이 닿는데 판정은 가려짐'(플레이어에게 불리하지 않은 쪽)
import * as THREE from 'three';

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

class PolyBuilder {
  constructor(mat) { this.mat = mat; this.pos = []; this.nor = []; this.bary = []; this.mask = []; }
  /** 삼각형 a b c (바깥에서 봤을 때 반시계). m = [a 맞은편 변, b 맞은편 변, c 맞은편 변]이 진짜 모서리인가 */
  tri(a, b, c, m) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    [a, b, c].forEach((p, i) => {
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
      this.bary.push(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
      this.mask.push(m[0] - 10, m[1] - 10, m[2] - 10);
    });
  }
  /** 볼록 다각형 (바깥 방향을 centre 반대로 맞춤). 부채꼴로 나누고 바깥 둘레만 모서리 */
  poly(pts, centre) {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    const mid = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length);
    if (n.dot(mid.sub(centre)) < 0) pts = [...pts].reverse();
    for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], [1, i + 1 === pts.length - 1 ? 1 : 0, i === 1 ? 1 : 0]);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(n).fill(this.mat), 1));
    g.setAttribute('aBMin', new THREE.Float32BufferAttribute(this.bary, 3));
    g.setAttribute('aBMax', new THREE.Float32BufferAttribute(this.mask, 3));
    return g;
  }
}

/** 두 고리(같은 개수의 점, 같은 방향으로 돎)를 사각형 띠로 잇고 양 끝을 막음 = 기둥·뿔대 */
function loft(B, ringA, ringB, capA = true, capB = true) {
  const centre = [...ringA, ...ringB].reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(ringA.length * 2);
  for (let i = 0; i < ringA.length; i++) {
    const j = (i + 1) % ringA.length;
    B.poly([ringA[i], ringA[j], ringB[j], ringB[i]], centre);
  }
  if (capA) B.poly(ringA, centre);
  if (capB) B.poly(ringB, centre);
}

// 차 치수 (길이 방향 u: 앞 +, 옆 s, 높이 y) — 바닥 크기 4.4 × 1.84 m (1스테이지 배치와 같음)
export const CAR = {
  body: { u: 2.2, s: 0.92, y0: 0.24, y1: 1.0, cham: 0.08 },                  // 아래 차체 (위 앞뒤 모서리를 깎음)
  cabin: { bot: [-1.25, 0.75], top: [-0.95, 0.3], sb: 0.84, st: 0.7, y0: 1.0, y1: 1.6 },   // 실내: 아래 → 위로 좁아지는 뿔대
  sign: { u: -0.32, hu: 0.13, hs: 0.22, y0: 1.6, y1: 1.72 },                // 지붕 표시등
  wheel: { u: 1.4, r: 0.3, s0: 0.78, s1: 0.95, n: 8 },                       // 팔각 바퀴
};

/** 차 하나의 지오메트리 (월드 좌표). x, z = 중심, along = 'z' | 'x', front = 앞 방향 부호 */
export function carGeometry({ x, z, along = 'z', front = -1 }, mat) {
  const W = (u, s, y) => along === 'z' ? new THREE.Vector3(x + s, y, z + front * u) : new THREE.Vector3(x + front * u, y, z + s);
  const B = new PolyBuilder(mat), C = CAR;
  // 아래 차체: 옆에서 본 육각형 단면을 옆 방향으로 밀어 냄
  const b = C.body, prof = [[-b.u, b.y0], [b.u, b.y0], [b.u, b.y1 - b.cham], [b.u - b.cham, b.y1], [-b.u + b.cham, b.y1], [-b.u, b.y1 - b.cham]];
  loft(B, prof.map(([u, y]) => W(u, -b.s, y)), prof.map(([u, y]) => W(u, b.s, y)));
  // 실내: 아래 사각형 → 위 사각형 (앞뒤 유리 쪽이 비스듬)
  const c = C.cabin, ring = (u0, u1, s, y) => [W(u0, -s, y), W(u1, -s, y), W(u1, s, y), W(u0, s, y)];
  loft(B, ring(c.bot[0], c.bot[1], c.sb, c.y0), ring(c.top[0], c.top[1], c.st, c.y1), false, true);
  // 지붕 표시등
  const g = C.sign;
  loft(B, ring(g.u - g.hu, g.u + g.hu, g.hs, g.y0), ring(g.u - g.hu, g.u + g.hu, g.hs, g.y1));
  // 바퀴 4개: 팔각 기둥 (축 = 옆 방향)
  const w = C.wheel;
  for (const su of [1, -1]) for (const ss of [1, -1]) {
    const oct = (s) => Array.from({ length: w.n }, (_, k) => { const a = (k + 0.5) / w.n * Math.PI * 2; return W(su * w.u + Math.cos(a) * w.r, s, w.r + Math.sin(a) * w.r); });
    loft(B, oct(ss * w.s0), oct(ss * w.s1));
  }
  return B.geometry();
}

/** 판정 상자 (축 정렬): [중심, 반크기] — 화면 모양을 감싸는 상자 */
export function carBlockers({ x, z, along = 'z', front = -1 }) {
  const C = CAR, out = [];
  const box = (u0, u1, s0, s1, y0, y1) => {
    const a = [front * u0, front * u1].sort((p, q) => p - q), cu = (a[0] + a[1]) / 2, hu = (a[1] - a[0]) / 2, cs = (s0 + s1) / 2, hs = (s1 - s0) / 2;
    out.push(along === 'z' ? [[x + cs, (y0 + y1) / 2, z + cu], [hs, (y1 - y0) / 2, hu]] : [[x + cu, (y0 + y1) / 2, z + cs], [hu, (y1 - y0) / 2, hs]]);
  };
  box(-C.body.u, C.body.u, -C.body.s, C.body.s, C.body.y0, C.body.y1);
  box(C.cabin.bot[0], C.cabin.bot[1], -C.cabin.sb, C.cabin.sb, C.cabin.y0, C.cabin.y1);
  box(C.sign.u - C.sign.hu, C.sign.u + C.sign.hu, -C.sign.hs, C.sign.hs, C.sign.y0, C.sign.y1);
  for (const su of [1, -1]) for (const ss of [1, -1]) box(su * C.wheel.u - C.wheel.r, su * C.wheel.u + C.wheel.r, Math.min(ss * C.wheel.s0, ss * C.wheel.s1), Math.max(ss * C.wheel.s0, ss * C.wheel.s1), 0, 2 * C.wheel.r);
  return out;
}
