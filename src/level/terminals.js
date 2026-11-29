// [MINE] 단말기 스캔 (11/27 본인 요청): 해킹 모드에서 단말기도 감시 장치처럼 조준 대상이 됨 → 확대 + 정보 창,
//  0.5초 계속 조준하면 '스캔 완료' → 해킹 모드에서 그 단말기가 여는 문까지 바닥에 흐르는 선(연결 경로)이 보임.
//  · 연결 경로: 바닥 격자(0.2 m)에서 A* 최단 경로 → 줄 당기기(보이는 점까지 건너뛰기)로 꺾인 선을 줄임
//    막힌 칸 = 몸 높이(0.1~1.2 m)에 걸치는 상자에서 0.3 m 이내. 문은 상자 목록에 없으므로 닫혀 있어도 그 자리를 지나감(= 열면 이어지는 곳)
//  · 정확히 '걸을 수 있는 길'을 보여 주는 것이 목적이 아니라 '이 단말기가 어디와 이어졌는가'를 바닥에 그리는 것 → 방마다 한 번 계산
// 수업 연결: 탐색(A*), 공간 격자
import * as THREE from 'three';
import { MAT } from '../render/mat.js';

const CELL = 0.2, MARGIN = 0.3, LINE_Y = 0.025;

/** 바닥 격자 A*: from·to = {x, z} → 꺾은선 [Vector3] (못 찾으면 직선) */
export function floorPath(room, from, to) {
  const bx = room.bounds.x, bz = room.bounds.z;
  const x0 = bx[0] - 2, z0 = bz[0] - 3, nx = Math.ceil((bx[1] - bx[0] + 4) / CELL), nz = Math.ceil((bz[1] - bz[0] + 6) / CELL), N = nx * nz;
  const boxes = room.colliders.filter(b => b.max.y > 0.1 && b.min.y < 1.2);
  const cx = (i) => x0 + (i + 0.5) * CELL, cz = (j) => z0 + (j + 0.5) * CELL;
  const blocked = new Uint8Array(N);
  for (const b of boxes) {
    const i0 = Math.max(0, Math.floor((b.min.x - MARGIN - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((b.max.x + MARGIN - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b.min.z - MARGIN - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((b.max.z + MARGIN - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = cx(i), z = cz(j);
      if (x > b.min.x - MARGIN && x < b.max.x + MARGIN && z > b.min.z - MARGIN && z < b.max.z + MARGIN) blocked[j * nx + i] = 1;
    }
  }
  const cellOf = (p) => THREE.MathUtils.clamp(Math.floor((p.z - z0) / CELL), 0, nz - 1) * nx + THREE.MathUtils.clamp(Math.floor((p.x - x0) / CELL), 0, nx - 1);
  /** 막힌 칸이면 가장 가까운 빈 칸 (나선 대신 반경을 키워 가며) */
  const nearestFree = (k) => {
    if (!blocked[k]) return k;
    const i = k % nx, j = Math.floor(k / nx);
    for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      if (!blocked[jj * nx + ii]) return jj * nx + ii;
    }
    return k;
  };
  const s = nearestFree(cellOf(from)), g = nearestFree(cellOf(to));
  // A* (8방향, 대각선 √2, 휴리스틱 = 팔각 거리). 이진 힙
  const gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [], push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top[1]; };
  const gi = g % nx, gj = Math.floor(g / nx);
  const h = (k) => { const dx = Math.abs(k % nx - gi), dz = Math.abs(Math.floor(k / nx) - gj); return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz); };
  gs[s] = 0; push(s, h(s));
  while (heap.length) {
    const k = pop(); if (closed[k]) continue; closed[k] = 1;
    if (k === g) break;
    const i = k % nx, j = Math.floor(k / nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const n = jj * nx + ii; if (blocked[n] || closed[n]) continue;
      if (di && dj && (blocked[j * nx + ii] || blocked[jj * nx + i])) continue;   // 모서리 가로지르기 금지
      const c = gs[k] + (di && dj ? Math.SQRT2 : 1);
      if (c < gs[n]) { gs[n] = c; came[n] = k; push(n, c + h(n)); }
    }
  }
  const P = (k) => new THREE.Vector3(cx(k % nx), LINE_Y, cz(Math.floor(k / nx)));
  if (came[g] < 0 && g !== s) return [new THREE.Vector3(from.x, LINE_Y, from.z), new THREE.Vector3(to.x, LINE_Y, to.z)];
  const cells = []; for (let k = g; k !== -1; k = came[k]) { cells.push(k); if (k === s) break; }
  cells.reverse();
  // 줄 당기기: 지금 점에서 막힌 칸을 지나지 않고 곧게 갈 수 있는 가장 먼 점으로 건너뜀
  const clear = (a, b) => {
    const pa = P(a), pb = P(b), n = Math.ceil(pa.distanceTo(pb) / (CELL * 0.5));
    for (let t = 1; t < n; t++) { const q = pa.clone().lerp(pb, t / n); if (blocked[cellOf(q)]) return false; }
    return true;
  };
  const out = [new THREE.Vector3(from.x, LINE_Y, from.z)];
  let i = 0;
  while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !clear(cells[i], cells[j])) j--; out.push(P(cells[j])); i = j; }
  out.push(new THREE.Vector3(to.x, LINE_Y, to.z));
  return out;
}

/** 꺾은선 → 바닥 띠 지오메트리 (폭 w). aDist = 시작부터 거리(흐르는 화살표 무늬), aSide = −1..1 (띠 가로 위치) */
export function ribbonGeometry(points, w = 0.07) {
  const pos = [], dist = [], side = [];
  let d = 0;
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k], b = points[k + 1], len = a.distanceTo(b); if (len < 1e-4) continue;
    const nx = -(b.z - a.z) / len * w, nz = (b.x - a.x) / len * w;
    const v = [[a.x - nx, a.z - nz, d, -1], [a.x + nx, a.z + nz, d, 1], [b.x + nx, b.z + nz, d + len, 1], [b.x - nx, b.z - nz, d + len, -1]];
    for (const q of [0, 1, 2, 0, 2, 3]) { pos.push(v[q][0], LINE_Y, v[q][1]); dist.push(v[q][2]); side.push(v[q][3]); }
    d += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  return g;
}

/**
 * 방의 단말기 → 해킹 모드 대상 목록 (감시 장치 대상과 같은 모양: id·name·kind·group·dev·radius·center)
 * group = 해킹 모드에서 '고른 대상'으로 빛나게 할 대리 메시(장면에는 넣지 않음), path = 연결 경로 띠 메시
 * mk(geometry, mat) → Mesh, ribbonMat = 연결 경로 재질(pipeline)
 */
export function terminalTargets(room, doors, mk, ribbonMat) {
  return room.terminals.filter(T => T.opens).map(T => {
    const group = new THREE.Group();
    for (const [c, h] of T.boxes) { const m = mk(new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2), MAT.BLACK); m.position.set(c[0], c[1], c[2]); group.add(m); }
    const door = doors.byId[T.opens];
    const from = T.pos.clone().addScaledVector(T.face, 0.35);
    const pts = floorPath(room, from, door.center);
    const path = new THREE.Mesh(ribbonGeometry(pts), ribbonMat); path.frustumCulled = false;
    const center = T.pos.clone().addScaledVector(T.face, -0.2); center.y = T.kind ? T.aimY : 0.7;   // 단말기 전체의 가운데 (대상 틀·정보 창 위치) — 벽 패널(카드 리더·키패드)은 패널 높이
    // 조준 판정 상자: 몸체·화면 틀·화면 (5 cm 여유) — 단말기 전체 어디를 봐도 고를 수 있게
    const pick = T.boxes.map(([c, h]) => new THREE.Box3(new THREE.Vector3(c[0] - h[0] - 0.05, c[1] - h[1] - 0.05, c[2] - h[2] - 0.05), new THREE.Vector3(c[0] + h[0] + 0.05, c[1] + h[1] + 0.05, c[2] + h[2] + 0.05)));
    return { id: T.name, name: T.name, kind: 'terminal', label: T.kind === 'reader' ? '카드 리더' : T.kind === 'keypad' ? '키패드' : '단말기', term: T, door, group, path, points: pts, radius: T.kind ? 0.35 : 0.75, pick,
      dev: { analyzed: false, aimT: 0, offUntil: -1 }, center: () => center, hackOnlySel: true };
  });
}
