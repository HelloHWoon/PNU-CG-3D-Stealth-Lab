// [MINE] 시험실 생성 연출 (11/27 본인 요청: '시뮬레이션이 맵을 만드는' 연출)
//  시간표만 계산하고, 그리기는 pipeline.js(view.build)·world.js(#define BUILD)·composite.js(BUILDFX)가 한다. 연출 중에는 세상 시간·규칙·HUD가 멈춤(main.js).
//  · 시작(build, 2.0초)
//      0.05~1.0초   해킹 모드 화면: 내 위치에서 파동이 퍼지며 방의 테두리 선만 (= 시뮬레이션의 뼈대). 0.65초부터 화면 전체가 부드럽게 일반 화면으로
//      0.50~1.50초  면 채우기: 생성 평면이 보는 방향으로 밀려가며(11/27: 동심원 → 한 방향) 하늘색 입자가 표면으로 날아와 붙고 그 자리 면이 굳음.
//                   빈 공간은 옅은 회백색 + 바닥 격자(검정 대신). 그림자·AO도 같은 평면으로 함께
//      0.55~1.95초  일반 화면에 가는 선 지직거림('불러오는 중')
//      1.20~1.65초  감시 장치·레이저 생성 / 1.40~1.85초 감시 빛이 서서히 켜짐 → 2.0초 끝, 큰 제목
//  · 재시작(restart, 2.7초 — 11/27 본인 요청: 쓰러진 자리에서 시작 자리로 카메라가 옮겨 가며 맵이 초기화되고, 다시 시작 연출처럼)
//    (11/27 수정: 3.2초는 너무 김 → 맵을 더 빨리 지워 카메라가 도착하기 전에 다 사라지게 하고, 그때 바로 다시 생성 시작)
//      0.00~0.25초  (발각 후일 때만) 꺼진 화면이 다시 켜짐 — 발각 연출의 전원 차단을 거꾸로
//      0.15~0.35초  감시 장치가 먼저 사라짐(빛도 같이 흐려짐), 지직거림 시작
//      0.25~0.65초  방이 사라짐: 쓰러진 자리에서 먼 곳부터 가까운 곳 순서로 (시작 연출의 반대)
//      0.20~1.15초  카메라가 쓰러진 자세에서 시작 자리·자세로 이동 (위치 보간 + 방향 쿼터니언 slerp) — 다시 생성과 겹침
//      0.66초       빈 공간에서 장치를 처음 자리·상태로 되돌림
//      0.70~2.70초  시작 연출과 같은 순서로 다시 생성 (제목은 생략, 면 채우기는 1.2초부터라 카메라가 거의 도착한 뒤)
//    일시 정지의 '재시작'은 화면이 꺼져 있지 않으므로 0.12초부터 시작
//  · 0.5초 뒤부터 아무 키로 건너뛰기
import { CONFIG } from '../config.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const REBUILD_AT = 0.7;

/** 시작 연출 시간표 (tb = 생성 시작부터 지난 시간) */
function buildState(tb, span, s) {
  s.hack = ss(0.05, 0.15, tb) * (1 - ss(0.65, 1.0, tb));
  s.wave = Math.max(0, tb - 0.1) * CONFIG.hack.waveSpeed;
  // 생성 평면 위치: span = [시작, 끝] (m, 보는 방향 성분). 그림자·AO·입자도 같은 평면 (pipeline)
  s.r = tb >= 1.5 ? 1e6 : span[0] + (span[1] - span[0]) * clamp01((tb - 0.5) / 1.0);
  s.dev = clamp01((tb - 1.2) / 0.45);
  s.light = ss(1.4, 1.85, tb);                              // 장치가 생기는 동안 감시 빛도 서서히
  s.glitch = ss(0.55, 0.8, tb) * (1 - ss(1.5, 1.95, tb));   // 일반 화면 지직거림 ('불러오는 중')
  s.hand = tb >= 0.8;
  s.origin = 'start';
  return s;
}

export class StageIntro {
  constructor() { this.kind = null; this.t = 0; }
  get active() { return this.kind !== null; }
  get dur() { return this.kind === 'build' ? 2.0 : REBUILD_AT + 2.0; }
  /** span = 생성 평면이 지나갈 범위 [시작, 끝] (시작점에서 보는 방향 성분, m) */
  startBuild(span) { this.kind = 'build'; this.t = 0; this.span = span; }
  /** 재시작. fromDeath = 발각 후(꺼진 화면에서 시작) / vanish = 사라지는 평면 범위 [앞 끝, 뒤 끝] (쓰러진 자리·방향 기준) / span = 다시 생성 범위 / onMid = 장치 되돌리기 */
  startRestart({ fromDeath, vanish, span, onMid }) {
    this.kind = 'restart'; this.t = fromDeath ? 0 : 0.12; this.fromDeath = fromDeath;
    this.vanish = vanish; this.span = span; this.onMid = onMid; this.midDone = false;
  }
  skip() {
    if (!this.active || this.t < 0.5) return;
    if (this.kind === 'restart' && !this.midDone) { this.midDone = true; this.onMid?.(); }
    this.t = this.dur;
  }
  update(dt) {
    this.t += dt;
    const t = this.t, kind = this.kind;
    const s = { kind, hack: 0, wave: 0, burst: 0, r: 1e6, dev: 1, light: 1, glitch: 0, hand: true, origin: 'start', cam: null, death: null, done: t >= this.dur };
    if (kind === 'build') buildState(t, this.span, s);
    else if (kind === 'restart') {
      s.cam = ss(0.2, 1.15, t);
      if (t < REBUILD_AT) {
        const off = this.fromDeath ? 1 - ss(0.0, 0.25, t) : 0;
        if (off > 0) s.death = { red: 0, tear: 0.3 * off, off };          // 전원 켜기 = 발각 연출 전원 차단의 반대
        s.dev = 1 - clamp01((t - 0.15) / 0.2);
        s.light = s.dev;
        // 사라짐: 평면이 앞 끝에서 뒤 끝으로 되돌아옴 → 먼 곳부터 표면에서 입자가 떨어져 흩어지며 사라짐
        s.r = t < 0.25 ? 1e6 : this.vanish[0] + (this.vanish[1] - this.vanish[0]) * clamp01((t - 0.25) / 0.4);
        s.origin = 'from';
        s.glitch = 0.8 * ss(0.1, 0.25, t);
        s.hand = false;
        if (t >= 0.66 && !this.midDone) { this.midDone = true; this.onMid?.(); }
      } else {
        if (!this.midDone) { this.midDone = true; this.onMid?.(); }
        buildState(t - REBUILD_AT, this.span, s);
      }
    }
    if (s.done) Object.assign(s, { r: 1e6, dev: 1, hack: 0, light: 1, glitch: 0, hand: true, cam: s.cam == null ? null : 1, death: null }), this.kind = null;
    return s;
  }
}
