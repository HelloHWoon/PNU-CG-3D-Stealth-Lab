// [MINE] 출구 엘리베이터 칸 (11/27 본인 요청): 바닥·좌우·뒤 벽·천장으로 된 흰 칸(앞이 트임). 승강로 안에서 위로 움직임.
//  움직이는 물체라 방 메시(정적)와 따로 그리고, 외곽선용 상자 경계는 넣지 않음(구운 경계가 움직이면 어긋나므로)
//  올라가는 연출 시간표는 game/test.js (칸에 들어섬 → 문 닫힘 → 올라감 → 어두워짐 → 통과 화면)
import * as THREE from 'three';
import { MAT } from '../render/mat.js';

export class Elevator {
  constructor(scene, room, mk) {
    this.spec = room.elevator; this.group = null; this.y = 0;
    if (!this.spec) return;
    const { cx, zc, sx, hd, h } = this.spec, g = new THREE.Group();
    const part = (c, hs) => { const m = mk(new THREE.BoxGeometry(hs[0] * 2, hs[1] * 2, hs[2] * 2), MAT.WHITE); m.position.set(c[0], c[1], c[2]); g.add(m); };
    part([cx, 0.01, zc], [sx, 0.01, hd]);                       // 바닥 (방 바닥보다 2 cm 위 — 겹쳐 깜빡이지 않게)
    part([cx - sx + 0.03, h / 2, zc], [0.03, h / 2, hd]);       // 왼쪽 벽
    part([cx + sx - 0.03, h / 2, zc], [0.03, h / 2, hd]);       // 오른쪽 벽
    part([cx, h / 2, zc - hd + 0.03], [sx, h / 2, 0.03]);       // 뒤 벽
    part([cx, h + 0.03, zc], [sx, 0.03, hd]);                   // 천장
    const strip = mk(new THREE.BoxGeometry(sx * 1.2, 0.01, 0.05), MAT.CYAN); strip.position.set(cx, h - 0.005, zc); g.add(strip);   // 천장 청록 줄 (시뮬레이션 장치)
    scene.add(g); this.group = g;
  }
  get active() { return !!this.group; }
  meshes() { return this.group ? this.group.children : []; }
  dispose(scene) { if (this.group) { scene.remove(this.group); this.group.traverse(m => m.geometry?.dispose()); } }
  setY(y) { this.y = y; if (this.group) { this.group.position.y = y; this.group.updateMatrixWorld(); } }
  reset() { this.setY(0); }
}
