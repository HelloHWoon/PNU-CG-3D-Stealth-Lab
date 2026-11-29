// [MINE] 발각 연출: 시험 로봇이 '거꾸로 해킹당해' 쓰러지는 장면을 1인칭 카메라만으로 (설계 기록 132·133번, 11/26 본인 승인)
// 몸 모델·관절 애니메이션 없이 카메라 변환과 후처리만 쓴다. 전체 약 2.3초, 0.5초 뒤부터 아무 키나 누르면 건너뜀.
//
//  A  0.00~0.40  나를 발견한 장치 쪽으로 시선이 끌려감(ease-out) + 살짝 확대 → '어느 장치에 들켰는지'(성공 기준 3)
//  B  0.40~1.00  신호 손상: 붉게 물듦 + 세로 찢김·블록 깨짐(해킹 모드의 '가로' 글리치와 구분) + 흔들림이 커짐, 조작 불가
//  C  1.00~1.70  쓰러짐: 발(피벗)을 축으로 몸 전체가 막대처럼 넘어짐 θ'' = (3g / 2L)·sinθ, 바닥에서 한 번 튕기고 멈춤
//  D  1.85~2.30  바닥에 기운 채 '전원 차단'(화면이 가운데 가로선으로 오므라들며 꺼짐) → 시험실 재시작
//
// 카메라 = 피벗 변환: 위치 = 피벗 + R_fall(θ)·(0, 눈높이, 0), 방향 = R_fall(θ) · R_view(yaw, pitch, 흔들림)
//   R_fall의 축 = 위(+y) × 넘어지는 방향 → 위쪽 벡터가 넘어지는 방향으로 θ만큼 기움 (로드리게스 회전)
//   이것이 T·R·T⁻¹(피벗을 원점으로 옮김 → 회전 → 되돌림)과 같은 계산 (W08 회전·계층 변환)
// 흔들림: 주파수가 서로 나누어떨어지지 않는 사인 3개의 합(매끄러운 잡음) × 충격값²
//   ([REF] 충격값(trauma)² 방식: Squirrel Eiserloh, "Math for Game Programmers: Juicing Your Cameras With Math", GDC 2016 — 생각만 참고, 코드 없음)
// 넘어지는 방향: 오른쪽 → 왼쪽 → 뒤 → 앞 순서로, 그 방향에 상자가 없는 쪽(광선–상자 교차). 모두 막혀 있으면 조금만 기울며 주저앉음.
import * as THREE from 'three';
import { segmentHitsBox } from '../stealth/detect.js';

const UP = new THREE.Vector3(0, 1, 0);
const ease3 = (u) => 1 - Math.pow(1 - THREE.MathUtils.clamp(u, 0, 1), 3);
const ramp = (t, a, b) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 매끄러운 잡음: 주파수가 서로 배수가 아닌 사인의 합 (−1..1 근처)
const wobble = (t, k) => Math.sin(t * 23.1 + k * 1.7) * 0.5 + Math.sin(t * 37.7 + k * 4.1) * 0.3 + Math.sin(t * 61.3 + k * 2.3) * 0.2;

export const DEATH = { look: 0.4, fallAt: 1.0, offAt: 1.85, end: 2.3, skipAfter: 0.5, fov: 58, floorEye: 0.12 };

export class DeathSequence {
  /** player: Player, killerPos: 나를 발견한 장치 위치, boxes: 충돌 상자 목록, fov0: 지금 시야각 */
  constructor(player, killerPos, boxes, fov0) {
    const cam = player.camera;
    this.t = 0; this.done = false;
    this.fov0 = fov0; this.fov = fov0;
    this.yaw0 = player.yaw; this.pitch0 = player.pitch;
    const eye = cam.position.clone(), k = killerPos.clone().sub(eye);
    this.dyaw = wrap(Math.atan2(-k.x, -k.z) - this.yaw0);
    this.pitch1 = THREE.MathUtils.clamp(Math.atan2(k.y, Math.hypot(k.x, k.z)), -1.0, 1.0);
    // 피벗 = 발밑 땅 (공중에서 들켰으면 그 아래 바닥)
    const g = player.groundAt(player.pos.x, player.pos.z, player.pos.y);
    this.pivot = new THREE.Vector3(player.pos.x, Number.isFinite(g) ? g : 0, player.pos.z);
    // 공중(점프 중)에서 들켰으면 (11/29 본인: 공중에 멈춘 채 쓰러졌음) 먼저 중력으로 땅까지 떨어짐 — 막대 길이는 선 키(발 → 눈)
    this.H = eye.y - player.pos.y;                                   // 발에서 눈까지 (막대 길이 L)
    this.air = Math.max(0, player.pos.y - this.pivot.y); this.avy = player.vy;   // 땅 위 높이·세로 속도 (실제 시간으로 떨어짐)
    // 넘어질 방향: 시선 기준 오른쪽 → 왼쪽 → 뒤 → 앞 중 막히지 않은 쪽
    const yaw1 = this.yaw0 + this.dyaw, f = new THREE.Vector3(-Math.sin(yaw1), 0, -Math.cos(yaw1)), r = new THREE.Vector3(-f.z, 0, f.x);
    const reach = Math.max(0.6, this.H) + 0.25, free = (d) => [0.35, 0.9].every(h => {
      const a = this.pivot.clone().add(new THREE.Vector3(0, h, 0)), b = a.clone().addScaledVector(d, reach);
      return !boxes.some(bx => segmentHitsBox(a, b, bx, 0.02));
    });
    this.dir = [r, r.clone().negate(), f.clone().negate(), f].find(free) ?? null;
    this.slump = !this.dir;                                          // 사방이 막힘 → 주저앉기
    if (!this.dir) this.dir = r;
    this.axis = new THREE.Vector3().crossVectors(UP, this.dir).normalize();
    this.thMax = this.slump ? 0.35 : Math.acos(THREE.MathUtils.clamp(DEATH.floorEye / this.H, 0, 1));
    this.th = 0; this.om = 1.0; this.bounces = 0;   // 똑바로 선 채(θ = 0) 살짝 밀려 넘어지기 시작 → 서 있는 키 1.35 m에서 약 0.7초에 바닥
    this.qFall = new THREE.Quaternion(); this.qView = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.fx = { red: 0, tear: 0, off: 0 };
    this.hand = 0;                                                   // 손에 든 장치가 떨어지는 정도 0..1
  }

  skip() { if (this.t > DEATH.skipAfter) this.done = true; }

  /** dt = 실제 시간. 카메라를 직접 놓는다 */
  update(dt, cam) {
    const D = DEATH, t = (this.t += dt);
    if (this.air > 0) { this.avy -= 14 * dt; this.air = Math.max(0, this.air + this.avy * dt); }   // 중력 = CONFIG.player.gravity
    // A: 시선이 장치 쪽으로
    const a = ease3(t / D.look);
    let yaw = this.yaw0 + this.dyaw * a, pitch = THREE.MathUtils.lerp(this.pitch0, this.pitch1, a);
    // 쓰러지는 동안 고개는 힘이 빠져 수평 근처로 → 바닥에 누우면 바닥과 벽이 옆으로 누운 채 보임('쓰러졌다'가 읽힘)
    pitch = THREE.MathUtils.lerp(pitch, -0.05, ease3(ramp(t, D.fallAt, D.fallAt + 0.6)));
    this.fov = THREE.MathUtils.lerp(this.fov0, D.fov, a);
    // 흔들림: 충격값이 B에서 0 → 1, C에서 0.25로, D에서 0
    const trauma = t < D.look ? 0.15 * a : t < D.fallAt ? 0.15 + 0.85 * ramp(t, D.look, D.fallAt) : THREE.MathUtils.lerp(1, 0.25, ramp(t, D.fallAt, D.fallAt + 0.5)) * (1 - ramp(t, D.offAt, D.offAt + 0.2));
    const s = trauma * trauma;
    yaw += 0.05 * s * wobble(t, 0); pitch += 0.04 * s * wobble(t, 1);
    const roll = 0.08 * s * wobble(t, 2);
    // C: 쓰러짐 — 넘어지는 막대(질량이 고른 막대, 끝점 고정): θ'' = (3g / 2L) sinθ. 바닥(θmax)에 닿으면 한 번 튕김
    if (t > D.fallAt && this.th < this.thMax + 1e-4) {
      const sub = 4, h = dt / sub;
      for (let i = 0; i < sub; i++) {
        this.om += (3 * 9.8 / (2 * this.H)) * Math.sin(this.th) * h;
        this.th += this.om * h;
        if (this.th >= this.thMax) {
          this.th = this.thMax;
          if (this.bounces < 1 && !this.slump) { this.om = -0.22 * this.om; this.bounces++; } else this.om = 0;
        }
      }
    }
    this.qFall.setFromAxisAngle(this.axis, this.th);
    this.e.set(pitch, yaw, roll); this.qView.setFromEuler(this.e);
    cam.quaternion.copy(this.qFall).multiply(this.qView);
    const drop = this.slump ? 0.55 * ease3(ramp(t, D.fallAt, D.fallAt + 0.5)) : 0;      // 주저앉기: 눈높이가 내려감
    cam.position.set(0, this.H - drop, 0).applyQuaternion(this.qFall).add(this.pivot); cam.position.y += this.air;
    cam.updateMatrixWorld();
    // 화면 효과 (합성 셰이더 DEATH 판): 빨강, 찢김, 전원 차단
    this.fx.red = 0.35 * a + 0.55 * ramp(t, D.look, D.fallAt);
    this.fx.tear = t < D.look ? 0.12 * a : t < D.fallAt ? 0.15 + 0.75 * ramp(t, D.look, D.fallAt) : THREE.MathUtils.lerp(0.9, 0.45, ramp(t, D.fallAt, D.offAt));
    this.fx.off = ramp(t, D.offAt, D.end);
    this.hand = ease3(ramp(t, D.look, D.fallAt + 0.2));
    if (t >= D.end) this.done = true;
    return this.done;
  }
  /** 몸(감시 카메라 화면·그림자에 보이는 BODY 레이어)도 같은 피벗 회전으로 쓰러뜨림 */
  bodyPose(body, yaw) {
    body.position.copy(this.pivot); body.position.y += this.air;
    body.quaternion.copy(this.qFall).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
  }
}
