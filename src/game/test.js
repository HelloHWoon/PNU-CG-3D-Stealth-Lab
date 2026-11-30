// [MINE] 시험 한 판의 규칙과 상태: 시간 규칙, 발각(노출도), 해킹 모드, 상호작용, 레이저 출구, 통과.
// 렌더링·입력 연결은 main.js, 화면 표시는 ui/hud.js. 여기는 '무엇이 일어나는가'만.
//
// 규칙 (설계 기록 123·125번, 요구사항 5-6~5-9, 결정 D1·D2·D5·D7):
//  · 세상 시간은 항상 흐름. Tab = 해킹 모드: 세상 시간 0.1배, 벽은 테두리만
//  · 플레이어 몸(걷기·앉기·점프·낙하)도 세상 시간을 따름 → 해킹 모드에서는 천천히 움직임. 시점(마우스)만 실제 시간
//    (11/26 본인 요청으로 결정 D5 '해킹 모드 중 이동 불가' → '세상과 같은 배율로 이동')
//  · 해킹 모드에서 조준한 대상(감시 카메라·드론)에 [E] → 해킹 '강제 종료'(데이터 구동, hack/defs.js)
//  · 대상은 벽 너머에서도 보이고 해킹도 15 m 안이면 벽 너머에서 됨(11/29 D2 변경 — 처음엔 직접 보일 때만)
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
const _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), _hit = new THREE.Vector3(), _best = new THREE.Vector3();   // 키패드 조준 (매 프레임 새로 만들지 않게)
import { exposureEach as expoEach } from '../stealth/detect.js';
import { L as lang, tr } from '../i18n.js';   // 언어 (11/29): lang('한국어', 'English')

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
    this.talks = [];             // 대사 신호 이름 (dialogue/director.js가 꺼내 감, 11/29)
    this.riseT = []; this.lifeT = 0;
    this.tut = null;             // 1스테이지 빈 공간 튜토리얼 중 { camK, camOn, tabShown } — 몸이 멈추고 발각·상호작용 없음, Tab·시점·분석만
    // 3스테이지 (11/29, 설계 기록 185번)
    this.items = new Set();      // 가진 물건 (카드키)
    this.keypad = null;          // 범위 안 키패드 { term, entry, hover, pressT } (11/30 '바로 누르기': 열기·닫기 없음, 1인칭으로 1.8 m 안이면 생기고 벗어나면 입력과 함께 사라짐. 몸은 그대로 움직임)
    this.viewing = null;         // 시점 보기 중 { cam, left, dur, yaw0, pitch0 } — 그 감시 카메라의 눈으로 봄
    this.zone = null;            // 지금 구역 (구역 있는 방만) — 에어 샤워에서 바뀜
    this.air = null;             // 에어 샤워 진행 { t, switched }
    this.checkpoint = null;      // 구역을 넘어간 뒤의 재시작 지점 (에어 샤워)
    this.password = null;        // 화이트보드 비밀번호 (스테이지를 처음부터 할 때마다 무작위 4자리)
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
    this.keypad = null; this.viewing = null; this.air = null; this.smoke = null; this.checkpoint = null; this.items.clear();
    this.setZone(room.zones?.start ?? null, false);
    this.doors.reset(); this.hack.reset();
    // 결과 보고서용 기록 (ui/report.js): 이동 경로(시도마다 한 줄), 사건(발각·해킹·물건·문), 최대 노출, 재시작 수 — 스테이지를 불러올 때 새로
    this.trace = { segs: [[]], ev: [], maxExpo: 0, restarts: 0 }; this.traceT = 0;
  }
  /** 구역 바꾸기: 그 구역의 감시 장치만 빛·판정·해킹 대상 (main.js가 'zone' 사건을 받아 감시 범위 지도·해킹 장면을 다시 만듦) */
  setZone(z, announce = true) {
    const changed = this.zone !== z;
    this.zone = z; this.devices.zone = z; this.expoBy = []; this.target = null;
    if (announce && changed) this.events.push({ type: 'zone', zone: z });
  }
  /** 해킹 창에 보일 해킹: 시험실이 허용한 것만. 전부 막힌 방(1스테이지)은 강제 종료를 '차단됨'으로 보여 줌 */
  hackList() {
    const a = this.room.hacks;
    if (!a) return HACK_ORDER;
    return a.length ? HACK_ORDER.filter(id => a.includes(id)) : ['shutdown'];
  }
  /** 몸 충돌 상자: 방 + 아직 닫혀 있는 문 */
  colliders() { const g = this.doors.gates(); return g.length ? [...this.room.colliders, ...g] : this.room.colliders; }
  /** 빛(발각·시야) 판정 상자: 방 + 닫힌 문 판. 레이저 문은 가는 선이라 빛을 막지 않음 (화면 = 판정, 11/27 정리 — 전에는 레이저 문 상자 전체가 빛을 막았음) */
  lightColliders() { const g = this.doors.gates(true); return g.length ? [...this.room.colliders, ...g] : this.room.colliders; }
  /** 다음에 쓸 단말기 (데이터 순서대로: 아직 안 주운 물건, 또는 연결된 문이 아직 안 열린 첫 단말기). 다 했으면 null = 출구로 */
  /** 다음에 쓸 단말기 (지금 구역 것만 — 11/29: 에어 샤워 뒤 바깥 문이 다시 닫혀 클린룸에서도 목표가 '키패드'로 나왔음) */
  nextTerminal() { return this.room.terminals.find(t => (!this.zone || !t.zone || t.zone === this.zone) && ((t.kind === 'pickup' && !this.items.has(t.item)) || (t.opens && !this.doors.isOpen(t.opens)))) ?? null; }
  exitOpen() { return this.doors.isOpen(this.room.exit.door); }
  /** 해킹 모드 조준 대상: 감시 장치 + 단말기(스캔, 11/27). 분석 개수 등 '감시 장치만'은 devices.targets() */
  /** 지금 구역의 단말기 스캔 대상 (11/29: 다른 구역 단말기가 해킹 모드에 보였음 — 감시 장치처럼 구역으로 거름) */
  zoneTerms() { if (this.zone === 'tut') return []; return (this.terms ?? []).filter(t => !this.zone || !t.term.zone || t.term.zone === this.zone); }
  targets() { if (this.tut && !this.tut.camOn) return [];   // 튜토리얼: 시범 카메라가 나타나기 전에는 조준할 것 없음
    const T = this.zoneTerms(); return T.length ? [...this.devices.targets(), ...T] : this.devices.targets(); }

  /** 새 게임·이어하기: saved = 저장된 진행(이어하기) 또는 null(새 게임). 이미 하던 판이 있어도 처음부터 */
  start(saved = null) {
    this.started = true; this.reset(true);
    if (saved) this.detections = saved.detections ?? 0;
    this.hackUsedOnce = false;   // 이번 판에서 해킹 모드를 한 번이라도 켰는가 (1스테이지 [Tab] 안내를 그때까지만 보임)
    this.detStart = this.detections;   // 이 스테이지를 시작할 때의 발각 횟수 (통과 대사: 이 스테이지 발각 0회인가)
    this.events.push({ type: 'start' });
  }
  /** keepDevices: 재시작 연출용 — 장치는 지금 자리에 두고(사라지는 연출), 다 사라진 뒤 연출이 resetDevices()를 부름 */
  reset(full, keepDevices = false) {
    // 체크포인트(구역을 넘어간 뒤, 3스테이지 에어 샤워): 처음부터가 아니라 그 지점에서 — 새 게임·스테이지 시작(full)이면 지움
    if (full) this.checkpoint = null;
    this.tut = null;
    // 대사용 이번 시도 기록 (dialogue/director.js): 살아 있는 실제 시간, 노출 경고가 이어진 시간(장치마다), 해킹 실행 횟수, 카드키 주운 때, 키패드 오답 수
    this.lifeT = 0; this.riseT = []; this.hacksUsed = 0; this.pickT = null; this.kpWrong = 0; this.kpErrT = -9; this.clearExpo = 0; this.deathCtx = null;
    const cp = this.checkpoint, s = cp ?? this.room.start;
    this.player.place(s.x, s.z, s.yaw, s.pitch ?? 0);
    this.mode = 'fp'; this.expo = 0; this.expoBy = []; this.death = null; this.elev = null; this.elevator?.reset();
    this.exitView(); this.keypad = null; this.air = null; this.smoke = null;
    this.setZone(cp ? cp.zone : this.room.zones?.start ?? null);
    if (!cp) {   // 처음부터: 물건 없음, 비밀번호 새로
      this.sawCode = false;   // 시점 보기로 화이트보드 숫자를 봤는가 (대사 X3·X5) (재시작하면 다시 '시점 보기'로 알아내야 함 — 해킹 계획이 매번 의미 있게)
      this.items.clear();
      this.password = this.room.whiteboard ? String(Math.floor(Math.random() * 10000)).padStart(4, '0') : null;
    }
    this.clock.reset(); if (!keepDevices) { this.devices.reset(); this.doors.reset(); this.applyCheckpointDoors(); } this.hack.reset();
    // 분석·스캔 기록(감시 범위 표시·단말기 연결 경로)은 재시작하면 지움 (11/29 본인 요청 — 141번 설계의 '발각 후 다시 해도 유지'를 바꿈)
    for (const t of this.targets()) { t.dev.analyzed = false; t.dev.aimT = 0; }
    if (full) { this.detections = 0; this.clock.real = 0; }
    if (this.trace && this.trace.segs.at(-1).length) this.trace.segs.push([]);   // 새 시도 = 새 경로 줄
    this.events.push({ type: 'reset' });
  }
  say(text) { this.events.push({ type: 'msg', text }); }
  /** 결과 보고서 사건 기록: 지금 위치·시각(실제 시간) */
  mark(k, extra = {}) { this.trace?.ev.push({ k, x: +this.player.pos.x.toFixed(2), z: +this.player.pos.z.toFixed(2), t: +this.clock.real.toFixed(1), ...extra }); }
  /** 소리 신호: 'press' 단말기 버튼 · 'deny' 상호작용 불가 · 'hackOn'/'hackOff' 해킹 모드 전환 · 'hacked' 발각 · 'hackApply' 해킹 실행
   *  · 'elevDoor' 엘리베이터 문(위치·음높이 함께: { name, pos, rate }) (audio/sound.js). 스캔·상승·맵 생성 소리는 상태를 보고 소리 쪽에서 냄 */
  cue(name, extra = null) { this.sfx.push(extra ? { name, ...extra } : name); }
  /** 대사 신호 (dialogue/director.js): 'title' · 'exitOpen' · 'noCap' · 'readerDenied' · 'pickup' · 'keypadWrong' · 'airStart' · 'airDone' */
  talk(name) { this.talks.push(name); }   // 문자열 또는 { name, ... }

  // ---- 입력에서 부르는 동작 ----
  toggleHack() {
    if (!this.started || this.mode === 'clear' || this.mode === 'dead' || this.mode === 'over') return;
    if (this.viewing) { this.exitView(); return; }   // 시점 보기 중 Tab = 보기 끝 (해킹 모드로 돌아옴)
    this.keypad = null;                                // 키패드 입력 중이었으면 닫음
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
    if (this.viewing) { this.exitView(); return; }       // 시점 보기 중 E = 보기 끝
    if (this.mode === 'hack') { this.applyHack(this.hackList()[this.hackSel]); return; }
    const t = this.target;
    if (this.tut) return;   // 빈 공간 튜토리얼: 단말기 없음
    if (!(this.mode === 'fp' && t?.type === 'terminal' && t.near)) return;
    const T = t.term;
    // 3스테이지 상호작용 (11/29): 물건 줍기 / 카드 리더(물건 필요) / 키패드(비밀번호 입력 창)
    if (T.kind === 'pickup') {
      if (this.items.has(T.item)) return;
      this.items.add(T.item); this.cue('pickup'); this.talk('pickup'); this.pickT = this.lifeT; this.mark('pick');
      this.events.push({ type: 'pickup', name: T.short });
      return;
    }
    // 실험실 장치 (11/30): 원리 노트·조정 콘솔 — 규칙은 '무엇을 열어 달라'만 남기고, 화면은 main.js(lab/labUi.js)가 엶
    if (T.kind === 'book' || T.kind === 'console') { this.labReq = T.kind; this.cue('click'); return; }
    if (!T.opens) return;
    if (T.kind === 'reader' && !this.items.has(T.item) && !this.doors.isOpen(T.opens)) {
      this.cue('deny'); this.talk('readerDenied'); this.say(lang(`${T.short}: ${this.itemName(T.item)} 필요`, `${tr(T.short)}: ${tr(this.itemName(T.item))} required`)); return;
    }
    if (T.kind === 'keypad' && !this.doors.isOpen(T.opens) && !this.doors.byId[T.opens].opening) {   // 키패드는 E가 아니라 버튼을 직접 누름 (11/30) — E는 안내만
      this.say(lang(`${T.short}: 버튼을 조준하고 클릭 (숫자 키도 됨)`, `${tr(T.short)}: aim at a button and click (number keys work too)`)); return;
    }
    const door = this.doors.byId[T.opens];
    if (this.doors.open(t.term.opens)) {
      this.cue('press');
      if (door.kind === 'elevator') this.cue('elevDoor', { pos: door.center });   // 문이 멀리 있으므로 위치 소리
      this.events.push({ type: 'open', door: door.name, done: door.verb.done, term: t.term.short, exit: door.id === this.room.exit.door });   // 화면 위쪽 큰 글자 (hud.js)
      if (door.id === this.room.exit.door) this.talk('exitOpen');
      this.mark('open', { door: door.id });
    }
    else {   // 상호작용할 수 없음 (지금은 '이미 연 단말기'뿐 — 나중에 열쇠·카드키 조건도 여기서 같은 소리로)
      this.cue('deny'); if (this.doors.isOpen(door.id)) this.talk('termAgain');
      this.say(lang(`${t.term.short}: ${door.name}${this.doors.isOpen(door.id) ? ` 이미 ${door.verb.done}` : ' 여는 중'}`, `${tr(t.term.short)}: ${tr(door.name)} ${this.doors.isOpen(door.id) ? `already ${tr(door.verb.done)}` : 'opening'}`));
    }
  }
  /** 숫자 키 n → 해킹 목록 n번째를 고르고 바로 실행 */
  applyHackIndex(n) { const L = this.hackList(); if (this.mode === 'hack' && !this.viewing && L[n]) { this.hackSel = n; this.applyHack(L[n]); } }
  /** 휠: 해킹 창에서 고른 줄을 위아래로 (끝에서 반대쪽 끝으로) */
  selectHack(step) { if (this.mode !== 'hack' || !this.target) return; const n = this.hackList().length; this.hackSel = ((this.hackSel + step) % n + n) % n; }
  applyHack(id) {
    const t = this.target; if (!t || this.mode !== 'hack' || !id) return;
    if (t.kind === 'terminal') { this.say(lang(`${t.term.short}: 단말기 접속은 해킹 모드를 끄고 ${t.term.range} m 안에서`, `${tr(t.term.short)}: use terminals outside hack mode, within ${t.term.range} m`)); return; }
    if (this.room.hacks?.length === 0) return;   // 해킹 차단 시험실: 해킹 창이 없으므로 E·클릭·숫자도 아무 일 없음
    const r = this.hack.apply(id, t, this.hackCtx());
    if (r.ok) {
      this.burst = Math.max(this.burst, 0.6); this.cue('hackApply');
      this.hacksUsed++; this.talk({ name: 'hackOk', kind: t.kind, view: !!r.effect?.view });
      const tp = t.center(); this.mark('hack', { tx: tp.x, tz: tp.z, what: id, who: t.name });
      if (r.effect?.view) this.enterView(t, r.effect.duration);
      else this.say(lang(`${t.name} — ${r.stats.duration}초 강제 종료`, `${t.name} — shut down for ${r.stats.duration} s`));
    }
    else { this.say(`${t.name}: ${tr(r.reason)}`); if (r.reason.startsWith('처리 용량 부족')) this.talk('noCap'); }
  }
  itemName(id) { return this.room.items?.find(i => i.id === id)?.name ?? id; }

  // ---- 시점 보기 (해킹, 11/29): 그 감시 카메라의 눈으로 봄. 마우스 = 카메라 돌리기(회전 범위 안), E·Tab = 끝, duration(실제 초) 뒤 자동으로 끝 ----
  enterView(t, dur) {
    const c = t.dev, P = this.player;
    c.manual = { yaw: this.devices.sweepAngle(c, this.clock.world), pitch: 0 };   // 지금 보던 방향에서 시작 (튀지 않게)
    this.viewing = { t, cam: c, left: dur, dur, yaw0: P.yaw, pitch0: P.pitch };
    this.target = null;
  }
  exitView() {
    if (!this.viewing) return;
    this.viewing.cam.manual = null;   // 다시 원래 회전으로
    this.viewing = null; this.burst = Math.max(this.burst, 0.6);
  }
  /** 시점 보기 한 프레임 (실제 시간): 플레이어 마우스 움직임을 카메라 회전으로 옮기고, 플레이어 시점은 제자리에 */
  stepView(dt) {
    const v = this.viewing, P = this.player, c = v.cam, lim = Math.max(c.def.sweep || 0, 0.35);
    c.manual.yaw = THREE.MathUtils.clamp(c.manual.yaw + (P.yaw - v.yaw0), -lim, lim);
    c.manual.pitch = THREE.MathUtils.clamp(c.manual.pitch + (P.pitch - v.pitch0), -0.45, 0.35);
    P.yaw = v.yaw0; P.pitch = v.pitch0; P.sync();
    v.left -= dt;
    if (v.left <= 0) this.exitView();
  }

  // ---- 키패드 (11/29): 숫자 4자리 → 맞으면 문이 열림, 틀리면 거부음 + 처음부터 ----
  keypadKey(d) {
    const k = this.keypad; if (!k) return;
    k.entry += d; k.pressT = this.clock.real; this.cue('keypadKey');   // 숫자 하나마다 (11/29 본인: select_002)
    if (k.entry.length < 4) return;
    if (k.entry === this.password) {
      const door = this.doors.byId[k.term.opens];
      this.doors.open(door.id); this.cue('keypadOk'); this.keypad = null;   // 비밀번호 맞음 (11/29 본인: question_004)
      this.events.push({ type: 'open', door: door.name, done: door.verb.done, term: k.term.short, exit: false });
    } else { this.cue('deny'); this.kpWrong++; this.talk({ name: 'keypadWrong', n: this.kpWrong }); this.say(lang(`${k.term.short}: 비밀번호가 틀림`, `${tr(k.term.short)}: wrong passcode`)); k.entry = ''; this.kpErrT = this.clock.real; }   // kpErrT = 키패드 화면 'Err' (main.js)
  }
  keypadBack() { const k = this.keypad; if (k) { k.entry = k.entry.slice(0, -1); k.pressT = this.clock.real; } }
  /** 키패드 버튼 (11/30): 조준점 광선이 맞는 버튼 → 키 이름('0'–'9' · 'back' · 'C') 또는 null. 버튼 12개 광선–상자, 맞은 점까지 다른 상자에 가리면 null */
  keypadAim(fpCam) {
    const T = this.keypad?.term; if (!T?.keys) return null;
    T._kb ??= T.keys.map(k => new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...k.box[0]), new THREE.Vector3(...k.box[1]).multiplyScalar(2)));
    const ray = new THREE.Ray(fpCam.getWorldPosition(_eye), fpCam.getWorldDirection(_dir));
    let best = null, bd = Infinity;
    T._kb.forEach((b, i) => { const hit = ray.intersectBox(b, _hit); if (hit) { const d = hit.distanceTo(ray.origin); if (d < bd) { bd = d; best = i; _best.copy(hit); } } });
    if (best === null) return null;
    _best.addScaledVector(T.face, 0.02);   // 버튼 앞 2 cm 점까지 가림 확인 (문·소품 너머로 눌리지 않게)
    if (this.lightColliders().some(b => segmentHitsBox(_eye, _best, b, 0.02))) return null;
    return T.keys[best].key;
  }
  /** 매 프레임: 1인칭으로 키패드 앞 1.8 m 안이면 그 키패드를 '범위 안'으로(입력 유지), 벗어나거나 해킹 모드·시점 보기면 입력과 함께 비움 */
  updateKeypad(fpCam) {
    let T = null;
    if (this.mode === 'fp' && !this.viewing && !this.tut) {
      fpCam.getWorldPosition(_eye);
      for (const t of this.room.terminals) {
        if (t.kind !== 'keypad' || !t.keys || this.doors.isOpen(t.opens) || this.doors.byId[t.opens].opening) continue;
        _best.copy(t.pos).addScaledVector(t.face, 0.12); _best.y = t.aimY;
        if (_dir.subVectors(_eye, _best).dot(t.face) <= 0 || _eye.distanceTo(_best) > t.range) continue;   // 판 앞에서, 단말기와 같은 거리 안
        T = t; break;
      }
    }
    if (!T) { this.keypad = null; return; }
    if (this.keypad?.term !== T) this.keypad = { term: T, entry: '', hover: null, pressT: -9 };
    this.keypad.hover = this.keypadAim(fpCam);
  }
  /** 입력 중 = 범위 안에서 숫자가 남아 있거나 3초 안에 누름 (대사 XD4 '입력하는 동안에도 감시'·잡담 억제·발각 기록) */
  get kpBusy() { const k = this.keypad; return !!k && (k.entry.length > 0 || this.clock.real - k.pressT < 3); }
  /** 클릭: 조준한 버튼 누르기 (빈 곳 클릭은 아무 일 없음) */
  keypadPress() {
    const k = this.keypad; if (!k || !k.hover) return;
    k.pressT = this.clock.real;
    if (k.hover === 'back') { if (k.entry) { this.keypadBack(); this.cue('keypadKey'); } return; }
    if (k.hover === 'C') { if (k.entry) { k.entry = ''; this.cue('keypadKey'); } return; }
    this.keypadKey(k.hover);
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
      if (T.kind === 'pickup' && this.items.has(T.item)) continue;            // 이미 주운 물건
      const p = T.pos.clone().addScaledVector(T.face, T.kind === 'pickup' ? 0 : 0.12); p.y = T.aimY ?? 1.22;   // 화면(물건) 바로 앞 점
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
    // 발각 원인 기록 (대사 고르기 — dialogue/director.js): 무엇을 하던 중이었나, 해킹이 막 풀렸나, 앉았으면 살았나, 공중이었나 …
    {
      const P = this.player, L = lights[i], dev = L.src, w = this.clock.world, P0 = CONFIG.player;
      let crouchSafe = false;
      if (P.crouchT < 0.5 && P.onGround) {   // 같은 자리에서 앉은 자세(표본점 높이 × 앉은 키/선 키)였다면 이 장치가 봤을까
        const hs = CONFIG.detect.sampleHeights.map(h => h * P0.crouchHeight / P0.height);
        crouchSafe = expoEach([L], P.pos, this.lightColliders(), hs)[0] <= CONFIG.detect.minSeen;
      }
      this.deathCtx = {
        name: L.name, kind: dev.def.path ? 'drone' : 'cctv', pos: P.pos.clone(),
        keypad: this.kpBusy, viewing: !!this.viewing, hack: this.mode === 'hack', air: !P.onGround, crouchSafe,
        recentOn: dev.offUntil > 0 && w - dev.offUntil >= 0 && w - dev.offUntil <= 1.5,   // 강제 종료가 풀린 지 1.5초(세상 시간) 안
        exitOpen: this.exitOpen() && !!this.elevator?.active, lifeT: this.lifeT ?? 99, cp: !!this.checkpoint,
        sincePick: this.pickT != null ? this.lifeT - this.pickT : Infinity, warnT: this.riseT?.[i] ?? 0,
      };
      const D = this.deathCtx;
      this.mark('det', { who: L.name, cause: ['keypad', 'viewing', 'recentOn', 'crouchSafe', 'air', 'hack'].filter(k => D[k]).concat(D.kind === 'drone' ? ['drone'] : []) });
    }
    this.exitView(); this.keypad = null;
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
  /** fromStart: 체크포인트를 지우고 처음부터 (통과 화면의 '같은 시험실 다시'). 일시 정지 '재시작'은 체크포인트에서 */
  restartStage(keepDevices = false, fromStart = false) { if (!this.started) return; if (this.trace) this.trace.restarts++; if (fromStart) this.checkpoint = null; this.reset(false, keepDevices); }
  restart(keepDevices = false) { if (this.mode !== 'over') return; if (this.trace) this.trace.restarts++; this.reset(false, keepDevices); }
  /** 재시작 연출 중간: 장치를 처음 자리·상태로 (세상 시간 0의 자세) */
  resetDevices() { this.devices.reset(); this.devices.update(this.clock.world, 0); this.doors.reset(); this.applyCheckpointDoors(); this.elevator?.reset(); }
  /** 체크포인트에서 다시 할 때: 그때 열려 있던 문은 바로 열린 채로 */
  applyCheckpointDoors() { for (const id of this.checkpoint?.open ?? []) this.doors.setOpen(id); }
  /** 엘리베이터 연출 건너뛰기 (아무 키): 어두워지기 직전으로 */
  skipElevator() { if (this.elev && !this.elev.done) this.elev.t = Math.max(this.elev.t, ELEV.fade[0]); }
  /** 엘리베이터 연출 한 프레임 (실제 시간): 문 닫힘 → 칸·플레이어가 올라감(점점 빠르게) → 어두워짐 → 통과 화면 */
  stepElevator(dt) {
    const e = this.elev, P = this.player;
    P.canLook = false;   // 엘리베이터 연출 내내 시점 고정 (11/29 본인 요청 — 전에는 문 쪽으로 돌아선 뒤 마우스로 자유롭게)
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
    // 앉은 채 들어서면 일어섬 (11/29 본인 요청): 연출 중에는 몸 갱신(P.update)이 돌지 않아 crouch = false만으로는 키가 그대로였음 → 여기서 직접 (실제 시간)
    if (P.crouchT > 0) { P.crouch = false; P.crouchT = Math.max(0, P.crouchT - dt / CONFIG.player.crouchTime); }
    if (e.air > 0) { e.avy -= CONFIG.player.gravity * dt; e.air = Math.max(0, e.air + e.avy * dt); }   // 공중이었으면 중력으로 칸 바닥까지
    P.pos.y = e.y0 + y + e.air; P.vy = 0; P.onGround = e.air <= 0; P.sync();                  // 몸은 칸과 함께 (시점은 마우스로 계속 돌아감)
    if (k > 0 && k < 1) P.camera.position.y += Math.sin(e.t * 47) * 0.004 * (1 - k);   // 출발할 때 살짝 떨림
    e.fade = THREE.MathUtils.smoothstep(e.t, ELEV.fade[0], ELEV.fade[1]);
    if (!e.done && e.t >= ELEV.fade[1]) { e.done = true; this.events.push({ type: 'clear', dark: true }); }
  }

  /**
   * 전실(에어 샤워, 11/29 3스테이지 — 설계 기록 183·185번): 바깥 문이 열린 뒤 플레이어가 전실 안(box)에 들어서면
   *  ① 바깥 문 닫힘(되돌아갈 수 없음) → ② 다 닫히면 구역 교체(빛 세트·해킹 대상·감시 범위 지도) + 체크포인트 → ③ wait초 뒤 안쪽 문 열림
   *  양쪽 문이 동시에 열리지 않으므로 두 구역 빛이 한 화면에 함께 보이는 순간이 없음 → 빛 5개 상한 안에서 구역마다 5개씩
   */
  stepAirlock(dt) {
    const A = this.room.zones?.airlock; if (!A) return;
    const P = this.player;
    if (!this.air) {
      if (this.zone !== A.from || !this.doors.isOpen(A.outer) || !A.box.containsPoint(P.pos)) return;
      this.air = { t: 0, switched: false };
      this.doors.close(A.outer);
      this.cue('elevDoor', { pos: this.doors.byId[A.outer].center, rate: 0.88 });
      this.smoke = { t: 0, emitEnd: 1e9 };   // 소독 연기 (render/smoke.js) — 바깥 문이 닫히기 시작할 때부터 뿜음
      this.say(lang('에어 샤워 — 바깥 문 잠김 · 소독 중', 'Air shower — outer door locked · decontaminating')); this.talk('airStart');
      return;
    }
    const a = this.air; a.t += dt;
    if (!a.switched && this.doors.byId[A.outer].t <= 0) {
      a.switched = true; a.t = 0;
      this.setZone(A.to);
      this.checkpoint = { zone: A.to, ...A.checkpoint, open: this.doors.list.filter(d => d.id !== A.outer && d.t > 0).map(d => d.id).concat(A.inner) };
      this.hack.capacity = this.hack.max;   // 에어 샤워 = 쉼표: 처리 용량을 채워 클린룸에 들어감 (체크포인트와 같은 상태)
      this.say(lang('에어 샤워 소독 중… 클린룸 구역 — 처리 용량 회복', 'Decontaminating… clean room zone — capacity restored'));
    }
    // 안쪽 문이 열리기 1.2초 전에 분사를 멈춤 → 이미 나온 연기가 흩어지는 동안 문이 열림
    if (a.switched && this.smoke && this.smoke.emitEnd > 1e8 && a.t >= (A.wait ?? 2.5) - 1.2) this.smoke.emitEnd = this.smoke.t;
    if (a.switched && a.t >= (A.wait ?? 2.5)) {
      this.doors.open(A.inner); this.cue('elevDoor', { pos: this.doors.byId[A.inner].center }); this.talk('airDone');
      this.air = null;
    }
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
    // 결정 D5(11/26 변경): 해킹 모드에서도 이동 — 속도는 세상 시간 배율만큼. 키패드 입력·시점 보기 중에는 몸이 멈춤(11/29)
    P.canMove = this.mode !== 'clear' && this.started && !this.viewing && !this.tut && !this.labBusy;   // labBusy = 실험실 원리 노트·조정 콘솔 화면을 연 동안   // 튜토리얼: 몸은 멈춤, 시점·Tab만
    P.canLook = this.mode !== 'clear' && !(this.tut && !this.tut.lookOk);   // 튜토리얼: V7('카메라를 잠깐 바라봐')부터 시점이 풀림 (11/30 본인 — 전에는 해킹 모드를 켜면 바로)   // 결정 D1: 해킹 모드에서도 시점은 돌아감(조준점으로 고르기). 시점 보기 중에는 마우스가 카메라를 돌림
    //  빈 공간 튜토리얼: 해킹 모드를 처음 켤 때까지 시점 고정 (11/29 본인 요청 — 시범 카메라가 화면 위쪽 가운데에 보이는 시작 시점 그대로)
    P.update(dt, this.clock.scale);                     // 몸(이동·앉기·중력)은 세상 시간 배율을 따름 (지난 프레임 배율, 차이 1프레임)
    if (this.viewing) this.stepView(dt);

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
    if (this.mode !== 'clear' && this.started && !this.tut) {   // 튜토리얼(빈 공간)에서는 발각 없음
      const D = CONFIG.detect;
      const seen = exposureEach(lights, P.pos, this.lightColliders(), P.sampleHeights());   // 앉으면 표본점이 낮아짐
      let full = -1, top = 0, topAmt = 0, who = -1;
      this.lifeT = (this.lifeT ?? 0) + dt;
      // 경로 기록 0.25초마다 (결과 보고서 지도)
      if (this.trace && !this.tut && (this.traceT += dt) >= 0.25) { this.traceT = 0; this.trace.segs.at(-1).push([+P.pos.x.toFixed(2), +P.pos.z.toFixed(2)]); }
      if (this.trace && this.expo > this.trace.maxExpo) this.trace.maxExpo = this.expo;
      lights.forEach((L, i) => {
        const a = seen[i], e = this.expoBy[i] ?? 0;
        this.riseT[i] = a > D.minSeen ? (this.riseT[i] ?? 0) + dt : 0;   // 경고음(노출 게이지가 오르는 소리)이 이어진 실제 시간
        let n = a > D.minSeen ? Math.min(1, e + wdt * D.rise * (D.riseBase + a)) : Math.max(0, e - wdt * D.fall);
        if (this.noDetect) n = Math.min(n, 0.95);   // 실험실 '발각 끄기'(11/30 조정 콘솔): 게이지는 그대로 보이되 가득 차지 않음
        this.expoBy[i] = n;
        if (n >= 1 && full < 0) full = i;
        if (n > top) top = n;
        if (a > topAmt) { topAmt = a; who = i; }
      });
      this.expo = top; this.expoAmt = topAmt; this.expoWho = who;
      if (full >= 0) { this.die(full, lights, fpCam); return lights; }
      this.stepAirlock(dt);
      if (this.smoke) { this.smoke.t += wdt; if (this.smoke.t > this.smoke.emitEnd + 2.0) this.smoke = null; }   // 연기는 세상 시간 (해킹 모드면 느리게)
      if (this.exitOpen() && this.room.exit.box.containsPoint(P.pos)) {
        this.mode = 'clear'; this.clearTime = this.clock.real; this.target = null; this.clearExpo = this.expo;   // 아슬아슬하게 탔나 (대사 XC3)
        // 엘리베이터 출구: 들어선 순간 통과 확정(감시 판정 끝) → 문 닫힘·올라감 연출 뒤에 통과 화면 (11/27 본인 요청)
        if (this.elevator?.active) {
          // 공중(점프 중)에 들어서도 칸 바닥으로 내려옴 (11/29 본인: 공중에 멈춘 채 올라갔음) — y0 = 발밑 바닥, air = 그 위 높이·vy로 계속 떨어짐
          const g = P.groundAt(P.pos.x, P.pos.z, P.pos.y), y0 = Number.isFinite(g) ? g : 0;
          this.elev = { t: 0, y0, air: Math.max(0, P.pos.y - y0), avy: P.vy, fade: 0, done: false, x0: P.pos.x, z0: P.pos.z, yaw0: P.yaw, pitch0: P.pitch };
          this.doors.close(this.room.exit.door); P.crouch = false;
          this.cue('elevDoor', { pos: this.doors.byId[this.room.exit.door].center, rate: 0.88 });   // 닫힘은 조금 낮게
        }
        else this.events.push({ type: 'clear' });
      }
    }
    this.alarm = Math.max(0, this.alarm - dt * 1.2);

    // 조준: 해킹 모드는 감시 장치, 1인칭은 단말기
    const T = this.targets();
    if (this.viewing) { T.forEach(t => { t.sel = false; }); this.target = null; }   // 시점 보기 중: 고르기·분석 멈춤
    else if (this.mode === 'hack') {
      this.target = updateTargets(T, fpCam, this.room.colliders, this.target);
      // 분석: 같은 대상을 analyzeTime(실제 시간) 동안 계속 조준 → 완료. 조준을 떼면 진행이 처음부터
      for (const t of T) {
        if (t !== this.target || t.dev.analyzed) { if (t !== this.target) t.dev.aimT = 0; continue; }
        t.dev.aimT = (t.dev.aimT ?? 0) + dt;
        if (t.dev.aimT >= CONFIG.hack.analyzeTime) {
          t.dev.analyzed = true;
          this.say(t.kind === 'terminal' ? lang(`${t.term.short} 스캔 완료 — 해킹 모드에서 ${t.door.name}까지 연결 경로 표시`, `${tr(t.term.short)} scanned — route to ${tr(t.door.name)} shown in hack mode`)
            : lang(`${t.name} 분석 완료 — 해킹 모드에서 감시 범위 표시`, `${t.name} analyzed — coverage shown in hack mode`));
        }
      }
    }
    else { T.forEach(t => { t.sel = false; t.avail = 1; }); this.target = this.mode === 'fp' && !this.tut ? this.aimTerminal(fpCam) : null; }
    this.updateKeypad(fpCam);   // 키패드: 범위 안·조준한 버튼 (main.js가 강조 테두리·화면 글자)
    return lights;
  }
}
