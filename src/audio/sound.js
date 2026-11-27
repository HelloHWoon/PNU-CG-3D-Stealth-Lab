// [MINE] 소리 (11/27 본인 요청: 본인이 고른 효과음 8개를 정해 준 자리에 연결). 브라우저 Web Audio API, 라이브러리 없음.
//  소리 파일 출처: Kenney 효과음 묶음(CC0, 본인이 내려받아 줌) — sources.txt. 원본은 그대로 두고, 아래 두 가지만 손댐:
//   · spaceEngineLarge_003_loop.ogg = 원본 5초의 끝 0.6초와 처음 0.6초를 같은 세기로 섞어(equal-power crossfade) 이음매 없는 4.4초 고리를 만들고
//     두 번 이어 붙인 8.8초 (본인 요청 '부족한 재생 시간은 늘려서 채워 줘') — 반복 재생해도 끊김 없음
//   · thrusterFire_003.ogg = 5초 중 1.2초부터 0.5초만 재생 (본인 요청 '일부만')
//
// 구조: 소리 채널(bus) 둘 → 전체 음량 → 스피커
//   · ui    : 메뉴 클릭·단말기 거부·노출 게이지·발각·해킹 모드 전환 (해킹 모드에서도 또렷하게)
//   · world : 발소리·단말기 버튼 — 해킹 모드(세상 시간 0.1배)에서는 고음을 깎아 먹먹하게 + 조금 낮게 (세상이 느려진 느낌, 시간 규칙과 맞춤)
// 규칙 코드(game/test.js)는 '무슨 일이 있었는가'만 run.sfx에 넣고(cue), 여기서 매 프레임 꺼내 소리로 바꿈 → 게임 규칙과 소리가 섞이지 않음.
//
// 브라우저 자동 재생 정책: 사용자가 클릭·키를 누르기 전에는 AudioContext가 소리를 낼 수 없음
//  → 파일 해독(decode)은 시작하자마자 OfflineAudioContext로 해 두고(AudioBuffer는 어느 컨텍스트에서나 씀), 첫 클릭·키에서 실제 컨텍스트를 만듦
import { CONFIG } from '../config.js';
import { DEATH } from '../game/death.js';
import stepUrl from './sfx/footstep_concrete_003.ogg';
import clickUrl from './sfx/scratch_003.ogg';
import pressUrl from './sfx/switch_004.ogg';
import denyUrl from './sfx/error_008.ogg';
import pickupUrl from './sfx/drop_003.ogg';
import gaugeUrl from './sfx/scroll_002.ogg';
import hackedUrl from './sfx/spaceEngineLarge_003_loop.ogg';
import switchUrl from './sfx/thrusterFire_003.ogg';

// 원본 크기(RMS)가 서로 달라서 gain으로 맞춤: 대부분 −18 ~ −24 dB, spaceEngine만 −7 dB(훨씬 큼)
export const SOUNDS = {
  step:   { url: stepUrl,   gain: 0.5,  bus: 'world' },   // 발소리 (콘크리트) — 걸음마다 음높이·크기를 조금씩 흔들어 같은 소리 반복 티를 줄임
  click:  { url: clickUrl,  gain: 0.45, bus: 'ui' },      // 메뉴·일시 정지·옵션·통과/게임 오버 화면의 버튼 클릭
  press:  { url: pressUrl,  gain: 0.7,  bus: 'world' },   // 단말기 버튼 (문이 열림)
  deny:   { url: denyUrl,   gain: 0.55, bus: 'ui' },      // 단말기와 상호작용할 수 없음 (지금: 이미 연 단말기. 나중에 열쇠·카드키가 없을 때)
  pickup: { url: pickupUrl, gain: 0.6,  bus: 'ui' },      // 물건 획득 (카드키 등 — 아직 물건이 없어 연결만 해 둠: sound.play('pickup'))
  gauge:  { url: gaugeUrl,  gain: 0.42, bus: 'ui', loop: true },   // 노출 게이지가 차오르는 동안 반복, 게이지가 높을수록 빠르고 높게 (원본 = 0.05초마다 '틱' 20번 → 1초 고리)
  hacked: { url: hackedUrl, gain: 0.28, bus: 'ui', loop: true },   // 완전히 발각 → 내가 해킹당하는 소리 (발각 연출 내내, 전원 차단 때 음이 떨어지며 꺼짐)
  hackSw: { url: switchUrl, gain: 0.5,  bus: 'ui', offset: 1.2, dur: 0.5 },   // 해킹 모드 전환 (켤 때 음이 내려가고 끌 때 올라감)
};

const STEP = {                 // 발소리: 걸은 거리(보폭)마다 한 번 → 해킹 모드에서는 몸이 느려 저절로 띄엄띄엄
  stride: { crouch: 0.55, walk: 0.85, run: 1.05 },     // m
  gain: { crouch: 0.2, walk: 0.5, run: 0.65 },
  rate: { crouch: 0.86, walk: 1.0, run: 1.06 },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Sound {
  constructor() {
    this.buf = {}; this.ctx = null; this.volume = 0.8;
    this.counts = {};          // 소리 이름별 재생 횟수 (자동 시험용)
    this.stepAcc = 0; this.idle = 0; this.lastPos = null; this.wasAir = false;
    this.gauge = null; this.hacked = null;
    this.ready = this.load();
    const unlock = () => this.unlock();
    addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true);
  }
  /** 파일 내려받기 + 해독. 실패해도 게임은 그대로 (소리만 없음) */
  async load() {
    const off = new OfflineAudioContext(1, 1, 44100);
    await Promise.all(Object.entries(SOUNDS).map(async ([k, d]) => {
      try { this.buf[k] = await off.decodeAudioData(await (await fetch(d.url)).arrayBuffer()); }
      catch (e) { console.warn(`소리 불러오기 실패: ${k}`, e); }
    }));
  }
  /** 첫 사용자 동작에서 오디오 컨텍스트 만들기 (자동 재생 정책) */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC();
      this.master = c.createGain(); this.master.gain.value = this.volume; this.master.connect(c.destination);
      this.bus = { ui: c.createGain(), world: c.createGain() };
      this.bus.ui.connect(this.master);
      this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.5;
      this.bus.world.connect(this.lp); this.lp.connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  get on() { return !!this.ctx && this.ctx.state === 'running'; }

  /** 한 번 재생. rate = 재생 속도(음높이), gain = 추가 배율. 반환 { src, g } 또는 null(아직 준비 안 됨) */
  play(name, { rate = 1, gain = 1 } = {}) {
    const d = SOUNDS[name], b = this.buf[name];
    if (!this.on || !b) return null;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = b; src.loop = !!d.loop; src.playbackRate.value = rate;
    g.gain.value = d.gain * gain;
    src.connect(g); g.connect(this.bus[d.bus]);
    src.start(c.currentTime, d.offset ?? 0);
    if (d.dur && !d.loop) src.stop(c.currentTime + d.dur / rate + 0.05);
    src.onended = () => { src.disconnect(); g.disconnect(); };
    this.counts[name] = (this.counts[name] ?? 0) + 1;
    return { src, g };
  }
  /** 해킹 모드 전환: thrusterFire 0.5초 조각. 켤 때 1.3 → 0.55배(세상이 느려짐), 끌 때 0.55 → 1.3배 */
  hackSwitch(on) {
    const r0 = on ? 1.3 : 0.55, r1 = on ? 0.55 : 1.3, D = SOUNDS.hackSw.dur;
    const h = this.play('hackSw', { rate: r0 }); if (!h) return;
    const t = this.ctx.currentTime, peak = SOUNDS.hackSw.gain;
    h.src.playbackRate.setValueAtTime(r0, t); h.src.playbackRate.exponentialRampToValueAtTime(r1, t + D);
    h.g.gain.setValueAtTime(0.0001, t); h.g.gain.exponentialRampToValueAtTime(peak, t + 0.015); h.g.gain.exponentialRampToValueAtTime(0.0001, t + D);
    h.src.stop(t + D + 0.05);
  }
  /** 반복 소리를 서서히 끔 (전원 차단: 음이 rateTo까지 떨어지며) */
  fadeOut(h, dur, rateTo = null) {
    if (!h || h.stopping) return;
    const t = this.ctx.currentTime; h.stopping = true; h.endAt = t + dur + 0.1;
    if (rateTo) { h.src.playbackRate.cancelScheduledValues(t); h.src.playbackRate.setValueAtTime(h.src.playbackRate.value, t); h.src.playbackRate.exponentialRampToValueAtTime(rateTo, t + dur); }
    h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.g.gain.value, t); h.g.gain.linearRampToValueAtTime(0, t + dur);
    h.src.stop(t + dur + 0.05);
  }

  /**
   * 매 프레임 (실제 시간 dt). playing = 게임 화면에서 조작 중(일시 정지·로딩·메뉴·생성 연출이 아님)
   * 규칙에서 온 신호(run.sfx) + 상태(노출 게이지·발각 연출·플레이어 걸음)를 소리로
   */
  update(dt, run, player, playing) {
    const cues = run.sfx.splice(0);
    if (!this.on) { this.lastPos = null; return; }
    const c = this.ctx, t = c.currentTime;
    for (const q of cues) {
      if (q === 'hackOn' || q === 'hackOff') this.hackSwitch(q === 'hackOn');
      else if (q === 'hacked') this.startHacked();
      else this.play(q);
    }
    // 해킹 모드: 세상 소리(world) 고음을 깎음 20 kHz → 900 Hz (지수로 — 귀는 주파수를 비율로 느낌)
    this.lp.frequency.setTargetAtTime(20000 * Math.pow(900 / 20000, run.hackMix), t, 0.03);

    // 발각당하는 소리: 발각 연출의 '전원 차단'(1.85초)에서 음이 떨어지며 꺼짐. 건너뛰거나 다른 상태가 되면 빨리 끔
    if (this.hacked && !this.hacked.stopping) {
      if (run.mode !== 'dead') this.fadeOut(this.hacked, 0.2, 0.3);
      else if ((run.death?.t ?? 0) >= DEATH.offAt) this.fadeOut(this.hacked, DEATH.end - DEATH.offAt, 0.2);
    }
    if (this.hacked?.stopping && t > this.hacked.endAt) this.hacked = null;

    this.updateGauge(run, playing, t);
    this.updateSteps(dt, run, player, playing);
  }
  /** 발각 순간: 엔진이 돌기 시작하듯 0.55 → 1배로 0.4초 동안 빨라지며 커짐 */
  startHacked() {
    if (this.hacked) this.fadeOut(this.hacked, 0.05);
    const h = this.play('hacked', { rate: 0.55 }); if (!h) return;
    const t = this.ctx.currentTime, g = SOUNDS.hacked.gain;
    h.src.playbackRate.setValueAtTime(0.55, t); h.src.playbackRate.exponentialRampToValueAtTime(1, t + 0.4);
    h.g.gain.setValueAtTime(0, t); h.g.gain.linearRampToValueAtTime(g, t + 0.06);
    this.hacked = h;
  }
  /** 노출 게이지: 감시 빛에 보이는 동안(게이지가 오르는 동안)만. 게이지 0 → 1에 재생 속도 0.65 → 1.75배(틱 13 → 35번/초), 크기 0.35 → 1 */
  updateGauge(run, playing, t) {
    const rising = playing && run.started && (run.mode === 'fp' || run.mode === 'hack') && run.expoAmt > CONFIG.detect.minSeen;
    if (rising && !this.gauge) { this.gauge = this.play('gauge', { gain: 0 }); }
    if (!this.gauge) return;
    const e = clamp(run.expo, 0, 1), G = SOUNDS.gauge.gain;
    this.gauge.src.playbackRate.setTargetAtTime(0.65 + 1.1 * e, t, 0.03);
    this.gauge.g.gain.setTargetAtTime(rising ? G * (0.35 + 0.65 * e) : 0, t, rising ? 0.02 : 0.06);
    if (!rising) { this.gauge.offT = (this.gauge.offT ?? 0) + 1; if (this.gauge.offT > 30) { this.gauge.src.stop(); this.gauge = null; } }   // 약 0.5초 조용하면 멈춤
    else this.gauge.offT = 0;
  }
  /** 발소리: 땅에서 걸은 거리 누적 → 보폭마다. 뛰기(Shift)·앉기에 따라 보폭·크기·음높이. 점프·착지에도 한 번 */
  updateSteps(dt, run, P, playing) {
    const walking = playing && run.started && (run.mode === 'fp' || run.mode === 'hack');
    const p = P.pos;
    if (!walking || !this.lastPos) { this.lastPos = { x: p.x, z: p.z }; this.wasAir = !P.onGround; this.stepAcc = 0.5; return; }
    const d = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
    this.lastPos.x = p.x; this.lastPos.z = p.z;
    const kind = P.crouchT > 0.5 ? 'crouch' : (P.keys.has('ShiftLeft') || P.keys.has('ShiftRight')) ? 'run' : 'walk';
    const slow = 1 - 0.2 * run.hackMix;   // 해킹 모드: 조금 낮게
    const step = (g = 1, r = 1) => this.play('step', { gain: STEP.gain[kind] * g * (0.85 + Math.random() * 0.3), rate: STEP.rate[kind] * r * slow * (0.93 + Math.random() * 0.14) });
    if (this.wasAir && P.onGround) { step(1.3, 0.85); this.stepAcc = 0; }       // 착지
    else if (!this.wasAir && !P.onGround && P.vy > 0) step(0.7, 1.05);           // 뛰어오름
    this.wasAir = !P.onGround;
    if (!P.onGround || d > 1) return;   // 공중 · 순간 이동(재시작 등)은 걸음으로 치지 않음
    if (d < 1e-5) { this.idle += dt; if (this.idle > 0.25) this.stepAcc = STEP.stride[kind] * 0.55; return; }   // 멈췄다 다시 걸으면 첫 걸음이 금방
    this.idle = 0; this.stepAcc += d;
    if (this.stepAcc >= STEP.stride[kind]) { this.stepAcc -= STEP.stride[kind]; step(); }
  }
}
