// [MINE] 메뉴 뒤 연출 (11/27 본인 요청): 메뉴 방(rooms.js MENU_ROOM)을 세 컷으로 계속 돌려 보여 준다.
//  컷마다 7초. 끝의 1.5초는 해킹 모드 화면 → 해킹 화면이 가득 찬 상태에서 다음 컷으로 바뀌고, 새 컷은 해킹 화면에서 일반 화면으로 돌아오며 시작
//   (= '해킹 모드로 바뀌었다가 돌아오면서 다음 컷'. 컷이 바뀌는 순간이 해킹 화면 뒤에 숨는다)
//  · 컷 1: 사람 눈높이에서 아주 천천히 옆으로 이동 (Catmull-Rom 곡선 위 등속, 보는 점도 곡선으로)
//  · 컷 2: 감시 카메라 CAM-M1 시점 그대로 — 카메라 자신의 좌우 회전이 곧 화면 움직임. 시야각만 아주 천천히 좁힘(느린 확대)
//  · 컷 3: 드론 DR-M1을 화면 가득 — 드론 바깥쪽(방 가운데 반대편)에서 따라가며 항상 드론을 봄. 위치는 지수 보간으로 부드럽게
// 해킹 모드에 들어가면 세상 시간도 게임과 같이 느려지고(0.1배), 메뉴 방 장치는 '분석됨'으로 둬서 감시 범위·순찰 경로가 보인다
//  → 메뉴만 봐도 'Tab 해킹 모드 = 시간이 느려지고 감시 범위가 보이는 화면'이라는 것을 먼저 보여 줌 (결정 M1)
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export const SHOT = 7.0;            // 컷 길이 (실제 초)
const HACK_IN = 5.2, HACK_FULL = 5.5, HACK_OUT = 0.4;   // 5.2초부터 0.3초 동안 해킹 화면으로 → 5.5~7.0초(1.5초) 가득 / 새 컷 처음 0.4초 동안 돌아옴
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 컷 1 경로: 앞벽 가까이에서 왼쪽으로 약 1.8 m (7초 → 초속 약 0.26 m)
const PATH1 = new THREE.CatmullRomCurve3([V(2.1, 1.55, 4.9), V(1.5, 1.6, 4.65), V(0.9, 1.62, 4.5), V(0.3, 1.66, 4.4)]);
const LOOK1 = new THREE.CatmullRomCurve3([V(0.9, 1.0, -0.6), V(-0.2, 1.1, -1.6), V(-1.4, 1.2, -2.6)]);

export class MenuCinematic {
  constructor(cam) {
    this.cam = cam;                 // 컷 1·3에 쓰는 카메라 (1인칭 손 장치 레이어는 켜지 않음)
    this.t = 0; this.shot = 0; this.fresh = true;
    this.follow = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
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
      fov = THREE.MathUtils.lerp(70, 62, ss(0, 1, u));       // 아주 느린 확대
      this.select(devices, cctv);
    } else if (drone) {
      fov = 45;
      // 드론 바깥쪽(방 가운데에서 드론 쪽으로 더 나간 곳) 1.9 m, 0.35 m 위. 7초 동안 0.5 rad 돌아감
      const out = this.tmp.set(drone.pos.x, 0, drone.pos.z);
      if (out.lengthSq() < 1e-4) out.set(0, 0, 1);
      out.normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, (u - 0.5) * 0.5);
      const want = out.multiplyScalar(1.9).add(drone.pos); want.y = drone.pos.y + 0.35;
      if (bounds) {   // 벽 안쪽 0.4 m 안에 둠
        want.x = THREE.MathUtils.clamp(want.x, bounds.x[0] + 0.4, bounds.x[1] - 0.4);
        want.z = THREE.MathUtils.clamp(want.z, bounds.z[0] + 0.4, bounds.z[1] - 0.4);
      }
      if (this.fresh) this.follow.copy(want); else this.follow.lerp(want, 1 - Math.exp(-dt * 2.2));
      cam.position.copy(this.follow);
      cam.lookAt(drone.g.position);
      this.select(devices, drone);
    }
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    this.fresh = false;
    return { cam, cctv: isCCTV, hatchOwn: isCCTV ? 0 : -2, hack, wave, burst, timeScale, origin: cam.position, shot: this.shot, t };
  }
  /** 이 컷의 주인공 장치를 해킹 모드에서 '고른 대상'처럼 밝게 */
  select(devices, dev) { for (const tg of devices.targets()) if (tg.dev === dev) tg.sel = true; }
}
