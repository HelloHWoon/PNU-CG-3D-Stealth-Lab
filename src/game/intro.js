// [MINE] 시험실 생성 연출 (11/27 본인 요청: '시뮬레이션이 맵을 만드는' 연출, 시작 약 2초 / 재시작은 장치만 사라졌다가 처음 자리에 다시 생성)
//  시간표만 계산하고, 그리기는 pipeline.js(view.build)·world.js(#define BUILD)가 한다. 연출 중에는 세상 시간·규칙이 멈춤(main.js).
//  · 시작(build, 2.0초)
//      0.05~1.0초   해킹 모드 화면: 내 위치에서 파동이 퍼지며 방의 테두리 선만 (= 시뮬레이션의 뼈대). 0.65초부터 화면 전체가 부드럽게 일반 화면으로
//      0.50~1.50초  면 채우기: 생성 경계가 내 위치에서 바깥으로, 흰 면이 2.8 cm 가로 조각 단위로(경계에 청록 빛). 그림자·AO도 같은 경계로 함께
//      0.55~1.95초  일반 화면에 가는 선 지직거림('불러오는 중')
//      1.20~1.65초  감시 장치·레이저 생성 / 1.40~1.85초 감시 빛이 서서히 켜짐 → 2.0초 끝, 큰 제목
//  · 재시작(restart, 0.9초): 플레이어는 바로 처음 자리, 장치는 0~0.35초 사라짐(빛도 같이) → 0.37초에 처음 자리로 → 0.4~0.8초 생성, 빛 0.6~0.85초 서서히. 0.08~0.68초 짧은 지직거림
//  · 0.5초 뒤부터 아무 키로 건너뛰기
import { CONFIG } from '../config.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export class StageIntro {
  constructor() { this.kind = null; this.t = 0; }
  get active() { return this.kind !== null; }
  get dur() { return this.kind === 'build' ? 2.0 : 0.9; }
  /** maxR = 생성 경계가 방 끝까지 가는 거리 (내 위치에서 가장 먼 모서리) */
  startBuild(maxR) { this.kind = 'build'; this.t = 0; this.maxR = maxR; }
  /** onMid: 장치가 다 사라진 순간 부를 함수 (장치를 처음 자리로) */
  startRestart(onMid) { this.kind = 'restart'; this.t = 0; this.onMid = onMid; this.midDone = false; }
  skip() {
    if (!this.active || this.t < 0.5) return;
    if (this.kind === 'restart' && !this.midDone) { this.midDone = true; this.onMid?.(); }
    this.t = this.dur;
  }
  update(dt) {
    this.t += dt;
    const t = this.t, s = { kind: this.kind, hack: 0, wave: 0, burst: 0, r: 1e6, dev: 1, light: 1, glitch: 0, hand: true, done: t >= this.dur };
    if (this.kind === 'build') {
      // 11/27 수정: 해킹 → 일반 전환은 화면 전체 크로스페이드(smoothHack), 면 채우기·장치·빛을 겹치게 (간격이 커서 하나씩 튀어나와 보였음)
      s.hack = ss(0.05, 0.15, t) * (1 - ss(0.65, 1.0, t));
      s.wave = Math.max(0, t - 0.1) * CONFIG.hack.waveSpeed;
      s.r = t >= 1.5 ? 1e6 : clamp01((t - 0.5) / 1.0) * (this.maxR + 1.5);   // 그림자·AO도 같은 경계로 함께 자람 (pipeline)
      s.dev = clamp01((t - 1.2) / 0.45);
      s.light = ss(1.4, 1.85, t);                              // 장치가 생기는 동안 감시 빛도 서서히
      s.glitch = ss(0.55, 0.8, t) * (1 - ss(1.5, 1.95, t));    // 일반 화면 지직거림 ('불러오는 중')
      s.hand = t >= 0.8;
    } else {
      s.dev = t < 0.35 ? 1 - t / 0.35 : clamp01((t - 0.4) / 0.4);
      if (t >= 0.37 && !this.midDone) { this.midDone = true; this.onMid?.(); }
      s.light = t < 0.35 ? s.dev : ss(0.6, 0.85, t);   // 사라지는 동안 감시 빛도 같이 흐려짐, 다시 생기며 서서히 켜짐
      s.glitch = 0.6 * Math.max(0, 1 - Math.abs(t - 0.38) / 0.3);   // 장치를 되돌리는 순간 전후로 짧게
    }
    if (s.done) { s.r = 1e6; s.dev = 1; s.hack = 0; s.light = 1; s.glitch = 0; s.hand = true; this.kind = null; }
    return s;
  }
}
