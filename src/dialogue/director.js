// [MINE] 대사 연출 (11/29, 설계 기록 193·195번): 게임 상태를 보고 언제 어떤 대사를 낼지 정함 + 화면 키 안내 (대사표 v1.1의 '시점' 칸)
//  규칙 코드(game/test.js)는 '무슨 일이 있었는가'만 run.talks에 넣고(talk) 여기서 꺼냄 — 소리(run.sfx)와 같은 방식, 규칙과 대사가 섞이지 않음.
//  상태로 알 수 있는 것(단말기를 처음 바라봄, CCTV 첫 조준, 드론이 처음 화면에 들어옴, 시점 보기로 화이트보드를 봄, 게임 오버, 엘리베이터 출발,
//  가만히 있음, 아슬아슬하게 벗어남 …)은 여기서 직접 봄.
//  · 스테이지 안 대사는 판마다 한 번(once) — 체크포인트·발각 뒤 다시 해도 되풀이 안 함. 스테이지를 새로 불러오면(resetStage) 다시
//  · 발각·통과 줄은 대기열을 끊고 먼저(front). 상황 대사는 3초 안에 시작 못 하면 버림(expire)
//  · 잡담(X6·XP1·XP2·XH4)은 30초에 한 줄 이하, 노출 게이지가 오르는 동안에는 안 함
//  · 키는 음성·자막에 넣지 않고 화면 안내로 따로 (본인 결정): [Tab] 해킹 모드(#tabHint), [C] 앉기·[E] 단말기 접속(#keyHint), [Space] 건너뛰기(#skipHint)
//
// 게임 오버 대사 우선순위 (본인 결정 11/29: D5 0순위, 발각 누적이 상황 대사보다 먼저) — 한 줄만, 최근 2줄은 다시 안 나옴
//  0 D5(이 스테이지에서 해킹 모드를 한 번도 안 켬, 연달아는 안 함) → 1 발각 누적 XM(그 스테이지 3·5·…·17번째)
//  → 2 행동 중(키패드 XD4·시점 보기 XD5) → 3 해킹이 막 풀림(XD1·XD1b 번갈아) → 4 앉았으면 살았음(XD2) → 5 공중(XD3)
//  → 6 드론(X8)·해킹 모드 중(X7) → 7 체크포인트 직후(XD10)·시작 직후(X10)·출구 열린 뒤(X1·X2 번갈아)·카드키 직후(XD9)
//  → 8 경고음 무시(XD6) → 9 같은 자리 3번째(XD8)·같은 카메라 3번 연속(XD7) → 10 기본(1~2번째: D1~D4 + 스테이지별 / 3번째부터 절반은 비꼬기 D6~D9)
//
// 1스테이지 빈 공간 튜토리얼 (본인 구상: 아무것도 없는 공간에서 연구원이 대사로 알려 주고, 끝날 즈음 맵 생성 — [Space]로 건너뛰기)
//  V1 → V2 → 시범 카메라 나타남 → V3 → V4 → V5(+ [Tab] 안내, 이미 해킹 모드를 켰으면 XP6·XP6r) → 해킹 모드를 켤 때까지(6초 지나면 V5b + 안내 깜빡임)
//  → V6 → V7 → 시범 카메라 분석 완료까지 기다림(11/30 본인: 전에는 4초 뒤 그냥 넘어감 — 8초 지나면 V7b + 화면 안내, 해킹 모드를 끄면 바로 안내)
//  → V8 → V9 → 끝(main.js가 해킹 모드를 끄고 맵 생성 연출 시작). 건너뛰면 XP7
// 해킹 처음 배울 때 (11/30 본인): 설명 대사(S2-2 강제 종료·S3-3 시점 보기)가 끝나면 화면 안내(어떻게 하는지), 처음 성공하면 칭찬(XG1·XG2)
import * as THREE from 'three';
import { segmentHitsBox } from '../stealth/detect.js';
import { L } from '../i18n.js';
import { kbd, kbdRaw } from '../input/keymap.js';

const $ = (id) => document.getElementById(id);
const TUT = [
  { say: 'V1', wait: 1.0 }, { say: 'V2' },
  { act: 'showCam' }, { say: 'V3', wait: 0.7 }, { say: 'V4' },
  { say: 'V5', early: true, tab: true },
  { act: 'tab' },
  { until: (r) => r.mode === 'hack' || r.hackMix > 0.5, nagAfter: 6, nag: 'V5b' },
  { say: 'V6' }, { say: 'V7', look: true },
  { until: (r) => r.devices.targets().some(t => t.dev.analyzed), nagAfter: 8, nag: 'V7b', hint: 'scan' },
  { say: 'V8' }, { say: 'V9' },
  { act: 'end' },
];
const BASE_DEATH = ['D1', 'D2', 'D3', 'D4'];
const SARCASM = ['D6', 'D7', 'D8', 'D9'];   // 그 스테이지 3번째 발각부터 (D6 '카메라들이 널 좋아하네'는 감시 카메라에 들켰을 때만)
const STAGE_DEATH = { 'STAGE 1': ['DS1a', 'DS1b'], 'STAGE 2': ['DS2a', 'DS2b'], 'STAGE 3': ['DS3a', 'DS3b'] };
const STAGE_RESTART = { 'STAGE 1': ['R1a', 'R1b'], 'STAGE 2': ['R2a', 'R2b'], 'STAGE 3': ['R3a', 'R3b'] };   // R3a는 체크포인트(클린룸)에서 다시 할 때만
const CHAT_GAP = 30, EXPIRE = 3;
const v = new THREE.Vector3(), eye = new THREE.Vector3();
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Director {
  constructor(radio, { onTutEnd }) {
    this.radio = radio; this.onTutEnd = onTutEnd;
    this.tut = null; this.lastDeath = null;
    this.el = { key: $('keyHint'), skip: $('skipHint'), tab: $('tabHint') };
    this.resetStage();
  }
  /** 스테이지를 새로 불러옴 (새 게임·다음 시험실·이어하기·실험실·메인 메뉴): 대사·안내·스테이지 기록 초기화 */
  resetStage() {
    this.radio.clear(); this.tut = null; this.hint = null;
    this.done = new Set(); this.recent = []; this.alts = {};
    this.deaths = [];             // 이 스테이지 발각 기록 [{ pos, name }] (같은 자리·같은 카메라)
    this.restarts = 0; this.restartUsed = new Set();
    this.prevMode = null; this.prevElev = null; this.seeT = 0; this.boardT = 0;
    this.lastChat = -1e9; this.xh2At = -1e9; this.closeN = 0; this.peak = false; this.combo = 0; this.airCombo = 0;
    this.nag = { term: null, t: 0, seen: false }; this.idle = 0; this.idlePos = null; this.hackT = 0; this.elevWait = 0;
    if (this.el.key) { this.el.key.hidden = true; this.el.skip.hidden = true; }
  }
  /** 판마다 한 번만 */
  once(id, opts) { if (this.done.has(id)) return false; this.done.add(id); this.radio.say(id, opts); return true; }
  /** 상황 대사: 판마다 한 번 + 3초 안에 못 나오면 버림 */
  react(id, opts = {}) { return this.once(id, { expire: EXPIRE, ...opts }); }
  /** 잡담: 30초에 한 줄 이하, 노출 게이지가 오르는 중이면 안 함 */
  chat(id, run, { repeat = false } = {}) {
    const now = performance.now() / 1000;
    if (now - this.lastChat < CHAT_GAP || run.expoAmt > 0.02 || this.radio.busy) return false;
    if (!repeat && this.done.has(id)) return false;
    this.done.add(id); this.lastChat = now; this.radio.say(id, { expire: EXPIRE }); return true;
  }
  /** 같은 상황의 대사 둘을 번갈아 (처음엔 무작위) */
  alt(a, b) { const last = this.alts[a]; return last === a ? b : last === b ? a : (Math.random() < 0.5 ? a : b); }

  // ---- 빈 공간 튜토리얼 ----
  startTut(run) {
    this.tut = { i: 0, waiting: false, ut: 0, nagged: false, t: 0, ending: false };
    run.tut = { camK: 0, camOn: false, tabShown: false };
  }
  /** [Space]: 0.5초 뒤부터 (시작하자마자 누른 키로 실수로 넘어가지 않게) → XP7 */
  skipTut(run) {
    if (!this.tut || this.tut.ending || this.tut.t < 0.5) return false;
    this.radio.clear(); run.tutSkipped = true; this.endTut(run);
    this.radio.say('XP7', { wait: 0.3 });
    return true;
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
        T.waiting = true;
        const next = () => { T.waiting = false; T.i++; };
        // V5 차례에 이미 해킹 모드를 켰으면 (성질 급한 로봇) V5 대신 XP6 → XP6r
        if (s.early && run.hackUsedOnce) { this.radio.say('XP6', { onStart: () => { run.tut.tabShown = true; } }); this.radio.say('XP6r', { onEnd: next }); return; }
        this.radio.say(s.say, { wait: s.wait ?? 0, onStart: s.tab ? () => { run.tut.tabShown = true; } : s.look ? () => { run.tut.lookOk = true; } : null, onEnd: next });
        return;
      }
      if (s.act === 'showCam') { run.tut.camOn = true; T.i++; continue; }
      if (s.act === 'tab') { run.tut.tabShown = true; T.i++; continue; }
      if (s.act === 'end') { run.tutDone = true; this.endTut(run); return; }
      if (s.until) {
        if (s.until(run)) { T.i++; T.ut = 0; T.nagged = false; if (s.hint) this.hideHint(); continue; }
        T.ut += dt;
        if (s.nag && !T.nagged && T.ut >= s.nagAfter) { T.nagged = true; this.radio.say(s.nag); if (!s.hint) this.blinkTab(); }
        // 분석 기다리는 중: 재촉한 뒤, 또는 해킹 모드를 꺼 버렸으면 바로 화면 안내 (해킹 모드에서 카메라를 바라봐야 분석됨)
        if (s.hint === 'scan' && !this.hint && (T.nagged || run.mode !== 'hack')) this.showHint(() => run.mode === 'hack'
          ? L('카메라를 화면 가운데에 두고 기다리기 — 분석', 'Keep the camera in the center — analyzing')
          : `${kbd('hack')}&nbsp; ${L('해킹 모드 → 카메라 바라보기', 'Hack mode → look at the camera')}`, 1e4, () => false);
        if (s.timeout && T.ut >= s.timeout) { T.i++; T.ut = 0; continue; }
        return;
      }
    }
  }
  blinkTab() { const e = this.el.tab; e.classList.remove('blink'); void e.offsetWidth; e.classList.add('blink'); }

  // ---- 게임 오버 대사 고르기 (우선순위는 위 머리말) ----
  pickDeath(run) {
    const c = run.deathCtx ?? {}, n = run.detections - (run.detStart ?? 0), id = run.room.id, cam = c.kind === 'cctv';
    // 같은 자리(3 m) 앞선 발각 수 · 같은 카메라 연속 횟수 (이번 발각 포함 전에 셈)
    const near = c.pos ? this.deaths.filter(d => d.pos.distanceTo(c.pos) < 3).length : 0;
    const last2 = this.deaths.slice(-2), sameCam = cam && last2.length === 2 && last2.every(d => d.name === c.name);
    if (c.pos) this.deaths.push({ pos: c.pos, name: c.name });
    const C = [];
    if (!run.hackUsedOnce && this.lastDeath !== 'D5') C.push('D5');
    if (n >= 3 && n <= 17 && n % 2 === 1) C.push(`XM${n}`);
    if (c.keypad) C.push('XD4');
    if (c.viewing) C.push('XD5');
    if (c.recentOn) C.push(this.alt('XD1', 'XD1b'));
    if (c.crouchSafe) C.push('XD2');
    if (c.air) C.push('XD3');
    if (c.kind === 'drone') C.push('X8');
    if (c.hack) C.push('X7');
    if (c.lifeT < 5) C.push(c.cp ? 'XD10' : 'X10');
    if (c.exitOpen) C.push(this.alt('X1', 'X2'));
    if (c.sincePick < 10) C.push('XD9');
    if (c.warnT >= 2.5) C.push('XD6');
    if (near >= 2 && !this.done.has('XD8')) C.push('XD8');
    if (sameCam && !this.done.has('XD7')) C.push('XD7');
    let line = C.find(x => x === 'D5' || x.startsWith('XM') || !this.recent.includes(x));
    if (!line) {
      const sarc = SARCASM.filter(x => (x !== 'D6' || cam) && !this.recent.includes(x));
      const base = [...BASE_DEATH, ...(STAGE_DEATH[id] ?? [])].filter(x => !this.recent.includes(x));
      line = n >= 3 && sarc.length && Math.random() < 0.5 ? pick(sarc) : pick(base.length ? base : BASE_DEATH);
    }
    if (line === 'XD8') this.done.add('XD7');   // 같은 자리·같은 카메라는 대개 함께 일어남 → 한 번만
    if (line === 'XD8' || line === 'XD7') this.done.add(line);
    for (const [a, b] of [['XD1', 'XD1b'], ['X1', 'X2']]) if (line === a || line === b) this.alts[a] = line;
    this.recent = [...this.recent, line].slice(-2); this.lastDeath = line;
    return line;
  }
  /** 재시작(게임 오버의 재시작·일시 정지의 재시작) — main.js가 부름. 그 스테이지 재시작 1~3번째만, 발각 대사가 아직 나오는 중이면 생략 */
  onRestart(run, campaign) {
    this.restarts++;
    // 발각 대사가 아직 나오는 중이면 생략 (처음 계획 '끝난 뒤 4초 안이면 생략'은 게임 오버 화면에서 곧바로 재시작하는 보통 경우에 거의 항상 걸려 재시작 대사가 사실상 안 나왔음 — 헤드리스 확인)
    if (!campaign || this.restarts > 3 || this.radio.busy || this.radio.sinceEnd() < 0.5) return;
    const id = run.room.id;
    const pool = [...(STAGE_RESTART[id] ?? []).filter(x => x !== 'R3a' || run.checkpoint), 'R0a', 'R0b'].filter(x => !this.restartUsed.has(x));
    if (!pool.length) return;
    const line = run.checkpoint && id === 'STAGE 3' && pool.includes('R3a') ? 'R3a' : pick(pool);
    this.restartUsed.add(line); this.radio.say(line, { wait: 0.8 });
  }

  /**
   * 매 프레임 (실제 시간). ctx = { playing(게임 화면·일시 정지 아님), cam, campaign(캠페인 스테이지인가), last(캠페인 마지막 스테이지인가), intro }
   */
  update(dt, run, ctx) {
    if (!ctx.playing) return;
    this.radio.update(dt);
    const talks = run.talks.splice(0);
    if (this.tut && !run.tut) { this.tut = null; this.radio.clear(); }   // 튜토리얼 중 일시 정지 '재시작' 등으로 규칙이 처음 상태가 됨 → 튜토리얼 그만
    this.el.skip.hidden = !this.tut;
    if (this.tut) { const h = `${kbd('jump')}&nbsp; ${L('건너뛰기', 'Skip')}`; if (this.el.skip._h !== h) { this.el.skip._h = h; this.el.skip.innerHTML = h; } }
    if (this.tut) { this.stepTut(dt, run); this.tickHint(); return; }
    const id = run.room.id, P = run.player, n = run.detections - (run.detStart ?? 0);
    if (run.mode !== 'hack') this.combo = 0;            // 연달아 끄기 셈: 해킹 모드를 끄면 처음부터
    if (P.onGround) this.airCombo = 0;                  //   공중 연달아: 땅에 닿으면 처음부터

    // 발각 → 게임 오버 화면
    if (run.mode === 'over' && this.prevMode !== 'over') { this.radio.say(this.pickDeath(run), { front: true, wait: 0.3 }); this.peak = false; }
    // 엘리베이터 출발(통과 확정): 캠페인만. 고른 줄은 run.clearLine (결과 보고서의 '연구원 소견') XC3 아슬아슬 → XC1 많이 죽고 통과 → XC2 해킹 없이 → C1 발각 0 → C2. 마지막 스테이지는 E1 + (XC 또는 E2)
    if (run.elev && !this.prevElev && ctx.campaign) {
      const xc = run.clearExpo >= 0.7 ? 'XC3' : n >= 5 ? 'XC1' : (id !== 'STAGE 1' && run.hacksUsed === 0) ? 'XC2' : null;
      // 결과 보고서 '연구원 소견'은 모든 스테이지가 같은 규칙(XC → C1/C2) — 11/30 본인: 3스테이지만 'E1 전 단계 통과'로 고정돼 있었음. 대사(음성)는 E1 + (XC 또는 E2) 그대로
      if (ctx.last) { this.radio.say('E1', { front: true, wait: 0.6 }); this.radio.say(xc ?? 'E2'); run.clearLine = xc ?? (n === 0 ? 'C1' : 'C2'); }
      else { run.clearLine = xc ?? (n === 0 ? 'C1' : 'C2'); this.radio.say(run.clearLine, { front: true, wait: 0.6 }); }
    }
    this.prevMode = run.mode; this.prevElev = run.elev;

    const play = (run.mode === 'fp' || run.mode === 'hack') && !ctx.intro;
    for (const k of talks) {
      const t = typeof k === 'string' ? { name: k } : k;
      switch (t.name) {
        case 'title':   // 생성 연출이 끝나고 큰 제목이 뜬 뒤
          if (id === 'STAGE 1') this.once('M1', { wait: 3.0, onStart: () => this.showHint(() => `${kbd('crouch')}&nbsp; ${L('앉기', 'Crouch')}`, 8, () => P.crouch) });
          // S2-2(강제 종료 설명)가 끝나면 어떻게 하는지 화면 안내 — 처음 해킹할 때까지(최대 20초)
          if (id === 'STAGE 2') { this.once('S2-1', { wait: 2.4 }); this.once('S2-2', { onEnd: () => this.showHint(() => this.howTo(run, 'shutdown'), 20, () => run.hacksUsed > 0) }); this.once('S2-3'); }
          if (id === 'STAGE 3') { this.once('S3-1', { wait: 2.4 }); this.once('S3-2'); }
          break;
        case 'exitOpen': if (id === 'STAGE 1') this.once('M3'); break;
        case 'noCap': if (performance.now() / 1000 - this.xh2At > 20) this.react('S2-5'); break;   // '용량 바닥'(XH2) 직후면 같은 말이라 생략
        case 'readerDenied': this.react('S3-4'); break;
        case 'pickup': this.react('S3-5'); break;
        case 'keypadWrong':   // 봤으면 X3, 안 봤으면 S3-6, 3번째 오답은 X4
          if (t.n === 3) this.react('X4');
          else if (run.sawCode) this.react('X3');
          else this.react('S3-6');
          break;
        case 'airStart': this.once('S3-7'); this.once('S3-8'); break;
        case 'airDone': this.once('S3-9'); break;
        case 'termAgain': this.react('XP3'); break;
        case 'hackOk':
          // 처음 해 본 해킹 칭찬 (11/30 본인, 그 해킹을 배우는 스테이지에서만): 강제 종료 = 2스테이지 XG1, 시점 보기 = 3스테이지 XG2
          //  우선순위: 칭찬 먼저 → 드론이면 XH3가 뒤에(3초 안에 못 나오면 버림), 카메라면 X9('꺼졌다! 6초야')는 이번엔 생략하고 다음 카메라 때
          // 연달아 끄기 (11/30 본인): 해킹 모드 한 번(켜고 끌 때까지) 안에서 강제 종료 2번째부터 XK1 '해킹 좀 다룰 줄 아는데?',
          //  땅에 닿기 전(점프 → 공중에서 해킹 모드, 세상 0.1배라 천천히 떨어짐)에 2번째부터 XK2 '참 화려하게도 한다' — 스테이지마다 한 번씩
          //  우선순위: 첫 해킹 칭찬 XG1 > 공중 연달아 XK2 > 연달아 XK1 > 드론 농담 XH3 / X9. 칭찬·연달아 줄은 6초 기다림(앞 대사 뒤에 밀려도 나오게)
          if (!t.view) {
            this.combo++; this.airCombo = P.onGround ? 0 : this.airCombo + 1;
            const praised = id === 'STAGE 2' && this.react('XG1', { expire: 6 });
            const combo = !praised && ((this.airCombo >= 2 && this.react('XK2', { expire: 6 })) || (this.combo >= 2 && this.react('XK1', { expire: 6 })));
            if (!combo && t.kind === 'drone') this.react('XH3');
            else if (!combo && t.kind === 'cctv' && !praised) this.react('X9');
          } else if (id === 'STAGE 3') this.react('XG2', { expire: 6 });
          if (run.hack.capacity < 1 && this.react('XH2')) this.xh2At = performance.now() / 1000;
          break;
      }
    }
    if (!play) { this.idle = 0; this.hackT = 0; return; }
    if (id === 'STAGE 1' && run.mode === 'fp' && run.target?.type === 'terminal') this.once('M2');
    if (id === 'STAGE 3' && run.mode === 'hack' && run.target?.kind === 'cctv') this.once('S3-3', { onEnd: () => this.showHint(() => this.howTo(run, 'view'), 20, () => !!run.viewing) });
    this.watchDrone(dt, run, ctx.cam, id);
    this.watchBoard(dt, run);
    this.watchNag(dt, run, id);
    this.watchChat(dt, run, id);
    // 3스테이지 출입 통제 레이저 2 m 앞 (처음)
    if (id === 'STAGE 3' && !this.done.has('XP5')) {
      const L = run.doors.list.find(d => d.kind === 'laser');
      if (L && !run.doors.isOpen(L.id) && Math.hypot(P.pos.x - L.center.x, P.pos.z - L.center.z) < 2) this.react('XP5');
    }
    this.tickHint();
  }
  /** 키 안내: 할 일을 하거나(done) 시간이 지나면 사라짐. 내용이 함수면 매 프레임 다시 (해킹 모드 켬·끔, 키 바꾸기에 따라) */
  tickHint() {
    const h = this.hint; if (!h) return;
    if (performance.now() > h.until || h.done()) { this.hideHint(); return; }
    if (h.fn) { const html = h.fn(); if (html !== h.html) { h.html = html; this.el.key.innerHTML = html; } }
    this.el.key.classList.toggle('up', !this.el.tab.hidden);   // [Tab] 안내와 겹치면 위로
  }
  hideHint() { this.hint = null; this.el.key.hidden = true; }
  /** 해킹 하는 법 안내 (강제 종료 / 시점 보기) — 1인칭이면 해킹 모드 켜기부터 */
  howTo(run, what) {
    const pre = run.mode === 'hack' ? '' : `${kbd('hack')}&nbsp; ${L('해킹 모드', 'Hack mode')} → `;
    if (what === 'shutdown') return `${pre}${L('카메라 조준', 'aim at a camera')} → ${kbd('interact')}&nbsp; ${L('강제 종료', 'Shutdown')}`;
    const n = run.hackList().indexOf('view') + 1;
    return `${pre}${L('카메라 조준', 'aim at a camera')} → ${kbdRaw(String(n || 2))}&nbsp; ${L('시점 보기', 'Camera view')}`;
  }
  /** 드론이 처음 화면에 들어옴 (2스테이지): 0.2초마다 — 화면 안 + 22 m 안 + 눈에서 직접 보임(빛 판정과 같은 상자) */
  watchDrone(dt, run, cam, id) {
    if (id !== 'STAGE 2' || this.done.has('S2-4') || (this.seeT -= dt) > 0) return;
    this.seeT = 0.2;
    cam.getWorldPosition(eye);
    const C = run.lightColliders();
    for (const d of run.devices.drones) {
      const p = d.g.position; v.copy(p).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95 || p.distanceTo(eye) > 22) continue;
      if (C.some(b => segmentHitsBox(eye, p, b))) continue;
      this.once('S2-4'); break;
    }
  }
  /** 시점 보기로 화이트보드를 봄 (3스테이지): 화이트보드 가운데가 그 카메라 화면 안 + 15 m 안 + 가리는 상자 없음 → run.sawCode, X5 */
  watchBoard(dt, run) {
    const wb = run.room.whiteboard, V = run.viewing;
    if (!wb || !V || run.sawCode || (this.boardT -= dt) > 0) return;
    this.boardT = 0.2;
    const c = V.cam.view, p = new THREE.Vector3(wb.x, wb.y, wb.z + 0.05);
    c.updateMatrixWorld(); c.getWorldPosition(eye); v.copy(p).project(c);
    if (v.z > 1 || Math.abs(v.x) > 0.9 || Math.abs(v.y) > 0.9 || p.distanceTo(eye) > 15) return;
    if (run.lightColliders().some(b => segmentHitsBox(eye, p, b, 0.02))) return;
    run.sawCode = true; this.react('X5');
  }
  /** 단말기 재촉 (1스테이지): 다음에 쓸 단말기를 바라본 뒤, 안 쓰고 노출 0인 채로 20초 → N1, 45초 → N2 + [E] 안내 */
  watchNag(dt, run, id) {
    if (id !== 'STAGE 1') return;
    const nt = run.nextTerminal(), G = this.nag;
    if (nt !== G.term) { G.term = nt; G.t = 0; G.seen = false; }
    if (!nt) return;
    if (run.target?.term === nt) G.seen = true;
    if (!G.seen || run.expo > 0.02 || run.kpBusy) return;
    G.t += dt;
    if (G.t >= 20) this.react('N1');
    if (G.t >= 45 && this.react('N2')) this.showHint(() => `${kbd('interact')}&nbsp; ${L('단말기 접속', 'Use terminal')}`, 6, () => nt !== run.nextTerminal());
  }
  /** 잡담: 아슬아슬(X6, 스테이지당 2번) · 엘리베이터 안 탐(XP1) · 가만히 있음(XP2) · 해킹 모드 오래(XH4) */
  watchChat(dt, run, id) {
    const P = run.player;
    // 노출 게이지 90% 넘었다가 들키지 않고 0 근처로 (11/30 본인: 70 %는 너무 자주 나옴)
    if (run.expo >= 0.9) this.peak = true;
    else if (this.peak && run.expo < 0.02) { this.peak = false; if (this.closeN < 2 && this.chat('X6', run, { repeat: true })) this.closeN++; }
    // 엘리베이터 출구가 열렸는데 30초 동안 안 탐
    if (run.elevator?.active && run.exitOpen()) { this.elevWait += dt; if (this.elevWait >= 30) this.chat('XP1', run); } else this.elevWait = 0;
    // 1인칭·노출 0·키패드·시점 보기 아님·대사 없음 상태로 60초 동안 거의 안 움직임
    const still = this.idlePos && Math.hypot(P.pos.x - this.idlePos.x, P.pos.z - this.idlePos.z) < 0.05;
    if (run.mode === 'fp' && still && run.expo < 0.02 && !run.kpBusy && !run.viewing && !this.radio.busy) { this.idle += dt; if (this.idle >= 60) this.chat('XP2', run); }
    else this.idle = 0;
    this.idlePos = { x: P.pos.x, z: P.pos.z };
    // 해킹 모드를 60초 넘게 켜 둠 (실제 시간)
    if (run.mode === 'hack') { this.hackT += dt; if (this.hackT >= 60) this.chat('XH4', run); } else this.hackT = 0;
  }
  showHint(html, sec, done) {
    const fn = typeof html === 'function' ? html : null, h0 = fn ? fn() : html;
    this.hint = { until: performance.now() + sec * 1000, done, fn, html: h0 };
    this.el.key.innerHTML = h0; this.el.key.hidden = false;
  }
}
