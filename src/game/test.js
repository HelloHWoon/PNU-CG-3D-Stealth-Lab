// [MINE] 시험 한 판의 규칙과 상태: 시간 규칙, 발각(노출도), 조준·상호작용, 레이저 출구, 통과.
// 렌더링·입력 연결은 main.js, 화면 표시는 ui/hud.js. 여기는 '무엇이 일어나는가'만.
//
// 지금 규칙은 시제품 1차 그대로(본 구조 이전 단계):
//  · 움직인 만큼 세상 시간이 흐름 / 카메라 화면을 보는 동안 시간 정지
//  · E로 감시 카메라 조준 → 그 카메라 화면, Q 끄기, Tab 다음 카메라 / 단말기 E → 레이저 해제
// 다음 단계에서 '항상 흐름 + Tab 해킹 모드 + 해킹 시스템'으로 바뀐다(설계 기록 123번, 요구사항 5-6~5-9).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { exposure } from '../stealth/detect.js';

export class TestRun {
  constructor({ room, devices, player, clock, scene, staticMesh, mk, lasers }) {
    Object.assign(this, { room, devices, player, clock, scene, staticMesh, lasers });
    this.mode = 'fp';            // 'fp' 1인칭 | 'cam' 카메라 화면 | 'clear' 통과
    this.started = false;
    this.camIdx = 0;
    this.laserOn = true;
    this.expo = 0; this.expoAmt = 0; this.expoWho = -1;
    this.alarm = 0;
    this.detections = 0;
    this.clearTime = 0;
    this.target = null;          // 조준 중인 상호작용 대상
    this.events = [];            // HUD에 띄울 메시지 (ui가 꺼내 감)
    this.ray = new THREE.Raycaster();
  }

  colliders() { return this.laserOn ? [...this.room.colliders, this.room.laserGate] : this.room.colliders; }

  start() { if (this.started) return; this.started = true; this.reset(true); this.events.push({ type: 'start' }); }
  reset(full) {
    const s = this.room.start;
    this.player.place(s.x, s.z, s.yaw, s.pitch);
    this.mode = 'fp'; this.laserOn = true; this.expo = 0;
    this.clock.reset(); this.devices.reset();
    if (full) { this.detections = 0; this.clock.real = 0; }
    this.events.push({ type: 'reset' });
  }
  say(text) { this.events.push({ type: 'msg', text }); }

  // ---- 입력에서 부르는 동작 ----
  interact() {
    if (this.mode === 'cam') { this.mode = 'fp'; return; }
    if (this.mode !== 'fp' || !this.target) return;
    if (this.target.type === 'cam') { this.mode = 'cam'; this.camIdx = this.target.idx; this.say(`${this.devices.cams[this.target.idx].def.name} 해킹 — 이 카메라로 봅니다`); }
    else if (this.target.type === 'terminal' && this.laserOn) { this.laserOn = false; this.say(`${this.room.terminal.name} 해킹 — 출구 레이저 해제`); }
  }
  nextCam() { if (this.mode === 'cam') this.camIdx = (this.camIdx + 1) % this.devices.cams.length; }
  disableCam() {
    if (this.mode !== 'cam') return;
    const c = this.devices.cams[this.camIdx];
    if (c.def.kind !== 'spot') { this.say(`${c.def.name}은 보기 전용 카메라라 끌 수 없습니다`); return; }
    const t = CONFIG.hack.camOffTime;
    c.offUntil = this.clock.world + t; this.say(`${c.def.name} 꺼짐 (${t}초 — 움직이는 동안만 흐름)`);
  }

  // ---- 조준: 화면 가운데 광선이 가장 먼저 맞힌 것이 카메라 몸체거나, 단말기 근처 표면이면 대상 ----
  aimTarget(fpCam) {
    this.ray.setFromCamera({ x: 0, y: 0 }, fpCam); this.ray.far = CONFIG.hack.aimRange;
    const hits = this.ray.intersectObjects([this.staticMesh, ...this.devices.cams.map(c => c.body)], false);
    const h = hits[0]; if (!h) return null;
    if (h.object.userData.hack) return h.object.userData.hack;
    const T = this.room.terminal;
    if (h.point.distanceTo(T.pos) < 0.75 && h.distance < T.range) return { type: 'terminal' };
    return null;
  }

  /** 한 프레임. dt = 실제 시간. 반환: 이번 프레임의 감시 빛 목록(렌더에 그대로 넘김) */
  update(dt, fpCam) {
    const P = this.player;
    P.canMove = this.mode === 'fp' && this.started;
    P.canLook = this.mode === 'fp';
    P.update(dt);

    // 시간 규칙 (시제품): 걷기 = 100 %, 멈추면 3 %, 카메라 화면 = 0, 시작 전·통과 후 = 100 %
    const T = CONFIG.time;
    const target = this.mode === 'cam' ? 0
      : (this.mode === 'clear' || !this.started) ? 1
      : Math.min(1, T.stillScale + Math.min(1, P.moved) * (1 - T.stillScale) + P.lookKick * T.lookKick);
    const wdt = this.clock.tick(dt, target);

    this.devices.update(this.clock.world, wdt);
    this.lasers.forEach(l => l.visible = this.laserOn);
    this.scene.updateMatrixWorld();

    // 발각: 화면과 같은 빛 목록으로 몸 표본점 검사 → 노출도 (세상 시간으로 증감)
    const lights = this.devices.lights(this.clock.world);
    if (this.mode !== 'clear' && this.started) {
      const D = CONFIG.detect;
      const ex = exposure(lights, P.pos, this.colliders());
      this.expoAmt = ex.amount; this.expoWho = ex.who;
      this.expo = ex.amount > D.minSeen ? Math.min(1, this.expo + wdt * D.rise * (D.riseBase + ex.amount)) : Math.max(0, this.expo - wdt * D.fall);
      if (this.expo >= 1) {
        this.detections++; this.alarm = 1;
        const who = lights[ex.who]?.name ?? '?';
        this.reset(false); this.say(`발각 (${who}) — 시험실을 처음부터 다시`);
      }
      if (!this.laserOn && P.pos.z < this.room.exitZ && this.mode === 'fp') { this.mode = 'clear'; this.clearTime = this.clock.real; this.events.push({ type: 'clear' }); }
    }
    this.alarm = Math.max(0, this.alarm - dt * 1.2);
    this.target = this.mode === 'fp' ? this.aimTarget(fpCam) : null;
    return lights;
  }
}
