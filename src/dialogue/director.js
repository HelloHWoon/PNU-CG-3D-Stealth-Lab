// [MINE] 대사 연출 (11/29, 설계 기록 193번): 게임 상태를 보고 언제 어떤 대사를 낼지 정함 + 화면 키 안내 (대사표 v1.0의 '시점' 칸)
//  규칙 코드(game/test.js)는 '무슨 일이 있었는가'만 run.talks에 넣고(talk) 여기서 꺼냄 — 소리(run.sfx)와 같은 방식, 규칙과 대사가 섞이지 않음.
//  상태로 알 수 있는 것(단말기를 처음 바라봄, 해킹 모드에서 처음 CCTV 조준, 드론이 처음 화면에 들어옴, 게임 오버, 엘리베이터 출발)은 여기서 직접 봄.
//  · 스테이지 안 대사는 판마다 한 번(once) — 체크포인트·발각 뒤 다시 해도 되풀이 안 함. 스테이지를 새로 불러오면(resetStage) 다시
//  · 발각·통과 줄은 대기열을 끊고 먼저(front)
//  · 키는 음성·자막에 넣지 않고 화면 안내로 따로 (본인 결정): [Tab] 해킹 모드(기존 #tabHint), [C] 앉기(#keyHint), [Space] 건너뛰기(#skipHint)
//
// 1스테이지 빈 공간 튜토리얼 (본인 구상: 아무것도 없는 공간에서 연구원이 대사로 알려 주고, 끝날 즈음 맵 생성 — [Space]로 건너뛰기)
//  V1 → V2 → 시범 카메라 나타남 → V3 → V4 → V5(+ [Tab] 안내) → 해킹 모드를 켤 때까지 기다림(6초 지나면 V5b + 안내 깜빡임)
//  → V6 → V7 → 시범 카메라 분석 완료(또는 4초) → V8 → V9 → 끝(main.js가 해킹 모드를 끄고 맵 생성 연출 시작)
import * as THREE from 'three';
import { segmentHitsBox } from '../stealth/detect.js';

const $ = (id) => document.getElementById(id);
const TUT = [
  { say: 'V1', wait: 1.0 }, { say: 'V2' },
  { act: 'showCam' }, { say: 'V3', wait: 0.7 }, { say: 'V4' },
  { say: 'V5', skipIf: (r) => r.mode === 'hack', tab: true },
  { act: 'tab' },
  { until: (r) => r.mode === 'hack' || r.hackMix > 0.5, nagAfter: 6, nag: 'V5b' },
  { say: 'V6' }, { say: 'V7' },
  { until: (r) => r.devices.targets().some(t => t.dev.analyzed), timeout: 4 },
  { say: 'V8' }, { say: 'V9' },
  { act: 'end' },
];
const DEATH = ['D1', 'D2', 'D3', 'D4'];
const v = new THREE.Vector3(), eye = new THREE.Vector3();

export class Director {
  constructor(radio, { onTutEnd }) {
    this.radio = radio; this.onTutEnd = onTutEnd;
    this.done = new Set(); this.tut = null; this.lastDeath = null;
    this.prevMode = null; this.prevElev = null; this.seeT = 0;
    this.hint = null;   // { text, until(실제 초), done(run) } — [C] 앉기
    this.el = { key: $('keyHint'), skip: $('skipHint'), tab: $('tabHint') };
  }
  /** 스테이지를 새로 불러옴 (새 게임·다음 시험실·이어하기·실험실·메인 메뉴): 대사·안내 초기화 */
  resetStage() {
    this.radio.clear(); this.done.clear(); this.tut = null; this.hint = null;
    this.prevMode = null; this.prevElev = null;
    this.el.key.hidden = true; this.el.skip.hidden = true;
  }
  /** 판마다 한 번만 */
  once(id, opts) { if (this.done.has(id)) return false; this.done.add(id); this.radio.say(id, opts); return true; }

  // ---- 빈 공간 튜토리얼 ----
  startTut(run) {
    this.tut = { i: 0, waiting: false, ut: 0, nagged: false, t: 0, ending: false };
    run.tut = { camK: 0, camOn: false, tabShown: false };
  }
  /** [Space]: 0.5초 뒤부터 (시작하자마자 누른 키로 실수로 넘어가지 않게) */
  skipTut(run) {
    if (!this.tut || this.tut.ending || this.tut.t < 0.5) return false;
    this.radio.clear(); this.endTut(run); return true;
  }
  endTut(run) {
    if (!this.tut || this.tut.ending) return;
    this.tut.ending = true; this.el.skip.hidden = true;
    this.tut = null;
    this.onTutEnd(run);
  }
  stepTut(dt, run) {
    const T = this.tut; T.t += dt;
    if (run.tut?.camOn) run.tut.camK = Math.min(1, run.tut.camK + dt / 0.6);
    while (this.tut && !T.waiting && T.i < TUT.length) {
      const s = TUT[T.i];
      if (s.say) {
        if (s.skipIf?.(run)) { T.i++; continue; }
        T.waiting = true;
        this.radio.say(s.say, { wait: s.wait ?? 0, onStart: s.tab ? () => { run.tut.tabShown = true; } : null, onEnd: () => { T.waiting = false; T.i++; } });
        return;
      }
      if (s.act === 'showCam') { run.tut.camOn = true; T.i++; continue; }
      if (s.act === 'tab') { run.tut.tabShown = true; T.i++; continue; }
      if (s.act === 'end') { this.endTut(run); return; }
      if (s.until) {
        if (s.until(run)) { T.i++; T.ut = 0; T.nagged = false; continue; }
        T.ut += dt;
        if (s.nag && !T.nagged && T.ut >= s.nagAfter) { T.nagged = true; this.radio.say(s.nag); this.blinkTab(); }
        if (s.timeout && T.ut >= s.timeout) { T.i++; T.ut = 0; continue; }
        return;
      }
    }
  }
  blinkTab() { const e = this.el.tab; e.classList.remove('blink'); void e.offsetWidth; e.classList.add('blink'); }

  /**
   * 매 프레임 (실제 시간). ctx = { playing(게임 화면·일시 정지 아님), cam, campaign(캠페인 스테이지인가), last(캠페인 마지막 스테이지인가) }
   */
  update(dt, run, ctx) {
    if (!ctx.playing) return;
    this.radio.update(dt);
    const talks = run.talks.splice(0);
    if (this.tut && !run.tut) { this.tut = null; this.radio.clear(); }   // 튜토리얼 중 일시 정지 '재시작' 등으로 규칙이 처음 상태가 됨 → 튜토리얼 그만
    this.el.skip.hidden = !this.tut;
    if (this.tut) { this.stepTut(dt, run); return; }
    const id = run.room.id, P = run.player;

    // 발각 → 게임 오버 화면: 해킹 모드를 이 스테이지에서 한 번도 안 켰으면 D5 먼저 (같은 줄 연달아 안 나옴)
    if (run.mode === 'over' && this.prevMode !== 'over') {
      let pick = !run.hackUsedOnce && this.lastDeath !== 'D5' ? 'D5' : null;
      if (!pick) { const pool = DEATH.filter(d => d !== this.lastDeath); pick = pool[Math.floor(Math.random() * pool.length)]; }
      this.lastDeath = pick; this.radio.say(pick, { front: true, wait: 0.3 });
    }
    // 엘리베이터 출발(통과 확정): 캠페인만. 마지막 스테이지는 E1·E2, 아니면 그 스테이지 발각 0회 = C1 / 아니면 C2
    if (run.elev && !this.prevElev && ctx.campaign) {
      if (ctx.last) { this.radio.say('E1', { front: true, wait: 0.6 }); this.radio.say('E2'); }
      else this.radio.say(run.detections - (run.detStart ?? 0) === 0 ? 'C1' : 'C2', { front: true, wait: 0.6 });
    }
    this.prevMode = run.mode; this.prevElev = run.elev;

    const play = run.mode === 'fp' || run.mode === 'hack';
    for (const k of talks) {
      if (k === 'title') {   // 생성 연출이 끝나고 큰 제목이 뜬 뒤
        if (id === 'STAGE 1') this.once('M1', { wait: 3.0, onStart: () => this.showHint('<b>[C]</b>&nbsp; 앉기', 8, () => P.crouch) });
        if (id === 'STAGE 2') { this.once('S2-1', { wait: 2.4 }); this.once('S2-2'); this.once('S2-3'); }
        if (id === 'STAGE 3') { this.once('S3-1', { wait: 2.4 }); this.once('S3-2'); }
      }
      if (k === 'exitOpen' && id === 'STAGE 1') this.once('M3');
      if (k === 'noCap') this.once('S2-5');
      if (k === 'readerDenied') this.once('S3-4');
      if (k === 'pickup') this.once('S3-5');
      if (k === 'keypadWrong') this.once('S3-6');
      if (k === 'airStart') { this.once('S3-7'); this.once('S3-8'); }
      if (k === 'airDone') this.once('S3-9');
    }
    if (play && id === 'STAGE 1' && run.mode === 'fp' && run.target?.type === 'terminal') this.once('M2');
    if (play && id === 'STAGE 3' && run.mode === 'hack' && run.target?.kind === 'cctv') this.once('S3-3');
    // 드론이 처음 화면에 들어옴 (2스테이지): 0.2초마다 — 화면 안 + 22 m 안 + 눈에서 직접 보임(빛 판정과 같은 상자)
    if (play && id === 'STAGE 2' && !this.done.has('S2-4') && (this.seeT -= dt) <= 0) {
      this.seeT = 0.2;
      ctx.cam.getWorldPosition(eye);
      const C = run.lightColliders();
      for (const d of run.devices.drones) {
        const p = d.g.position; v.copy(p).project(ctx.cam);
        if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95 || p.distanceTo(eye) > 22) continue;
        if (C.some(b => segmentHitsBox(eye, p, b))) continue;
        this.once('S2-4'); break;
      }
    }
    // [C] 앉기 안내: 한 번 앉거나 시간이 지나면 사라짐
    const h = this.hint;
    if (h && (performance.now() > h.until || h.done())) { this.hint = null; this.el.key.hidden = true; }
    if (this.hint) this.el.key.classList.toggle('up', !this.el.tab.hidden);   // [Tab] 안내와 겹치면 위로
  }
  showHint(html, sec, done) {
    this.hint = { until: performance.now() + sec * 1000, done };
    this.el.key.innerHTML = html; this.el.key.hidden = false;
  }
}
