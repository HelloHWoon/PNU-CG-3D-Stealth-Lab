// [MINE] 시험 한 판의 규칙과 상태: 시간 규칙, 발각(노출도), 해킹 모드, 상호작용, 레이저 출구, 통과.
// 렌더링·입력 연결은 main.js, 화면 표시는 ui/hud.js. 여기는 '무엇이 일어나는가'만.
//
// 규칙 (설계 기록 123·125번, 요구사항 5-6~5-9, 결정 D1·D2·D5·D7):
//  · 세상 시간은 항상 흐름. Tab = 해킹 모드: 세상 시간 0.1배, 벽은 테두리만
//  · 플레이어 몸(걷기·앉기·점프·낙하)도 세상 시간을 따름 → 해킹 모드에서는 천천히 움직임. 시점(마우스)만 실제 시간
//    (11/26 본인 요청으로 결정 D5 '해킹 모드 중 이동 불가' → '세상과 같은 배율로 이동')
//  · 해킹 모드에서 조준한 대상(감시 카메라·드론)에 [E] → 해킹 '강제 종료'(데이터 구동, hack/defs.js)
//  · 대상은 벽 너머에서도 보이지만 해킹은 직접 보이고 15 m 안일 때만
//  · 단말기 [E](1인칭) → 출구 레이저 해제 → 출구 복도로 나가면 통과
//  · 분석: 해킹 모드에서 대상을 0.5초 계속 조준하면 '분석 완료' → 그 장치의 감시 범위가 해킹 모드에 표시됨(벽 너머 포함, 11/27).
//    벽 너머 대상도 분석 가능(보는 것은 거리·시야 제한 없음). 발각돼 시험실을 다시 해도 분석한 것은 유지, 새 게임이면 초기화
//  · 노출 게이지는 감시 장치(CCTV·드론)마다 따로 (11/26 본인 요청): 한 장치의 게이지가 가득 차면 발각
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { exposureEach } from '../stealth/detect.js';
import { HackSystem } from '../hack/system.js';
import { HACK_ORDER } from '../hack/defs.js';
import { updateTargets } from '../hack/targeting.js';
import { DeathSequence } from './death.js';

export class TestRun {
  constructor({ room, devices, player, clock, scene, staticMesh, lasers }) {
    Object.assign(this, { room, devices, player, clock, scene, staticMesh, lasers });
    this.mode = 'fp';            // 'fp' 1인칭 | 'hack' 해킹 모드 | 'dead' 발각 연출 중 | 'over' 게임 오버 화면 | 'clear' 통과
    this.death = null;           // 발각 연출 (game/death.js)
    this.safe = false;           // 광과민성 보호 (옵션)
    this.started = false;
    this.laserOn = true;
    this.expo = 0; this.expoAmt = 0; this.expoWho = -1;   // expo = 장치 게이지 중 최댓값(자동 시험·요약용)
    this.expoBy = [];            // 장치(빛)마다 노출 게이지 0~1 — devices.lights()와 같은 순서
    this.alarm = 0;
    this.detections = 0;
    this.clearTime = 0;
    this.target = null;          // 1인칭: 단말기 / 해킹 모드: 고른 대상
    this.hackMix = 0;            // 해킹 모드 화면 전환 0..1 (실제 시간)
    this.burst = 0;              // 전환 순간 글리치
    this.wave = 0;               // 진입 파동 반지름 (m)
    this.hack = new HackSystem();
    this.hackSel = 0;            // 해킹 창에서 고른 줄 (HACK_ORDER 번호). 휠로 바꾸고 E·클릭으로 실행
    this.events = [];            // HUD에 띄울 메시지 (ui가 꺼내 감)
  }

  /** 해킹 모드에 보여 줄 것 (devices.lights() 순서): 분석한 감시 카메라 = 감시 범위 빗금 + 원뿔 모선(켜져 있을 때), 분석한 드론 = 순찰 경로 */
  coverageInfo(lights) {
    const cam = (L) => !!(L.src.analyzed && L.on && !L.src.def.path), drone = (L) => !!(L.src.analyzed && L.src.def.path);
    return { hatch: lights.map(cam), cones: lights.map(cam), paths: lights.map(drone) };
  }
  /** 다른 방으로 바꿈 (스테이지 로드). 진행 기록(발각 횟수 등)은 그대로 */
  setStage({ room, devices, staticMesh, lasers }) {
    Object.assign(this, { room, devices, staticMesh, lasers });
    this.mode = 'fp'; this.target = null; this.hackMix = 0; this.expoBy = []; this.death = null; this.laserOn = true;
    this.hack.reset();
  }
  colliders() { return this.laserOn ? [...this.room.colliders, this.room.laserGate] : this.room.colliders; }
  targets() { return this.devices.targets(); }

  /** 새 게임·이어하기: saved = 저장된 진행(이어하기) 또는 null(새 게임). 이미 하던 판이 있어도 처음부터 */
  start(saved = null) {
    this.started = true; this.reset(true);
    if (saved) this.detections = saved.detections ?? 0;
    this.hackUsedOnce = false;   // 이번 판에서 해킹 모드를 한 번이라도 켰는가 (1스테이지 [Tab] 안내를 그때까지만 보임)
    this.events.push({ type: 'start' });
  }
  reset(full) {
    const s = this.room.start;
    this.player.place(s.x, s.z, s.yaw, s.pitch);
    this.mode = 'fp'; this.laserOn = true; this.expo = 0; this.expoBy = []; this.death = null;
    this.clock.reset(); this.devices.reset(); this.hack.reset();
    if (full) { this.detections = 0; this.clock.real = 0; for (const t of this.targets()) { t.dev.analyzed = false; t.dev.aimT = 0; } }
    this.events.push({ type: 'reset' });
  }
  say(text) { this.events.push({ type: 'msg', text }); }

  // ---- 입력에서 부르는 동작 ----
  toggleHack() {
    if (!this.started || this.mode === 'clear' || this.mode === 'dead' || this.mode === 'over') return;
    // 광과민성 보호: Tab 연타로 화면 전체가 1초에 여러 번 밝아졌다 어두워지지 않게 전환 사이 0.35초 (전환 2번 = 번쩍임 1번 → 초당 1.4번 이하)
    if (this.safe && this.clock.real - (this.lastToggle ?? -9) < 0.35) return;
    this.lastToggle = this.clock.real;
    this.mode = this.mode === 'hack' ? 'fp' : 'hack';
    if (this.mode === 'hack') this.hackUsedOnce = true;
    this.burst = 1;
    if (this.mode === 'hack') this.wave = 0;
  }
  /** E·클릭: 1인칭이면 단말기, 해킹 모드면 고른 대상에 해킹 창에서 고른 해킹 */
  interact() {
    if (this.mode === 'dead' || this.mode === 'over') return;
    if (this.mode === 'hack') { this.applyHack(HACK_ORDER[this.hackSel]); return; }
    if (this.mode === 'fp' && this.target?.type === 'terminal' && this.laserOn) { this.laserOn = false; this.events.push({ type: 'exit' }); }   // 화면 위쪽 큰 글자 '출구 개방' (hud.js)
  }
  /** 숫자 키 n → 해킹 목록 n번째를 고르고 바로 실행 (지금은 하나뿐) */
  applyHackIndex(n) { if (this.mode === 'hack' && HACK_ORDER[n]) { this.hackSel = n; this.applyHack(HACK_ORDER[n]); } }
  /** 휠: 해킹 창에서 고른 줄을 위아래로 (끝에서 반대쪽 끝으로) */
  selectHack(step) { if (this.mode !== 'hack' || !this.target) return; const n = HACK_ORDER.length; this.hackSel = ((this.hackSel + step) % n + n) % n; }
  applyHack(id) {
    const t = this.target; if (!t || this.mode !== 'hack') return;
    const r = this.hack.apply(id, t, { world: this.clock.world, room: this.room.id });
    if (r.ok) { this.say(`${t.name} — ${r.stats ? `${r.stats.duration}초 강제 종료` : '해킹'}`); this.burst = Math.max(this.burst, 0.6); }
    else this.say(`${t.name}: ${r.reason}`);
  }

  // ---- 1인칭 조준: 단말기 (화면 가운데 광선이 단말기 근처 표면에 닿으면) ----
  aimTerminal(fpCam) {
    const T = this.room.terminal;
    const eye = fpCam.getWorldPosition(new THREE.Vector3()), dir = fpCam.getWorldDirection(new THREE.Vector3());
    const to = T.pos.clone().sub(eye), dist = to.length();
    if (dist > CONFIG.hack.terminalRange) return null;
    return dir.dot(to.divideScalar(dist)) > Math.cos(THREE.MathUtils.degToRad(14)) ? { type: 'terminal' } : null;
  }

  /** 발각: 장치 i의 게이지가 가득 참 → 연출 시작 (해킹 모드였으면 '신호가 끊기듯' 바로 일반 화면으로) */
  die(i, lights, fpCam) {
    this.detections++;
    this.mode = 'dead'; this.hackMix = 0; this.burst = 0; this.target = null;
    this.deathWho = lights[i].name;
    this.death = new DeathSequence(this.player, lights[i].src.g.position, this.colliders(), fpCam.fov);
  }
  /** 연출 중 아무 키: 0.5초 뒤부터 건너뛰기 (게임 오버 화면으로) */
  skipDeath() { this.death?.skip(); }
  /** 게임 오버 화면의 재시작: 시험실 처음부터 (발각 횟수는 유지) */
  /** 일시 정지의 '재시작': 같은 시험실을 처음부터 (발각 횟수·분석 기록은 그대로, 발각으로 세지 않음) */
  restartStage() { if (!this.started) return; this.reset(false); this.say('재시작'); }
  restart() { if (this.mode !== 'over') return; const who = this.deathWho; this.reset(false); this.say(`재시작 — 직전 발각: ${who}`); }

  /** 한 프레임. dt = 실제 시간. 반환: 이번 프레임의 감시 빛 목록(렌더에 그대로 넘김) */
  update(dt, fpCam) {
    const P = this.player;
    if (this.mode === 'dead' || this.mode === 'over') {
      // 연출 중: 세상은 그대로 흐르고(장치는 계속 움직임), 플레이어는 조작 불가, 카메라는 연출이 놓음
      // 게임 오버 화면: 꺼진 화면(전원 차단 끝) 위에 창만 — 재시작을 누를 때까지
      const wdt = this.clock.tick(dt, 1);
      this.hackMix = 0;
      this.devices.update(this.clock.world, wdt); this.hack.update(wdt);
      this.scene.updateMatrixWorld();
      if (this.mode === 'dead' && this.death.update(dt, fpCam)) {
        this.mode = 'over'; this.death.fx.off = 1;
        this.events.push({ type: 'over', who: this.deathWho });
      }
      return this.devices.lights(this.clock.world);
    }
    P.canMove = this.mode !== 'clear' && this.started;  // 결정 D5(11/26 변경): 해킹 모드에서도 이동 — 속도는 세상 시간 배율만큼
    P.canLook = this.mode !== 'clear';                  // 결정 D1: 해킹 모드에서도 시점은 돌아감(조준점으로 고르기)
    P.update(dt, this.clock.scale);                     // 몸(이동·앉기·중력)은 세상 시간 배율을 따름 (지난 프레임 배율, 차이 1프레임)

    // 시간 규칙: 평소 1배, 해킹 모드 0.1배 (멈춰 있어도 세상은 흐름)
    const wdt = this.clock.tick(dt, this.mode === 'hack' ? CONFIG.time.hackScale : 1);
    const H = CONFIG.hack;
    this.hackMix += ((this.mode === 'hack' ? 1 : 0) - this.hackMix) * Math.min(1, dt / H.enterTime * 2.5);
    if (Math.abs(this.hackMix - (this.mode === 'hack' ? 1 : 0)) < 0.002) this.hackMix = this.mode === 'hack' ? 1 : 0;
    this.burst = Math.max(0, this.burst - dt * 2.5);
    this.wave = this.mode === 'hack' ? this.wave + H.waveSpeed * dt : 0;

    this.devices.update(this.clock.world, wdt);
    this.hack.update(wdt);
    this.lasers.forEach(l => l.visible = this.laserOn);
    this.scene.updateMatrixWorld();

    // 발각: 화면과 같은 빛 목록으로 몸 표본점 검사 → 장치마다 노출 게이지 (세상 시간으로 증감)
    const lights = this.devices.lights(this.clock.world);
    if (this.mode !== 'clear' && this.started) {
      const D = CONFIG.detect;
      const seen = exposureEach(lights, P.pos, this.colliders(), P.sampleHeights());   // 앉으면 표본점이 낮아짐
      let full = -1, top = 0, topAmt = 0, who = -1;
      lights.forEach((L, i) => {
        const a = seen[i], e = this.expoBy[i] ?? 0;
        const n = a > D.minSeen ? Math.min(1, e + wdt * D.rise * (D.riseBase + a)) : Math.max(0, e - wdt * D.fall);
        this.expoBy[i] = n;
        if (n >= 1 && full < 0) full = i;
        if (n > top) top = n;
        if (a > topAmt) { topAmt = a; who = i; }
      });
      this.expo = top; this.expoAmt = topAmt; this.expoWho = who;
      if (full >= 0) { this.die(full, lights, fpCam); return lights; }
      if (!this.laserOn && P.pos.z < this.room.exitZ) { this.mode = 'clear'; this.clearTime = this.clock.real; this.events.push({ type: 'clear' }); }
    }
    this.alarm = Math.max(0, this.alarm - dt * 1.2);

    // 조준: 해킹 모드는 감시 장치, 1인칭은 단말기
    const T = this.targets();
    if (this.mode === 'hack') {
      this.target = updateTargets(T, fpCam, this.room.colliders, this.target);
      // 분석: 같은 대상을 analyzeTime(실제 시간) 동안 계속 조준 → 완료. 조준을 떼면 진행이 처음부터
      for (const t of T) {
        if (t !== this.target || t.dev.analyzed) { if (t !== this.target) t.dev.aimT = 0; continue; }
        t.dev.aimT = (t.dev.aimT ?? 0) + dt;
        if (t.dev.aimT >= CONFIG.hack.analyzeTime) { t.dev.analyzed = true; this.say(`${t.name} 분석 완료 — 해킹 모드에서 감시 범위 표시`); }
      }
    }
    else { T.forEach(t => { t.sel = false; t.avail = 1; }); this.target = this.mode === 'fp' ? this.aimTerminal(fpCam) : null; }
    return lights;
  }
}
