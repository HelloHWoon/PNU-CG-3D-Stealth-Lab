// [MINE] 스테이지 설계 검증 도구 (node로 실행, 브라우저·GPU 불필요) — 11/27 1스테이지 설계에 쓴 것을 일반화
// 게임과 '같은 코드'(level/build.js, stealth/devices.js, stealth/detect.js)로 장치를 세상 시간에 따라 움직이며
//  ① 바닥 격자 칸마다 서기·앉기 자세에서 감시 장치에 보이는 시간 비율
//  ② '한 순간도 보이지 않고' 시작 → 단말기(데이터 순서대로) → 출구까지 가는 길이 있는지 (해킹 없이, 앉아 걷기 속도)
// 를 계산한다. ②는 시간 확장 BFS: 상태 = (칸, 시각), 이웃 칸으로 이동 또는 제자리 대기.
// 문: 단말기를 쓰기 전에는 그 문이 닫혀 있음(충돌 + 빛을 막음) — 게임 규칙(level/doors.js)과 같게 단계마다 상자 목록을 바꿈.
// 실행: node tools/analyze-stage.mjs ["STAGE 1"] [출력.json] [끈 장치 이름,쉼표로]
//   (끈 장치 = 해킹으로 계속 꺼 둔다고 가정한 근사. 1스테이지는 해킹 차단이라 비워 둠)
// 한계: 칸 0.3 m · 시간 0.25초 근사, 플레이어가 기다리는 타이밍을 정확히 맞춘다고 가정 → 실제 사람은 이보다 2~3배 걸릴 수 있음
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { CAMPAIGN, findStage } from '../src/level/stages.js';
import { buildRoom } from '../src/level/build.js';
import { Devices } from '../src/stealth/devices.js';
import { exposureEach } from '../src/stealth/detect.js';

/**
 * 분석 함수 (다른 스크립트에서 불러 배치 후보를 빠르게 비교할 때도 씀).
 * opts.offNames = 계속 꺼 둘 장치 이름, opts.maxLegs = 앞에서부터 몇 구간만 찾을지(빠른 비교용)
 * 반환: { result(저장용), summary(한 줄) }
 */
export function analyzeStage(def, { offNames = [], maxLegs = Infinity } = {}) {
  const room = buildRoom(def);
  const devices = new Devices(new THREE.Scene(), room, (g) => new THREE.Mesh(g));
  devices.zone = room.zones?.start ?? null;   // 구역이 있는 방은 시작 구역 장치만 (1스테이지: 튜토리얼 시범 카메라 CAM-0은 'tut' 구역이라 빠짐)
  const P = CONFIG.player, D = CONFIG.detect;
  const CELL = 0.3, DT = 0.25, T = 150;
  const xs = def.bounds.x, zs = def.bounds.z;
  const nx = Math.round((xs[1] - xs[0]) / CELL), nz = Math.round((zs[1] - zs[0]) / CELL), N = nx * nz;
  const cx = (i) => xs[0] + (i + 0.5) * CELL, cz = (j) => zs[0] + (j + 0.5) * CELL;
  const steps = Math.round(T / DT);
  const H = { stand: D.sampleHeights, crouch: D.sampleHeights.map(h => h * P.crouchHeight / P.height) };

  // 단계: 단말기를 데이터 순서대로 하나씩 씀. 단계 k = 단말기 k개를 쓴 뒤 (열린 문 = 앞 k개 단말기의 문)
  const terms = room.terminals.filter(t => t.opens);
  const phases = terms.map((_, k) => terms.slice(0, k).map(t => t.opens)).concat([terms.map(t => t.opens)]);
  // 빛을 막는 상자 / 몸을 막는 상자. 레이저 문은 몸은 막지만 빛은 통과(가는 선) — 게임의 lightColliders()·colliders()와 같음
  const boxesFor = (opened) => [...room.colliders, ...room.doors.filter(d => !opened.includes(d.id) && d.kind !== 'laser').map(d => d.gateBox)];
  const collideFor = (opened) => [...room.colliders, ...room.doors.filter(d => !opened.includes(d.id)).map(d => d.gateBox)];

  function freeCells(boxes) {
    const free = new Uint8Array(N);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = cx(i), z = cz(j); let ok = true;
      for (const b of boxes) if (x > b.min.x - P.radius && x < b.max.x + P.radius && z > b.min.z - P.radius && z < b.max.z + P.radius && b.max.y > P.stepUp && b.min.y < P.crouchHeight) { ok = false; break; }
      free[j * nx + i] = ok ? 1 : 0;
    }
    return free;
  }
  /** 단계 하나: 시각마다 앉은 자세로 보이는 칸 (BFS용) + 시간 비율 */
  function simulate(opened) {
    const lightBoxes = boxesFor(opened), free = freeCells(collideFor(opened));
    const seen = { stand: new Float32Array(N), crouch: new Float32Array(N) }, seenAt = [];
    devices.reset();
    for (const c of devices.cams) if (offNames.includes(c.def.name)) c.offUntil = Infinity;
    for (const d of devices.drones) if (offNames.includes(d.def.name)) d.offUntil = Infinity;
    const foot = new THREE.Vector3();
    for (let s = 0; s < steps; s++) {
      const w = s * DT; devices.update(w, s === 0 ? 0 : DT);
      const L = devices.lights(w).filter(l => l.on);
      const now = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        if (!free[k]) continue;
        foot.set(cx(k % nx), 0, cz(Math.floor(k / nx)));
        if (exposureEach(L, foot, lightBoxes, H.stand).some(a => a > D.minSeen)) seen.stand[k] += 1 / steps;
        if (exposureEach(L, foot, lightBoxes, H.crouch).some(a => a > D.minSeen)) { seen.crouch[k] += 1 / steps; now[k] = 1; }
      }
      seenAt.push(now);
    }
    return { free, seen, seenAt };
  }

  const reach = Math.max(1, Math.floor(P.walk * P.crouchSpeed * DT / CELL + 1e-6));
  const toCell = (x, z) => Math.floor((z - zs[0]) / CELL) * nx + Math.floor((x - xs[0]) / CELL);
  const dist2 = (k, p) => Math.hypot(cx(k % nx) - p.x, cz(Math.floor(k / nx)) - p.z);
  /** 시간 확장 BFS (길 복원). 반환 { step, cell, path } 또는 null */
  function search(sim, startCell, goal, startStep) {
    const { free, seenAt } = sim;
    if (!free[startCell] || seenAt[startStep][startCell]) return null;
    let frontier = [startCell]; const parent = new Map();
    for (let s = startStep; s < steps - 1 && frontier.length; s++) {
      const next = [];
      for (const k of frontier) {
        if (goal(k)) { const path = []; let key = s * N + k; while (key != null) { path.push(key % N); key = parent.get(key); } return { step: s, cell: k, path: path.reverse() }; }
        const i = k % nx, j = Math.floor(k / nx);
        for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz || Math.hypot(di, dj) > reach + 0.01) continue;
          const n = jj * nx + ii; if (!free[n] || seenAt[s + 1][n]) continue;
          const key = (s + 1) * N + n; if (parent.has(key)) continue; parent.set(key, s * N + k); next.push(n);
        }
      }
      frontier = next;
    }
    return null;
  }

  const t0 = Date.now();
  const sims = [];   // 단계별 시뮬레이션은 필요할 때 (빠른 비교에서 뒤 단계를 건너뜀)
  const legs = []; let cell = toCell(def.start.x, def.start.z), step = 0;
  for (let k = 0; k < phases.length && k < maxLegs; k++) {
    const sim = (sims[k] = simulate(phases[k])), tm = terms[k];
    // 목표: 단말기 [E] 거리 안(여유 0.4 m) / 마지막 단계는 출구 판정 상자 안 (복도는 방 격자 밖이라 문 바로 앞 칸으로)
    const ex = room.exit.box;
    const goal = tm ? (c) => dist2(c, tm.pos) <= tm.range - 0.4
      : (c) => { const x = cx(c % nx), z = cz(Math.floor(c / nx)); return z < zs[0] + 0.6 && x > ex.min.x + 0.5 && x < ex.max.x - 0.5; };
    const r = search(sim, cell, goal, step);
    legs.push(r && { to: tm ? tm.name : '출구', t: r.step * DT, path: r.path.map(c => [+cx(c % nx).toFixed(2), +cz(Math.floor(c / nx)).toFixed(2)]) });
    if (!r) break;
    cell = r.cell; step = r.step;
  }
  const pct = (a, free) => (100 * a.filter((v, k) => free[k] && v >= 0.999).length / free.reduce((p, q) => p + q, 0)).toFixed(0);
  const s0 = sims[0];
    const result = ({
    id: def.id, title: def.title, off: offNames, cell: CELL, nx, nz, x0: xs[0], z0: zs[0], seconds: T,
    free: Array.from(s0.free), stand: Array.from(s0.seen.stand, v => +v.toFixed(3)), crouch: Array.from(s0.seen.crouch, v => +v.toFixed(3)),
    phases: sims.map((s, k) => ({ opened: phases[k], stand: Array.from(s.seen.stand, v => +v.toFixed(3)), crouch: Array.from(s.seen.crouch, v => +v.toFixed(3)) })),
    legs, ms: Date.now() - t0,
  });
  const summary = { id: def.id, off: offNames, cells: N, alwaysSeenStand: pct(s0.seen.stand, s0.free) + '%', alwaysSeenCrouch: pct(s0.seen.crouch, s0.free) + '%',
    noHackRoute: legs.map(l => l ? `${l.to} ${l.t}s` : '없음'), ms: Date.now() - t0 };
  return { result, summary };
}

// 명령줄 실행
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const def = process.argv[2] ? findStage(process.argv[2]) : CAMPAIGN[0];
  if (!def) { console.error(`스테이지 없음: ${process.argv[2]}`); process.exit(1); }
  const out = process.argv[3] ?? `${def.id.replace(/\s+/g, '_')}.json`;
  const { result, summary } = analyzeStage(def, { offNames: (process.argv[4] ?? '').split(',').filter(Boolean) });
  writeFileSync(out, JSON.stringify(result));
  console.log(JSON.stringify(summary));
}
