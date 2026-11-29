// [MINE] 문 (11/27): 단말기로 여는 문들의 메시·상태·충돌. 감시 장치(stealth/devices.js)처럼 방마다 만들고 방을 바꿀 때 해제.
//  · laser   빨간 레이저 3줄 — 열면 바로 꺼짐, 빛을 막지 않는 가는 선이라 '닫힘'이어도 감시는 통과(충돌만)
//  · shutter 출구 셔터 — 위로 말려 올라감 / slide 미닫이 문 — 옆 벽 속으로 밀려 들어감 / elevator 엘리베이터 문 — 두 장이 좌우로 갈라짐(닫기도 됨)
//  닫혀 있는 문의 판정 상자(gate)는 플레이어 충돌과 발각 판정(광선–상자)에 함께 들어감 → 화면(문 판이 빛을 가림)과 판정이 같음.
//  여는 움직임은 세상 시간으로(해킹 모드에서는 느리게). 60 % 열리면 지나갈 수 있음.
import * as THREE from 'three';
import { MAT } from '../render/mat.js';

const OPEN_TIME = 0.8;      // 다 열리는 데 걸리는 세상 시간 (초)
const PASSABLE = 0.6;       // 이만큼 열리면 판정 상자를 뺌
const ease = (t) => t * t * (3 - 2 * t);

export class Doors {
  /** mk(geometry, mat) → 외곽선 없는 메시(레이저), mkBox(상자 데이터) → 상자 경계가 있는 메시(문 판: 해킹 모드에서 테두리) */
  constructor(scene, room, mk, mkBox) {
    this.list = room.doors.map(def => {
      let meshes, moves;
      if (def.kind === 'laser') { meshes = def.beams.map(([c, h]) => { const m = mk(new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2), MAT.RED_GLOW); m.position.set(c[0], c[1], c[2]); return m; }); moves = meshes.map(() => new THREE.Vector3()); }
      else { meshes = def.panels.map(p => mkBox([p.panel[0], p.panel[1], MAT.BLACK, 0.01])); moves = def.panels.map(p => new THREE.Vector3(...p.move)); }   // 월드 좌표로 구운 판 → 메시 위치 = 움직인 거리
      for (const m of meshes) scene.add(m);
      return { def, id: def.id, name: def.name, kind: def.kind, meshes, moves, gate: def.gateBox,
        center: def.gateBox.getCenter(new THREE.Vector3()), half: def.gateBox.getSize(new THREE.Vector3()).multiplyScalar(0.5),
        rest: meshes.map(m => m.position.clone()), t: 0, opening: false, closing: false,
        // 화면 글자: 레이저는 '해제', 판 문은 '열기'
        verb: def.kind === 'laser' ? { act: '해제', done: '해제됨', closed: '켜짐' } : { act: '열기', done: '열림', closed: '닫힘' } };
    });
    this.byId = Object.fromEntries(this.list.map(d => [d.id, d]));
  }
  dispose(scene) { for (const d of this.list) for (const m of d.meshes) { scene.remove(m); m.geometry.dispose(); } }
  meshes() { return this.list.flatMap(d => d.meshes); }

  reset() { for (const d of this.list) { d.t = 0; d.opening = false; d.closing = false; this.pose(d); } }
  /** 문 열기 시작 (이미 열리는 중이면 false) */
  open(id) {
    const d = this.byId[id]; if (!d || d.opening) return false;
    d.opening = true; d.closing = false; if (d.kind === 'laser') d.t = 1;
    this.pose(d); return true;
  }
  /** 바로 다 열린 상태로 (체크포인트에서 다시 할 때, 11/29) */
  setOpen(id) { const d = this.byId[id]; if (d) { d.opening = true; d.closing = false; d.t = 1; this.pose(d); } }
  /** 문 닫기 (엘리베이터: 칸에 들어선 뒤) */
  close(id) { const d = this.byId[id]; if (d) { d.closing = true; d.opening = false; } }
  isOpen(id) { const d = this.byId[id]; return !!d && d.t >= PASSABLE; }
  /** 닫혀 있는(아직 지나갈 수 없는) 문의 판정 상자. light = 빛 판정용이면 레이저 문은 뺌(가는 선은 빛을 막지 않음) */
  gates(light = false) { const g = []; for (const d of this.list) if (d.t < PASSABLE && !(light && d.kind === 'laser')) g.push(d.gate); return g; }
  /** dt: 세상 시간 (해킹 모드에서는 느리게). 엘리베이터가 닫힐 때는 실제 시간을 넘겨 줌 */
  update(dt) {
    for (const d of this.list) {
      if (d.opening && d.t < 1) { d.t = Math.min(1, d.t + dt / OPEN_TIME); this.pose(d); }
      else if (d.closing && d.t > 0) { d.t = Math.max(0, d.t - dt / OPEN_TIME); this.pose(d); }
    }
  }
  pose(d) {
    const k = ease(d.t);
    d.meshes.forEach((m, i) => { m.position.copy(d.rest[i]).addScaledVector(d.moves[i], k); m.visible = d.t < 1; m.updateMatrixWorld(); });
  }
}
