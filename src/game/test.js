// [MINE] 시험 한 판의 규칙과 상태: 시간 규칙, 발각(노출도), 해킹 모드, 상호작용, 레이저 출구, 통과.
// 렌더링·입력 연결은 main.js, 화면 표시는 ui/hud.js. 여기는 '무엇이 일어나는가'만.
//
// 규칙 (설계 기록 123·125번, 요구사항 5-6~5-9, 결정 D1·D2·D5·D7):
//  · 세상 시간은 항상 흐름. Tab = 해킹 모드: 세상 시간 0.1배, 벽은 테두리만
//  · 플레이어 몸(걷기·앉기·점프·낙하)도 세상 시간을 따름 → 해킹 모드에서는 천천히 움직임. 시점(마우스)만 실제 시간
//    (11/26 본인 요청으로 결정 D5 '해킹 모드 중 이동 불가' → '세상과 같은 배율로 이동')
//  · 해킹 모드에서 조준한 대상(감시 카메라·드론)에 [E] → 해킹 '강제 종료'(데이터 구동, hack/defs.js)
//  · 대상은 벽 너머에서도 보이지만 해킹은 직접 보이고 15 m 안일 때만
//  · 단말기 [E](1인칭) → 그 단말기에 연결된 문이 열림 (11/27: 단말기·문 여러 개, level/doors.js) → 출구 문이 열린 뒤 출구 복도로 나가면 통과
//  · 단말기를 바라보면(7 m 안, 직접 보임) 무엇과 연결됐는지 표시, [E]는 2.6 m 안에서만 (11/27 본인 요청)
//  · 시험실마다 쓸 수 있는 해킹을 정함(room.hacks). 1스테이지는 [] = 해킹 차단 — 해킹 모드로 보기·분석만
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
import { segmentHitsBox } from '../stealth/detect.js';

const INFO_RANGE = 7;
// 엘리베이터 연출 시간표 (실제 초): 문 닫힘 0~0.8(doors.js 열림 시간과 같음)·문 쪽으로 돌아섬 0~0.9 → 올라감 0.9~4.4 → 어두워짐 3.4~4.4 → 통과 화면
//  (11/27 본인 요청: 1차 3.1초 → 2차 '더 길게' 5.4초 → 3차 '1초 정도 줄이자' 4.4초)
export const ELEV = { rise: [0.9, 4.4], fade: [3.4, 4.4] };   // 단말기 정보를 보여 주는 거리 (m). [E]는 단말기마다 range(2.6 m) 안

export class TestRun {
  constructor({ room, devices, doors, player, clock, scene, staticMesh }) {
    Object.assign(this, { room, devices, doors, player, clock, scene, staticMesh });
    this.terms = [];
    this.mode = 'fp';            // 'fp' 1인칭 | 'hack' 해킹 모드 | 'dead' 발각 연출 중 | 'over' 게임 오버 화면 | 'clear' 통과
    this.death = null;           // 발각 연출 (game/death.js)
    this.safe = false;           // 광과민성 보호 (옵션)
    this.started = false;
    this.lab = false;            // 실험실에서 연 방인가 (캠페인 진행·저장과 따로)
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
    this.sfx = [];               // 소리 신호 이름 (audio/sound.js가 꺼내 감, 11/27)
  }

  /** 해킹 모드에 보여 줄 것 (devices.lights() 순서): 분석한 감시 카메라 = 감시 범위 빗금 + 원뿔 모선(켜져 있을 때), 분석한 드론 = 순찰 경로 */
  coverageInfo(lights) {
    const cam = (L) => !!(L.src.analyzed && L.on && !L.src.def.path), drone = (L) => !!(L.src.analyzed && L.src.def.path);
    return { hatch: lights.map(cam), cones: lights.map(cam), paths: lights.map(drone) };
  }
  /** 다른 방으로 바꿈 (스테이지 로드). 진행 기록(발각 횟수 등)은 그대로 */
  setStage({ room, devices, doors, staticMesh, terms = [], elevator = null }) {
    Object.assign(this, { room, devices, doors, staticMesh, terms, elevator });   // terms = 단말기 스캔 대상 (level/terminals.js), elevator = 출구 엘리베이터 칸
    this.elev = null;
    this.mode = 'fp'; this.target = null; this.hackMix = 0; this.expoBy = []; this.death = null;
    this.doors.reset(); this.hack.reset();
  }
  /** 몸 충돌 상자: 방 + 아직 닫혀 있는 문 */
  colliders() { const g = this.doors.gates(); return g.length ? [...this.room.colliders, ...g] : this.room.colliders; }
  /** 빛(발각·시야) 판정 상자: 방 + 닫힌 문 판. 레이저 문은 가는 선이라 빛을 막지 않음 (화면 = 판정, 11/27 정리 — 전에는 레이저 문 상자 전체가 빛을 막았음) */
  lightColliders() { const g = this.doors.gates(true); return g.length ? [...this.room.colliders, ...g] : this.room.colliders; }
  /** 다음에 쓸 단말기 (데이터 순서대로, 연결된 문이 아직 안 열린 첫 단말기). 다 열었으면 null = 출구로 */
  nextTerminal() { return this.room.terminals.find(t => t.opens && !this.doors.isOpen(t.opens)) ?? null; }
  exitOpen() { return this.doors.isOpen(this.room.exit.door); }
  /** 해킹 모드 조준 대상: 감시 장치 + 단말기(스캔, 11/27). 분석 개수 등 '감시 장치만'은 devices.targets() */
  targets() { return this.terms?.length ? [...this.devices.targets(), ...this.terms] : this.devices.targets(); }

  /** 새 게임·이어하기: saved = 저장된 진행(이어하기) 또는 null(새 게임). 이미 하던 판이 있어도 처음부터 */
  start(saved = null) {
    this.started = true; this.reset(true);
    if (saved) this.detections = saved.detections ?? 0;
    this.hackUsedOnce = false;   // 이번 판에서 해킹 모드를 한 번이라도 켰는가 (1스테이지 [Tab] 안내를 그때까지만 보임)
    this.events.push({ type: 'start' });
  }
  /** keepDevices: 재시작 연출용 — 장치는 지금 자리에 두고(사라지는 연출), 다 사라진 뒤 연출이 resetDevices()를 부름 */
  reset(full, keepDevices = false) {
    const s = this.room.start;
    this.player.place(s.x, s.z, s.yaw, s.pitch);
    this.mode = 'fp'; this.expo = 0; this.expoBy = []; this.death = null; this.elev = null; this.elevator?.reset();
    this.clock.reset(); if (!keepDevices) { this.devices.reset(); this.doors.reset(); } this.hack.reset();
    // 분석·스캔 기록(감시 범위 표시·단말기 연결 경로)은 재시작하면 지움 (11/29 본인 요청 — 141번 설계의 '발각 후 다시 해도 유지'를 바꿈)
    for (const t of this.targets()) { t.dev.analyzed = false; t.dev.aimT = 0; }
    if (full) { this.detections = 0; this.clock.real = 0; }
    this.events.push({ type: 'reset' });
  }
  say(text) { this.events.push({ type: 'msg', text }); }
  /** 소리 신호: 'press' 단말기 버튼 · 'deny' 상호작용 불가 · 'hackOn'/'hackOff' 해킹 모드 전환 · 'hacked' 발각 · 'hackApply' 해킹 실행
   *  · 'elevDoor' 엘리베이터 문(위치·음높이 함께: { name, pos, rate }) (audio/sound.js). 스캔·상승·맵 생성 소리는 상태를 보고 소리 쪽에서 냄 */
  cue(name, extra = null) { this.sfx.push(extra ? { name, ...extra } : name); }

  // ---- 입력에서 부르는 동작 ----
  toggleHack() {
    if (!this.started || this.mode === 'clear' || this.mode === 'dead' || this.mode === 'over') return;
    // 광과민성 보호: Tab 연타로 화면 전체가 1초에 여러 번 밝아졌다 어두워지지 않게 전환 사이 0.35초 (전환 2번 = 번쩍임 1번 → 초당 1.4번 이하)
    if (this.safe && this.clock.real - (this.lastToggle ?? -9) < 0.35) return;
    this.lastToggle = this.clock.real;
    this.mode = this.mode === 'hack' ? 'fp' : 'hack';
    if (this.mode === 'hack') this.hackUsedOnce = true;
    this.cue(this.mode === 'hack' ? 'hackOn' : 'hackOff');
    this.burst = 1;
    if (this.mode === 'hack') this.wave = 0;
  }
  /** E·클릭: 1인칭이면 단말기, 해킹 모드면 고른 대상에 해킹 창에서 고른 해킹 */
  interact() {
    if (this.mode === 'dead' || this.mode === 'over') return;
    if (this.mode === 'hack') { this.applyHack(HACK_ORDER[this.hackSel]); return; }
    const t = this.target;
    if (!(this.mode === 'fp' && t?.type === 'terminal' && t.near && t.term.opens)) return;
    const door = this.doors.byId[t.term.opens];
    if (this.doors.open(t.term.opens)) {
      this.cue('press');
      if (door.kind === 'elevator') this.cue('elevDoor', { pos: door.center });   // 문이 멀리 있으므로 위치 소리
      this.events.push({ type: 'open', door: door.name, done: door.verb.done, term: t.term.short, exit: door.id === this.room.exit.door });   // 화면 위쪽 큰 글자 (hud.js)
    }
    else {   // 상호작용할 수 없음 (지금은 '이미 연 단말기'뿐 — 나중에 열쇠·카드키 조건도 여기서 같은 소리로)
      this.cue('deny');
      this.say(`${t.term.short}: ${door.name}${this.doors.isOpen(door.id) ? ` 이미 ${door.verb.done}` : ' 여는 중'}`);
    }
  }
  /** 숫자 키 n → 해킹 목록 n번째를 고르고 바로 실행 (지금은 하나뿐) */
  applyHackIndex(n) { if (this.mode === 'hack' && HACK_ORDER[n]) { this.hackSel = n; this.applyHack(HACK_ORDER[n]); } }
  /** 휠: 해킹 창에서 고른 줄을 위아래로 (끝에서 반대쪽 끝으로) */
  selectHack(step) { if (this.mode !== 'hack' || !this.target) return; const n = HACK_ORDER.length; this.hackSel = ((this.hackSel + step) % n + n) % n; }
  applyHack(id) {
    const t = this.target; if (!t || this.mode !== 'hack') return;
    if (t.kind === 'terminal') { this.say(`${t.term.short}: 단말기 접속은 1인칭에서 [E] (${t.term.range} m 안)`); return; }
    const r = this.hack.apply(id, t, this.hackCtx());
    if (r.ok) { this.say(`${t.name} — ${r.stats ? `${r.stats.duration}초 강제 종료` : '해킹'}`); this.burst = Math.max(this.burst, 0.6); this.cue('hackApply'); }
    else this.say(`${t.name}: ${r.reason}`);
  }

  /** 해킹 판정에 넘기는 상황 값: 세상 시간, 시험실, 쓸 수 있는 해킹 목록(null = 전부) */
  hackCtx() { return { world: this.clock.world, room: this.room.id, allowed: this.room.hacks }; }

  // ---- 1인칭 조준: 단말기 ----
  // 화면 가운데 방향과 단말기 화면 방향의 각이 작고(가까울수록 넓게), 단말기 화면 앞이 직접 보이면 (광선–상자 교차, 발각 판정과 같은 함수)
  //  → { term, dist, near } — near = [E]로 쓸 수 있는 거리. 멀면 정보만
  aimTerminal(fpCam) {
    const eye = fpCam.getWorldPosition(new THREE.Vector3()), dir = fpCam.getWorldDirection(new THREE.Vector3());
    let best = null, bestDot = -1;
    for (const T of this.room.terminals) {
      const p = T.pos.clone().addScaledVector(T.face, 0.12); p.y = 1.22;   // 화면 바로 앞 점
      const to = p.clone().sub(eye), dist = to.length();
      if (dist > INFO_RANGE) continue;
      // 허용 각: 단말기(약 0.6 m 폭)가 화면에서 차지하는 반각, 최소 5°. [E] 거리 안이면 예전처럼 14°까지 (가까이서 조금 빗나가도 됨)
      const half = Math.max(THREE.MathUtils.degToRad(5), Math.atan(0.5 / dist), dist <= T.range ? THREE.MathUtils.degToRad(14) : 0);
      const d = dir.dot(to.divideScalar(dist));
      if (d < Math.cos(half) || d <= bestDot) continue;
      if (this.lightColliders().some(b => segmentHitsBox(eye, p, b, 0.02))) continue;
      best = { type: 'terminal', term: T, dist, near: dist <= T.range }; bestDot = d;
    }
    return best;
  }

  /** 발각: 장치 i의 게이지가 가득 참 → 연출 시작 (해킹 모드였으면 '신호가 끊기듯' 바로 일반 화면으로) */
  die(i, lights, fpCam) {
    this.detections++;
    this.mode = 'dead'; this.hackMix = 0; this.burst = 0; this.target = null;
    this.deathWho = lights[i].name;
    this.cue('hacked');
    this.death = new DeathSequence(this.player, lights[i].src.g.position, this.colliders(), fpCam.fov);
  }
  /** 연출 중 아무 키: 0.5초 뒤부터 건너뛰기 (게임 오버 화면으로) */
  skipDeath() { this.death?.skip(); }
  /** 게임 오버 화면의 재시작: 시험실 처음부터 (발각 횟수는 유지) */
  /** 일시 정지의 '재시작': 같은 시험실을 처음부터 (발각 횟수·분석 기록은 그대로, 발각으로 세지 않음) */
  restartStage(keepDevices = false) { if (!this.started) return; this.reset(false, keepDevices); }
  restart(keepDevices = false) { if (this.mode !== 'over') return; this.reset(false, keepDevices); }
  /** 재시작 연출 중간: 장치를 처음 자리·상태로 (세상 시간 0의 자세) */
  resetDevices() { this.devices.reset(); this.devices.update(this.clock.world, 0); this.doors.reset(); this.elevator?.reset(); }
  /** 엘리베이터 연출 건너뛰기 (아무 키): 어두워지기 직전으로 */
  skipElevator() { if (this.elev && !this.elev.done) this.elev.t = Math.max(this.elev.t, ELEV.fade[0]); }
  /** 엘리베이터 연출 한 프레임 (실제 시간): 문 닫힘 → 칸·플레이어가 올라감(점점 빠르게) → 어두워짐 → 통과 화면 */
  stepElevator(dt) {
    const e = this.elev, P = this.player;
    e.t += dt;
    this.hackMix = Math.max(0, this.hackMix - dt * 3); this.burst = 0;   // 해킹 모드에서 들어섰으면 일반 화면으로 돌아옴
    this.doors.update(dt);   // 닫히는 문은 실제 시간으로
    // 처음 0.9초: 칸 가운데로 가며 문 쪽으로 돌아섬 (안쪽 벽을 보면 칸과 함께 움직여 올라가는 것이 안 보이므로) — 그 뒤는 마우스로 자유롭게
    const sp = this.elevator.spec, a = THREE.MathUtils.smoothstep(e.t, 0, ELEV.rise[0]);
    if (!e.turned) {   // 프레임이 건너뛰어도(느린 프레임·건너뛰기 키) 끝 자세까지 반드시 도달
      let dy = Math.PI - e.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));   // yaw π = +z(문 쪽)를 봄, 짧은 쪽으로 돎
      P.yaw = e.yaw0 + dy * a; P.pitch = THREE.MathUtils.lerp(e.pitch0, 0.08, a);
      P.pos.x = THREE.MathUtils.lerp(e.x0, sp.cx, a); P.pos.z = THREE.MathUtils.lerp(e.z0, sp.zc - 0.1, a);
      if (a >= 1) e.turned = true;
    }
    const k = THREE.MathUtils.clamp((e.t - ELEV.rise[0]) / (ELEV.rise[1] - ELEV.rise[0]), 0, 1);
    const y = this.elevator.spec.rise * Math.pow(k, 1.6);   // 점점 빨라지며 올라감
    this.elevator.setY(y);
    P.pos.y = e.y0 + y; P.vy = 0; P.sync();                  // 몸은 칸과 함께 (시점은 마우스로 계속 돌아감)
    if (k > 0 && k < 1) P.camera.position.y += Math.sin(e.t * 47) * 0.004 * (1 - k);   // 출발할 때 살짝 떨림
    e.fade = THREE.MathUtils.smoothstep(e.t, ELEV.fade[0], ELEV.fade[1]);
    if (!e.done && e.t >= ELEV.fade[1]) { e.done = true; this.events.push({ type: 'clear', dark: true }); }
  }

  /** 한 프레임. dt = 실제 시간. 반환: 이번 프레임의 감시 빛 목록(렌더에 그대로 넘김) */
  update(dt, fpCam) {
    const P = this.player;
    if (this.mode === 'dead' || this.mode === 'over') {
      // 연출 중: 세상은 그대로 흐르고(장치는 계속 움직임), 플레이어는 조작 불가, 카메라는 연출이 놓음
      // 게임 오버 화면: 꺼진 화면(전원 차단 끝) 위에 창만 — 재시작을 누를 때까지
      const wdt = this.clock.tick(dt, 1);
      this.hackMix = 0;
      this.devices.update(this.clock.world, wdt); this.hack.update(wdt); this.doors.update(wdt);
      this.scene.updateMatrixWorld();
      if (this.mode === 'dead' && this.death.update(dt, fpCam)) {
        this.mode = 'over'; this.death.fx.off = 1;
        this.events.push({ type: 'over', who: this.deathWho });
      }
      return this.devices.lights(this.clock.world);
    }
    if (this.mode === 'clear' && this.elev) { this.stepElevator(dt); return this.devices.lights(this.clock.world); }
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
    this.doors.update(wdt);
    this.scene.updateMatrixWorld();

    // 발각: 화면과 같은 빛 목록으로 몸 표본점 검사 → 장치마다 노출 게이지 (세상 시간으로 증감)
    const lights = this.devices.lights(this.clock.world);
    if (this.mode !== 'clear' && this.started) {
      const D = CONFIG.detect;
      const seen = exposureEach(lights, P.pos, this.lightColliders(), P.sampleHeights());   // 앉으면 표본점이 낮아짐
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
      if (this.exitOpen() && this.room.exit.box.containsPoint(P.pos)) {
        this.mode = 'clear'; this.clearTime = this.clock.real; this.target = null;
        // 엘리베이터 출구: 들어선 순간 통과 확정(감시 판정 끝) → 문 닫힘·올라감 연출 뒤에 통과 화면 (11/27 본인 요청)
        if (this.elevator?.active) {
          this.elev = { t: 0, y0: P.pos.y, fade: 0, done: false, x0: P.pos.x, z0: P.pos.z, yaw0: P.yaw, pitch0: P.pitch };
          this.doors.close(this.room.exit.door); P.crouch = false;
          this.cue('elevDoor', { pos: this.doors.byId[this.room.exit.door].center, rate: 0.88 });   // 닫힘은 조금 낮게
        }
        else this.events.push({ type: 'clear' });
      }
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
        if (t.dev.aimT >= CONFIG.hack.analyzeTime) {
          t.dev.analyzed = true;
          this.say(t.kind === 'terminal' ? `${t.term.short} 스캔 완료 — 해킹 모드에서 ${t.door.name}까지 연결 경로 표시` : `${t.name} 분석 완료 — 해킹 모드에서 감시 범위 표시`);
        }
      }
    }
    else { T.forEach(t => { t.sel = false; t.avail = 1; }); this.target = this.mode === 'fp' ? this.aimTerminal(fpCam) : null; }
    return lights;
  }
}
