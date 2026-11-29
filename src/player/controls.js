// [MINE] 1인칭 시점·이동·앉기·점프·충돌. 미용실 저장소 src/player/controls.js(같은 충돌 방식)에서 가져와 고침:
//  · 시점 회전을 PointerLockControls 대신 직접 처리(yaw·pitch, 'YXZ' 오일러) — 해킹 모드에서 이동만 막기 위해
//  · 앉기(C, 켜고 끄기)·점프(Space)·중력·상자 위에 올라서기 추가 (11/26 본인 요청: 사물 뒤에 숨기, 나중에 점프 스테이지)
//  · 앉기 C는 땅에서만, 점프 Space는 서 있을 때만 (11/26 본인 요청)
//  · 몸의 움직임(걷기·앉기·점프·낙하)은 세상 시간 배율을 따름 (11/26 본인 요청: 해킹 모드에서는 모두 느리게). 시점 회전만 실제 시간
//
// 충돌(가로): 플레이어를 XZ 평면의 원(반지름 r)으로 보고, 각 AABB를 r만큼 부풀린 사각형과 x축 이동·z축 이동을 따로 검사
//   (한 축씩 막으면 벽을 따라 미끄러지듯 움직임). 내 발 높이 + 턱(stepUp)보다 낮은 상자, 머리보다 높은 상자는 무시.
// 충돌(세로): 발밑 원과 겹치는 상자 중 발 높이 + 턱 이하인 것의 윗면 최대값 = 땅. 머리 위 상자의 아랫면 = 천장.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { isKey, held } from '../input/keymap.js';   // 조작 키 매핑 (11/29 옵션)

const lerp = THREE.MathUtils.lerp;

export class Player {
  /** colliders: () => Box3[] (레이저처럼 켜고 꺼지는 막이 있어 함수로 받음) */
  constructor(camera, dom, colliders) {
    this.camera = camera; this.dom = dom; this.colliders = colliders;
    this.pos = new THREE.Vector3();   // 발 위치
    this.yaw = 0; this.pitch = 0;
    this.vy = 0; this.onGround = true;
    this.crouch = false; this.crouchT = 0;   // 앉기 목표 / 진행 0(섬)~1(앉음)
    this.jumpQueued = false;
    this.keys = new Set();
    this.canMove = true; this.canLook = true;
    this.moved = 0;                   // 이번 프레임 이동 속도 / 걷기 속도
    this.lookScale = 1;               // 확대 중에는 마우스 감도를 시야각에 맞춰 줄임
    this.sens = 1;                    // 옵션: 마우스 감도 배율
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (isKey(e.code, 'jump')) this.jumpQueued = true;
      if (isKey(e.code, 'crouch') && this.onGround && this.canMove) this.crouch = !this.crouch;   // 공중에서는 앉기·일어서기 안 됨
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    // 마우스 튐 막기 (11/29): ① 원시 입력으로 잠금 ② 잠금 직후 lockGraceMs 동안 버림 ③ 한 이벤트만 크게 튄 값 버림 (이유는 config.js)
    //  버린 횟수·마지막 값은 F3 성능 표시에 (튐이 실제로 몇 번 일어나는지 노트북에서 확인)
    this.mg = { ema: 0, until: 0, dropped: 0, last: 0, raw: null };
    document.addEventListener('pointerlockchange', () => { if (this.locked) { this.mg.until = performance.now() + CONFIG.player.lockGraceMs; this.mg.ema = 0; } });
    addEventListener('mousemove', (e) => {
      if (!this.locked || !this.canLook) return;
      const g = this.mg, P = CONFIG.player;
      if (performance.now() < g.until) return;
      const m = Math.hypot(e.movementX, e.movementY);
      if (m > P.spikeAbs && m > P.spikeRatio * (g.ema + 8)) { g.dropped++; g.last = m; return; }
      g.ema = g.ema * 0.6 + m * 0.4;
      const k = P.mouse * this.lookScale * this.sens;   // sens = 옵션의 마우스 감도 배율
      this.yaw -= e.movementX * k;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * k, -1.3, 1.3);
    });
  }
  get locked() { return document.pointerLockElement === this.dom; }
  /** 마우스 잠금: 원시 입력(unadjustedMovement)을 먼저 시도, 지원하지 않으면(NotSupportedError) 보통 잠금 */
  lock() {
    const plain = () => { this.mg.raw = false; this.dom.requestPointerLock?.()?.catch?.(() => {}); };
    if (!CONFIG.player.rawMouse || this.mg.raw === false) { plain(); return; }
    let p;
    try { p = this.dom.requestPointerLock?.({ unadjustedMovement: true }); } catch { plain(); return; }
    if (p?.then) p.then(() => { this.mg.raw = true; }, (err) => { if (err?.name === 'NotSupportedError') plain(); });
    else this.mg.raw = null;   // 옛 브라우저: 약속(Promise)을 돌려주지 않음 — 옵션이 무시되었을 수 있음
  }

  place(x, z, yaw, pitch = 0) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.pitch = pitch;
    this.vy = 0; this.onGround = true; this.crouch = false; this.crouchT = 0; this.jumpQueued = false;
    this.sync();
  }
  /** 앞 방향 (XZ 평면): yaw 0이면 −z */
  forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get height() { const P = CONFIG.player; return lerp(P.height, P.crouchHeight, this.crouchT); }
  get eye() { const P = CONFIG.player; return lerp(P.eye, P.crouchEye, this.crouchT); }
  /** 발각 표본점 높이: 선 자세 [0.3, 0.8, 1.3]을 지금 키에 맞춰 줄임 (앉으면 낮은 엄폐물 뒤에 다 숨음) */
  sampleHeights() { const k = this.height / CONFIG.player.height; return CONFIG.detect.sampleHeights.map(h => h * k); }

  /** 발밑 원(x, z, 반지름 r)과 XZ로 겹치는 상자 */
  *overlapping(x, z) {
    const r = CONFIG.player.radius;
    for (const b of this.colliders()) if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) yield b;
  }
  blocked(x, z, y = this.pos.y) {
    const top = y + this.height;
    for (const b of this.overlapping(x, z)) if (b.max.y > y + CONFIG.player.stepUp && b.min.y < top) return true;
    return false;
  }
  groundAt(x, z, y) {
    let g = -Infinity;
    for (const b of this.overlapping(x, z)) if (b.max.y <= y + CONFIG.player.stepUp + 1e-3 && b.max.y > g) g = b.max.y;
    return g;
  }
  /** y에서 y + h 사이에 머리를 막는 상자가 있는가 (일어서기·점프 천장) */
  ceilingBetween(x, z, y0, y1) {
    let c = Infinity;
    for (const b of this.overlapping(x, z)) if (b.min.y >= y0 - 1e-3 && b.min.y < y1) c = Math.min(c, b.min.y);
    return c;
  }

  /** dt = 실제 시간, timeScale = 세상 시간 배율(해킹 모드 0.1): 몸의 움직임은 모두 wdt = dt × 배율로 계산 */
  update(dt, timeScale = 1) {
    const P = CONFIG.player, k = this.keys, wdt = dt * timeScale;
    this.moved = 0;
    // 앉기: 일어서려는데 머리 위가 막혀 있으면 앉은 채로
    let wantCrouch = this.crouch;
    if (!wantCrouch && this.crouchT > 0 && this.ceilingBetween(this.pos.x, this.pos.z, this.pos.y + P.crouchHeight, this.pos.y + P.height) < Infinity) wantCrouch = true;
    this.crouchT = THREE.MathUtils.clamp(this.crouchT + (wantCrouch ? 1 : -1) * wdt / P.crouchTime, 0, 1);

    // 가로 이동
    if (this.canMove) {
      const fwd = (held(k, 'forward') ? 1 : 0) - (held(k, 'back') ? 1 : 0), side = (held(k, 'right') ? 1 : 0) - (held(k, 'left') ? 1 : 0);
      if (fwd || side) {
        let sp = held(k, 'run') ? P.run : P.walk;
        sp *= lerp(1, P.crouchSpeed, this.crouchT);
        const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
        const m = f.multiplyScalar(fwd).add(r.multiplyScalar(side)).normalize().multiplyScalar(sp * wdt);
        const x0 = this.pos.x, z0 = this.pos.z;
        if (!this.blocked(this.pos.x + m.x, this.pos.z)) this.pos.x += m.x;
        if (!this.blocked(this.pos.x, this.pos.z + m.z)) this.pos.z += m.z;
        this.moved = Math.hypot(this.pos.x - x0, this.pos.z - z0) / Math.max(dt, 1e-4) / P.walk;
      }
      if (this.jumpQueued && this.onGround && !this.crouch) { this.vy = P.jump; this.onGround = false; }   // 앉은 상태에서는 점프 안 됨
    }
    this.jumpQueued = false;

    // 세로: 중력 → 땅에 닿으면 멈춤, 머리가 천장에 닿으면 위로 속도 0
    // 세상 시간으로 적분: 해킹 모드에서는 공중에 뜬 몸도 느리게 오르내림 (속도는 그대로 두고 흐르는 시간만 줄임)
    const ground = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
    this.vy -= P.gravity * wdt;
    let y = this.pos.y + this.vy * wdt;
    if (this.vy > 0) {
      const c = this.ceilingBetween(this.pos.x, this.pos.z, this.pos.y + this.height, y + this.height);
      if (c < Infinity) { y = c - this.height; this.vy = 0; }
    }
    if (y <= ground) { y = ground; this.vy = 0; this.onGround = true; } else this.onGround = false;
    this.pos.y = y;
    this.sync();
  }
  sync() {
    this.camera.position.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
