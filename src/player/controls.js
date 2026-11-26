// [MINE] 1인칭 시점·이동·충돌. 미용실 저장소 src/player/controls.js(같은 충돌 방식)에서 가져와 고침:
//  · 시점 회전을 PointerLockControls 대신 직접 처리(yaw·pitch, 'YXZ' 오일러) — 해킹 모드에서 시점·이동을 따로 막기 위해
//  · 앉기 제거, 이동한 비율(moved)을 돌려줌(시간 규칙에 사용)
// 충돌: 플레이어를 XZ 평면의 원(반지름 r)으로 보고, 각 AABB를 r만큼 부풀린 사각형과 x축 이동·z축 이동을 따로 검사
//       (한 축씩 막으면 벽을 따라 미끄러지듯 움직임).
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class Player {
  /** colliders: () => Box3[] (레이저처럼 켜고 꺼지는 막이 있어 함수로 받음) */
  constructor(camera, dom, colliders) {
    this.camera = camera; this.dom = dom; this.colliders = colliders;
    this.pos = new THREE.Vector3();   // 발 위치
    this.yaw = 0; this.pitch = 0;
    this.keys = new Set();
    this.canMove = true; this.canLook = true;
    this.moved = 0;                   // 이번 프레임 이동 속도 / 걷기 속도 (0~1.6)
    this.lookKick = 0;                // 최근 시점 회전량 (시간 규칙용, 0~1)
    addEventListener('keydown', (e) => { if (!e.repeat) this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (!this.locked || !this.canLook) return;
      const k = CONFIG.player.mouse;
      this.yaw -= e.movementX * k;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * k, -1.3, 1.3);
      this.lookKick = Math.min(1, this.lookKick + Math.hypot(e.movementX, e.movementY) * 0.004);
    });
  }
  get locked() { return document.pointerLockElement === this.dom; }
  lock() { this.dom.requestPointerLock?.()?.catch?.(() => {}); }

  place(x, z, yaw, pitch = 0) { this.pos.set(x, 0, z); this.yaw = yaw; this.pitch = pitch; this.sync(); }
  /** 앞 방향 (XZ 평면): yaw 0이면 −z */
  forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  blocked(x, z) {
    const r = CONFIG.player.radius;
    for (const b of this.colliders()) {
      if (b.max.y < this.pos.y + 0.25 || b.min.y > this.pos.y + 1.5) continue;   // 발목보다 낮은 것·머리 위 것은 무시
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) return true;
    }
    return false;
  }

  update(dt) {
    this.lookKick = Math.max(0, this.lookKick - dt * 4);
    this.moved = 0;
    if (this.canMove) {
      const k = this.keys;
      const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0), side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      if (fwd || side) {
        const sp = k.has('ShiftLeft') || k.has('ShiftRight') ? CONFIG.player.run : CONFIG.player.walk;
        const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
        const m = f.multiplyScalar(fwd).add(r.multiplyScalar(side)).normalize().multiplyScalar(sp * dt);
        const x0 = this.pos.x, z0 = this.pos.z;
        if (!this.blocked(this.pos.x + m.x, this.pos.z)) this.pos.x += m.x;
        if (!this.blocked(this.pos.x, this.pos.z + m.z)) this.pos.z += m.z;
        this.moved = Math.hypot(this.pos.x - x0, this.pos.z - z0) / Math.max(dt, 1e-4) / CONFIG.player.walk;
      }
    }
    this.sync();
  }
  sync() {
    this.camera.position.set(this.pos.x, this.pos.y + CONFIG.player.eye, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
