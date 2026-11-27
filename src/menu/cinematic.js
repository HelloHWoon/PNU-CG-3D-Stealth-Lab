// [MINE] 메뉴 뒤 연출 (11/27 본인 요청): 메뉴 방(level/stages/menu.js MENU_ROOM)을 세 컷으로 계속 돌려 보여 준다.
//  컷마다 7초. 끝의 1.5초는 해킹 모드 화면 → 해킹 화면이 가득 찬 상태에서 다음 컷으로 바뀌고, 새 컷은 해킹 화면에서 일반 화면으로 돌아오며 시작
//   (= '해킹 모드로 바뀌었다가 돌아오면서 다음 컷'. 컷이 바뀌는 순간이 해킹 화면 뒤에 숨는다)
//  · 컷 1: 사람 눈높이에서 아주 천천히 옆으로 이동 (Catmull-Rom 곡선 위 등속 약 0.14 m/s, 보는 점도 곡선으로)
//  · 컷 2: 감시 카메라 CAM-M1 시점 그대로 — 카메라 자신의 좌우 회전(36초 주기)이 곧 화면 움직임. 시야각만 아주 천천히 좁힘(70 → 67°)
//  · 컷 3: 삼각대에 놓은 카메라처럼 거의 고정된 자리에서 지나가는 드론을 고개만 돌려 따라감 (11/27 수정)
//    자리 = 컷 동안 드론이 지나갈 길의 중간점에서 바깥쪽(벽 쪽) 2.3 m · 진행 반대쪽 1 m 뒤 · 0.5 m 위 → 드론이 다가와 앞을 지나 멀어짐
//    보는 점 = 드론 위치를 지수 보간으로 늦게 따라감 → 드론이 화면 가운데에 못 박히지 않고 진행 방향으로 살짝 앞서 나감
// 해킹 모드에 들어가면 세상 시간도 게임과 같이 느려지고(0.1배), 메뉴 방 장치는 '분석됨'으로 둬서 감시 범위·순찰 경로가 보인다
//  → 메뉴만 봐도 'Tab 해킹 모드 = 시간이 느려지고 감시 범위가 보이는 화면'이라는 것을 먼저 보여 줌 (결정 M1)
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export const SHOT = 7.0;            // 컷 길이 (실제 초)
const HACK_IN = 5.2, HACK_FULL = 5.5, HACK_OUT = 0.4;   // 5.2초부터 0.3초 동안 해킹 화면으로 → 5.5~7.0초(1.5초) 가득 / 새 컷 처음 0.4초 동안 돌아옴
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 컷 1 경로: 앞벽 가까이에서 왼쪽으로 약 1.0 m (7초 → 초속 약 0.14 m, 11/27 본인 요청으로 1.8 m → 1.0 m)
const PATH1 = new THREE.CatmullRomCurve3([V(1.8, 1.56, 4.85), V(1.45, 1.59, 4.7), V(1.1, 1.61, 4.6), V(0.8, 1.63, 4.55)]);
const LOOK1 = new THREE.CatmullRomCurve3([V(0.5, 1.0, -0.9), V(-0.1, 1.06, -1.5), V(-0.7, 1.12, -2.1)]);

export class MenuCinematic {
  constructor(cam) {
    this.cam = cam;                 // 컷 1·3에 쓰는 카메라 (1인칭 손 장치 레이어는 켜지 않음)
    this.t = 0; this.shot = 0; this.fresh = true;
    this.look = new THREE.Vector3();     // 컷 3: 늦게 따라가는 보는 점
    this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3();
  }
  reset(shot = 0) { this.t = 0; this.shot = shot; this.fresh = true; }

  /** dt = 실제 시간. devices = 메뉴 방 장치. 반환: 이번 프레임에 그릴 카메라와 화면 값 */
  update(dt, devices, bounds) {
    this.t += dt;
    if (this.t >= SHOT) { this.t -= SHOT; this.shot = (this.shot + 1) % 3; this.fresh = true; }
    const t = this.t, u = t / SHOT;
    const hack = Math.max(1 - ss(0, HACK_OUT, t), ss(HACK_IN, HACK_FULL, t));
    // 게임의 Tab과 같은 효과: 들어갈 때 파동이 퍼지고(실제 시간 × 40 m/s), 바뀌는 순간 글리치 한 번
    const wave = t >= HACK_IN ? (t - HACK_IN) * CONFIG.hack.waveSpeed : 0;
    const burst = t >= HACK_IN ? Math.max(0, 1 - (t - HACK_IN) * 2.5) : Math.max(0, 1 - t * 2.5);
    const timeScale = THREE.MathUtils.lerp(1, CONFIG.time.hackScale, hack);

    const cctv = devices.spotCams[0], drone = devices.drones[0];
    for (const tg of devices.targets()) { tg.sel = false; tg.avail = 1; }
    let cam = this.cam, isCCTV = false, fov = 55;

    if (this.shot === 0) {
      cam.position.copy(PATH1.getPointAt(u));
      cam.lookAt(LOOK1.getPointAt(u));
    } else if (this.shot === 1 && cctv) {
      cam = cctv.view; isCCTV = true;
      fov = THREE.MathUtils.lerp(70, 67, ss(0, 1, u));       // 아주 느린 확대
      this.select(devices, cctv);
    } else if (drone) {
      fov = 40;
      if (this.fresh) this.placeTripod(devices, drone, bounds);
      cam.position.copy(this.tripod);
      cam.position.y += Math.sin(u * Math.PI) * 0.05;           // 완전히 멈춘 화면처럼 보이지 않게 7초 동안 5 cm만 천천히 오르내림
      // 드론을 늦게 따라감 (시간 상수 약 0.45초) — 드론 초속 0.9 m · 거리 약 2.5 m면 화면 가운데에서 약 9° 앞서 감
      if (this.fresh) this.look.copy(drone.g.position); else this.look.lerp(drone.g.position, 1 - Math.exp(-dt * 2.2));
      cam.lookAt(this.look);
      this.select(devices, drone);
    }
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    this.fresh = false;
    return { cam, cctv: isCCTV, hatchOwn: isCCTV ? 0 : -2, hack, wave, burst, timeScale, origin: cam.position, shot: this.shot, t };
  }
  /** 컷 3 카메라 자리: 이번 컷 동안 드론이 갈 거리의 중간점 기준 (세상 시간이 끝에 느려지므로 약 5 m 중 절반) */
  placeTripod(devices, drone, bounds) {
    const ahead = drone.def.speed * 2.8;
    const mid = devices.pathPoint(drone, drone.s + ahead);
    const tan = devices.pathPoint(drone, drone.s + ahead + 0.5).sub(mid); tan.y = 0; tan.normalize();
    const out = this.tmp2.set(mid.x, 0, mid.z); if (out.lengthSq() < 1e-4) out.set(0, 0, 1); out.normalize();
    this.tripod = mid.clone().addScaledVector(out, 2.3).addScaledVector(tan, -1.0);
    this.tripod.y = drone.def.y + 0.5;
    if (bounds) {   // 벽 안쪽 0.5 m 안에 둠
      this.tripod.x = THREE.MathUtils.clamp(this.tripod.x, bounds.x[0] + 0.5, bounds.x[1] - 0.5);
      this.tripod.z = THREE.MathUtils.clamp(this.tripod.z, bounds.z[0] + 0.5, bounds.z[1] - 0.5);
    }
  }
  /** 이 컷의 주인공 장치를 해킹 모드에서 '고른 대상'처럼 밝게 */
  select(devices, dev) { for (const tg of devices.targets()) if (tg.dev === dev) tg.sel = true; }
}
