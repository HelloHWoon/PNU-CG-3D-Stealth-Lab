// [MINE] 소리 (11/27 본인 요청: 본인이 고른 효과음을 정해 준 자리에 연결 — 1차 8개, 2차 해킹 실행·스캔·엘리베이터 문·상승·맵 생성). 브라우저 Web Audio API, 라이브러리 없음.
//  소리 파일 출처: Kenney 효과음 묶음(CC0, 본인이 내려받아 줌) — sources.txt. 파일 이름은 용도로 바꿈(11/27, 원래 이름은 sources.txt).
//  원본은 그대로 두고, 아래 두 가지만 손댐:
//   · detected_hacked_loop.ogg(← spaceEngineLarge_003) = 원본 5초의 끝 0.6초와 처음 0.6초를 같은 세기로 섞어(equal-power crossfade)
//     이음매 없는 4.4초 고리를 만들고 두 번 이어 붙인 8.8초 (본인 요청 '부족한 재생 시간은 늘려서 채워 줘') — 반복 재생해도 끊김 없음
//   · hack_mode_switch.ogg(← thrusterFire_003) = 5초 중 1.2초부터 0.5초만 재생 (본인 요청 '일부만')
//   · elevator_rise_loop.ogg(← spaceEngineLow_000) · stage_build_loop.ogg(← spaceEngineLow_003) = 같은 방법으로 4.4초 고리 (반복 재생용)
//  해킹 실행 소리는 본인이 고른 파일(scratch_003)이 메뉴 클릭과 같은 파일이라 ui_click.ogg를 함께 씀 (같은 파일을 두 번 넣지 않음)
//
// 위치 소리 (11/27 2차): 엘리베이터 문은 플레이어가 멀리(관리실 안 T-2)에서 열기 때문에 거리에 따라 작아지고 좌우가 갈리게
//  PannerNode(거리 모델 inverse: 크기 = ref / (ref + rolloff·(거리 − ref))), 듣는 사람 = 1인칭 카메라 위치·방향 (매 프레임)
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
import stepUrl from './sfx/footstep.ogg';
import clickUrl from './sfx/ui_click.ogg';
import pressUrl from './sfx/terminal_press.ogg';
import denyUrl from './sfx/terminal_deny.ogg';
import pickupUrl from './sfx/item_pickup.ogg';
import gaugeUrl from './sfx/exposure_tick_loop.ogg';
import hackedUrl from './sfx/detected_hacked_loop.ogg';
import switchUrl from './sfx/hack_mode_switch.ogg';
import scanUrl from './sfx/scan_progress.ogg';
import elevDoorUrl from './sfx/elevator_door.ogg';
import elevRiseUrl from './sfx/elevator_rise_loop.ogg';
import buildUrl from './sfx/stage_build_loop.ogg';
import hoverUrl from './sfx/ui_hover.ogg';
import keyUrl from './sfx/keypad_key.ogg';
import okUrl from './sfx/keypad_ok.ogg';
import airUrl from './sfx/air_shower_loop.ogg';
import { ELEV } from '../game/test.js';
import { held } from '../input/keymap.js';
// 연구원 대사 음성 (11/29, 설계 기록 193번): 오픈소스 TTS(Kokoro-82M, Apache-2.0)로 미리 만든 영어 음성 36개 — tools/voice/make_voice.py
const VOICE_URLS = import.meta.glob('./voice/*.ogg', { eager: true, import: 'default' });

// 원본 크기(RMS)가 서로 달라서 gain으로 맞춤: 대부분 −18 ~ −24 dB, detected_hacked_loop만 −7 dB(훨씬 큼)
export const SOUNDS = {
  step:   { url: stepUrl,   gain: 0.5,  bus: 'world' },   // 발소리 (콘크리트) — 걸음마다 음높이·크기를 조금씩 흔들어 같은 소리 반복 티를 줄임
  click:  { url: clickUrl,  gain: 0.45, bus: 'ui' },      // 메뉴·일시 정지·옵션·통과/게임 오버 화면의 버튼 클릭
  press:  { url: pressUrl,  gain: 0.7,  bus: 'world' },   // 단말기 버튼 (문이 열림)
  deny:   { url: denyUrl,   gain: 0.55, bus: 'ui' },      // 단말기와 상호작용할 수 없음 (지금: 이미 연 단말기. 나중에 열쇠·카드키가 없을 때)
  pickup: { url: pickupUrl, gain: 0.6,  bus: 'ui' },      // 물건 획득 (카드키 등 — 아직 물건이 없어 연결만 해 둠: sound.play('pickup'))
  gauge:  { url: gaugeUrl,  gain: 0.42, bus: 'ui', loop: true },   // 노출 게이지가 차오르는 동안 반복, 게이지가 높을수록 빠르고 높게 (원본 = 0.05초마다 '틱' 20번 → 1초 고리)
  hacked: { url: hackedUrl, gain: 0.28, bus: 'ui', loop: true, pitch: 0.85 },   // 완전히 발각 → 내가 해킹당하는 소리 (발각 연출 내내, 전원 차단 때 음이 떨어지며 꺼짐)
  //  pitch = 기본 재생 속도 (11/27 본인 요청 '피치 약간 낮게': 1 → 0.85 ≈ 2.8반음 낮음, 재생 속도로 바꾸므로 소리도 그만큼 느려짐)
  hackSw: { url: switchUrl, gain: 0.5,  bus: 'ui', offset: 1.2, dur: 0.5 },   // 해킹 모드 전환 (켤 때 음이 내려가고 끌 때 올라감)
  // ---- 2차 (11/27) ----
  hackApply: { url: clickUrl, gain: 0.55, bus: 'ui' },            // 해킹 실행 성공 (강제 종료 등) — scratch_003 = ui_click.ogg
  scan:     { url: scanUrl,     gain: 0.45, bus: 'ui' },                    // 스캔·분석 중 반복 (해킹 모드에서 대상 조준, 0.125초마다) ← impactWood_heavy_004 (11/27 3차: impactMining_002 대신)
  elevDoor: { url: elevDoorUrl, gain: 0.45, bus: 'world', spatial: true },  // 엘리베이터 문 열림(1배)·닫힘(0.88배) ← forceField_001
  elevRise: { url: elevRiseUrl, gain: 0.07, bus: 'ui', loop: true },        // 엘리베이터 상승 — 본인 요청 '작게, 은은하게' (원본 −7.6 dB로 커서 0.07배) ← spaceEngineLow_000
  build:    { url: buildUrl,    gain: 0.14, bus: 'ui', loop: true },        // 시작·재시작 연출의 맵 생성 ← spaceEngineLow_003
  hover:    { url: hoverUrl,    gain: 0.22, bus: 'ui' },                    // 메뉴·일시 정지·옵션·통과/게임 오버 화면 버튼에 마우스를 올릴 때 ← impactSoft_heavy_002
  //  두 반복 소리(_loop)는 detected_hacked_loop처럼 원본 5초의 끝·처음 0.6초를 섞은 4.4초 고리 — 프레임이 느려 연출이 길어져도 끊기지 않게
  // ---- 3스테이지 (11/29, 본인이 고른 Kenney 파일) ----
  keypadKey: { url: keyUrl, gain: 0.35, bus: 'ui' },                       // 키패드 숫자 하나 누를 때마다 ← select_002 (−16 dB)
  keypadOk:  { url: okUrl,  gain: 0.3,  bus: 'ui' },                       // 비밀번호 맞음 ← question_004 (−10 dB로 커서 0.3배)
  air:       { url: airUrl, gain: 0.42, bus: 'world', loop: true, pitch: 1.5 },   // 에어 샤워 분사 (본인 요청 '피치 올려서': 재생 속도 1.35배 ≈ 5반음 → 11/30 '조금 더' 1.5배 ≈ 7반음) ← thrusterFire_004, 4.4초 고리
};

const STEP = {                 // 발소리: 걸은 거리(보폭)마다 한 번 → 해킹 모드에서는 몸이 느려 저절로 띄엄띄엄
  stride: { crouch: 0.55, walk: 0.85, run: 1.05 },     // m
  gain: { crouch: 0.2, walk: 0.5, run: 0.65 },
  rate: { crouch: 0.86, walk: 1.0, run: 1.06 },
};
const SCAN = { every: 0.125, rise: 0.05, ahead: 0.15 };   // 스캔 중 '톡' 간격(초) — 분석 0.5초 동안 4번, 한 번마다 음을 5 %씩 올려 진행이 들리게, ahead = 미리 예약하는 범위
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Sound {
  constructor() {
    this.buf = {}; this.ctx = null; this.volume = 0.8;
    this.counts = {};          // 소리 이름별 재생 횟수 (자동 시험용)
    this.stepAcc = 0; this.idle = 0; this.lastPos = null; this.wasAir = false;
    this.gauge = null; this.hacked = null; this.scan = null; this.rise = null; this.buildH = null;
    this.voices = {};          // 대사 음성 { id: AudioBuffer } (파일 이름 = ID 소문자)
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
    await Promise.all(Object.entries(VOICE_URLS).map(async ([path, url]) => {
      const id = path.split('/').pop().replace(/\.ogg$/, '');
      try { this.voices[id] = await off.decodeAudioData(await (await fetch(url)).arrayBuffer()); }
      catch (e) { console.warn(`음성 불러오기 실패: ${id}`, e); }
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
      this.makeRadio();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  get on() { return !!this.ctx && this.ctx.state === 'running'; }

  /** 한 번 재생. rate = 재생 속도(음높이), gain = 추가 배율, pos = 월드 위치(있으면 위치 소리), when = 오디오 시계 시각(미리 예약). 반환 { src, g } 또는 null(아직 준비 안 됨) */
  play(name, { rate = 1, gain = 1, pos = null, when = null } = {}) {
    const d = SOUNDS[name], b = this.buf[name];
    if (!this.on || !b) return null;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = b; src.loop = !!d.loop; src.playbackRate.value = rate;
    g.gain.value = d.gain * gain;
    src.connect(g);
    if (pos) {   // 위치 소리: 거리 2.5 m까지는 그대로, 그 뒤로 inverse 감쇠 (19 m면 약 0.11배)
      const p = c.createPanner();
      Object.assign(p, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 2.5, rolloffFactor: 1.2, maxDistance: 60 });
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); p.connect(this.bus[d.bus]);
    } else g.connect(this.bus[d.bus]);
    src.start(Math.max(c.currentTime, when ?? 0), d.offset ?? 0);
    if (d.dur && !d.loop) src.stop(c.currentTime + d.dur / rate + 0.05);
    src.onended = () => { src.disconnect(); g.disconnect(); };
    this.counts[name] = (this.counts[name] ?? 0) + 1;
    return { src, g };
  }
  /**
   * 무전 채널 (11/29 대사): 음성 → 대역 제한(고역 통과 320 Hz · 저역 통과 3.4 kHz, 전화·무전기 대역) → 약한 포화(waveshaper) → 스피커.
   *  말하는 동안만 옅은 잡음(대역 잡음, 반복 버퍼)과 시작·끝 짧은 '삑'(사인파 합성). 무전 느낌은 파일에 굽지 않고 여기서 — 원본 음성은 깨끗하게.
   *  말하는 동안 다른 소리(ui·world)를 0.7배로 낮춤(ducking) — 대사가 묻히지 않게
   */
  makeRadio() {
    const c = this.ctx;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320; hp.Q.value = 0.7;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; lp.Q.value = 0.7;
    const sh = c.createWaveShaper(), n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; curve[i] = Math.tanh(1.8 * x) / Math.tanh(1.8); }   // 부드러운 포화 (작은 소리는 거의 그대로)
    sh.curve = curve;
    this.voiceIn = c.createGain(); this.voiceIn.gain.value = 0.95;
    this.voiceIn.connect(hp); hp.connect(lp); lp.connect(sh); sh.connect(this.master);
    // 잡음: 2초 흰 잡음 버퍼를 반복 → 대역 통과(1.8 kHz) → 크기 0(말할 때만 올림)
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    let s = 12345; for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    const ns = c.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1800; nf.Q.value = 0.6;
    this.noiseG = c.createGain(); this.noiseG.gain.value = 0;
    ns.connect(nf); nf.connect(this.noiseG); this.noiseG.connect(this.master); ns.start();
  }
  /** 무전 시작·끝 '삑' (합성 사인파, 50 ms) */
  radioBeep(freq, when) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = freq; o.connect(g); g.connect(this.voiceIn);
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(0.05, when + 0.005); g.gain.setValueAtTime(0.05, when + 0.045); g.gain.linearRampToValueAtTime(0, when + 0.055);
    o.start(when); o.stop(when + 0.07); o.onended = () => { o.disconnect(); g.disconnect(); };
    return o;
  }
  /** 음성 길이(초) — 파일이 없거나 아직 해독 전이면 0 */
  voiceDur(id) { return this.voices[id.toLowerCase()]?.duration ?? 0; }
  /**
   * 대사 한 줄 재생: 삑 → 음성(0.08초 뒤) → 끝에 낮은 삑. 반환 = 손잡이 { stop, pause, resume } 또는 null(소리 꺼짐·준비 안 됨)
   *  일시 정지(11/29 본인 요청: 멈췄다가 멈춘 곳부터 다시): pause = 지금까지 들려준 위치(오디오 시계 − 시작 시각)를 기억하고 소스를 멈춤,
   *  resume = 같은 버퍼로 새 소스를 만들어 그 위치부터 (AudioBufferSourceNode는 한 번만 start할 수 있어 새로 만듦). 끝 삑도 다시 예약
   */
  voice(id) {
    const b = this.voices[id.toLowerCase()];
    if (!this.on || !b) return null;
    const c = this.ctx, self = this;
    const h = { pos: 0, src: null, endBeep: null, t0: 0, done: false };
    const quiet = (n) => {   // 잡음 끄고 다른 소리 원래 크기로
      self.noiseG.gain.cancelScheduledValues(n); self.noiseG.gain.setTargetAtTime(0, n, 0.03);
      for (const k of ['ui', 'world']) { const g = self.bus[k].gain; g.cancelScheduledValues(n); g.setTargetAtTime(1, n, 0.1); }
    };
    const play = (offset, beep) => {
      const t = c.currentTime, when = t + (beep ? 0.08 : 0.02), src = c.createBufferSource();
      src.buffer = b; src.connect(self.voiceIn);
      if (beep) self.radioBeep(1350, t);
      src.start(when, offset);
      const end = when + (b.duration - offset);
      h.src = src; h.t0 = when - offset;
      h.endBeep = self.radioBeep(900, end + 0.04);
      self.noiseG.gain.cancelScheduledValues(t); self.noiseG.gain.setTargetAtTime(0.012, t, 0.03); self.noiseG.gain.setTargetAtTime(0, end + 0.08, 0.05);
      for (const k of ['ui', 'world']) { const g = self.bus[k].gain; g.cancelScheduledValues(t); g.setTargetAtTime(0.7, t, 0.08); g.setTargetAtTime(1, end + 0.1, 0.2); }
      src.onended = () => src.disconnect();
    };
    const halt = () => { const n = c.currentTime; try { h.src?.stop(n + 0.02); } catch { /* 이미 끝남 */ } try { h.endBeep?.stop(); } catch { /* 이미 끝남 */ } h.src = null; quiet(n); };
    play(0, true);
    this.counts.voice = (this.counts.voice ?? 0) + 1;
    return {
      stop: () => { h.done = true; halt(); },
      pause: () => { if (h.done || !h.src) return; h.pos = Math.max(0, c.currentTime - h.t0); halt(); },
      resume: () => { if (h.done || h.src || h.pos >= b.duration - 0.02) return; play(h.pos, false); },
    };
  }
  /** 해킹 모드 전환: hack_mode_switch 0.5초 조각. 켤 때 1.3 → 0.55배(세상이 느려짐), 끌 때 0.55 → 1.3배 */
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
  update(dt, run, player, playing, intro = null) {
    const cues = run.sfx.splice(0);
    if (!this.on) { this.lastPos = null; return; }
    const c = this.ctx, t = c.currentTime;
    this.updateListener(player.camera);
    for (const cue of cues) {
      const q = typeof cue === 'string' ? { name: cue } : cue;   // 문자열 또는 { name, pos, rate }
      if (q.name === 'hackOn' || q.name === 'hackOff') this.hackSwitch(q.name === 'hackOn');
      else if (q.name === 'hacked') this.startHacked();
      else this.play(q.name, { pos: SOUNDS[q.name]?.spatial ? q.pos : null, rate: q.rate ?? 1 });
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
    this.updateScan(run, playing);
    this.updateRise(run, t);
    this.updateBuild(intro, t);
    this.updateAir(run, t, playing);
  }
  /** 에어 샤워 분사: 소독 연기가 뿜어지는 동안(run.smoke, 분사가 멈추기 전) 반복 — 0.15초에 커지고 분사가 멈추면 0.6초에 걸쳐 작아짐.
   *  해킹 모드에서는 연기처럼 느려지게 재생 속도 × 0.59 (세상 소리 고음 깎기는 world 채널이 함께 함)
   *  일시 정지·원리 노트를 펼친 동안(playing = false)은 바로 멈추고, 풀리면 다시 (11/30 버그: 일시 정지해도 계속 남 — 반복 소리 중 이것만 멈춤 조건이 없었음.
   *  연기 시간은 세상 시간이라 멈춘 동안 흐르지 않으므로, 다시 켜면 같은 분사가 이어지는 것과 같음 — 잡음 고리라 처음부터 다시 틀어도 구분 안 됨)
   *  분사 중 = 연기 시각 < 분사 끝 (3스테이지 에어 샤워·실험실 연기 시연 공통 — 전에는 3스테이지만 소리가 났음) */
  updateAir(run, t, playing = true) {
    const S = run.smoke, on = playing && !!S && S.t < S.emitEnd;
    if (!on) { if (this.airH) { this.fadeOut(this.airH, playing ? 0.6 : 0.06); this.airH = null; } return; }
    const R = SOUNDS.air.pitch;
    if (!this.airH) { this.airH = this.play('air', { rate: R, gain: 0 }); if (!this.airH) return; this.airH.g.gain.setTargetAtTime(SOUNDS.air.gain, t, 0.05); }
    this.airH.src.playbackRate.setTargetAtTime(R * (1 - 0.41 * run.hackMix), t, 0.05);
  }
  /** 듣는 사람 = 1인칭 카메라 (위치 소리용) */
  updateListener(cam) {
    const L = this.ctx.listener, p = cam.position, f = this._f ??= cam.position.clone();
    cam.getWorldDirection(f);
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  /**
   * 스캔·분석 중: 해킹 모드에서 대상(CCTV·드론·단말기)을 조준하는 동안 짧은 '톡'을 0.125초마다 반복 (11/27 3차 본인 요청: impactWood_heavy_004 반복)
   * 분석 시간(0.5초)이 차면(또는 분석 완료) 멈춤. 이미 분석·스캔한 대상을 다시 조준해도 같은 0.5초 동안 같은 소리. 조준을 떼면 바로 멈춤
   */
  //  '톡'은 오디오 시계로 0.15초 앞까지 미리 예약(start(when)) → 프레임이 고르지 않아도 간격이 일정. 조준을 떼면 아직 안 난 예약은 취소
  updateScan(run, playing) {
    const T = playing && run.mode === 'hack' ? run.target : null, now = this.ctx.currentTime;
    if (this.scan && this.scan.who !== T) {   // 조준을 뗐거나 다른 대상으로: 아직 안 난 '톡' 취소
      for (const q of this.scan.q) if (q.at > now + 0.005) { try { q.h.src.stop(); } catch { /* 이미 멈춤 */ } }
      this.scan = null;
    }
    if (!T) return;
    if (!this.scan) this.scan = { who: T, t0: now, n: 0, q: [] };
    const s = this.scan, count = Math.ceil(CONFIG.hack.analyzeTime / SCAN.every);   // 0.5초 → 0, 0.125, 0.25, 0.375초
    while (s.n < count && s.t0 + s.n * SCAN.every < now + SCAN.ahead) {
      const at = s.t0 + s.n * SCAN.every;
      if (at >= now - 0.05) {   // 아주 느린 프레임으로 이미 지나간 '톡'은 건너뜀 (몰아서 내지 않음)
        const h = this.play('scan', { when: at, rate: (1 + SCAN.rise * s.n) * (0.98 + Math.random() * 0.04) });
        if (h) s.q.push({ h, at });
      }
      s.n++;
    }
  }
  /** 엘리베이터 상승: 올라가기 시작(0.9초)부터 — 빨라지는 만큼 음이 0.8 → 1.05배로, 화면이 어두워지는 만큼 작아짐 */
  updateRise(run, t) {
    const e = run.elev;
    if (!e || e.done) { if (this.rise) { this.fadeOut(this.rise, 0.25); this.rise = null; } return; }
    const k = clamp((e.t - ELEV.rise[0]) / (ELEV.rise[1] - ELEV.rise[0]), 0, 1);
    if (e.t < ELEV.rise[0]) return;
    if (!this.rise) { this.rise = this.play('elevRise', { rate: 0.8, gain: 0 }); if (!this.rise) return; }
    this.rise.src.playbackRate.setTargetAtTime(0.8 + 0.25 * Math.pow(k, 0.6), t, 0.05);            // 빠르기 ∝ k^0.6 (높이 = k^1.6)
    this.rise.g.gain.setTargetAtTime(SOUNDS.elevRise.gain * clamp((e.t - ELEV.rise[0]) / 0.3, 0, 1) * (1 - (e.fade ?? 0)), t, 0.04);
  }
  /** 맵 생성(시작 2초·재시작 2.7초): 연출 내내, 음이 0.8 → 1.15배로 올라가고(전원이 들어오듯) 끝 0.4초 동안 작아짐. 건너뛰면 빨리 끔 */
  updateBuild(intro, t) {
    const on = !!intro?.active;
    if (!on) { if (this.buildH) { this.fadeOut(this.buildH, 0.15); this.buildH = null; } return; }
    if (!this.buildH || this.buildH.kind !== intro.kind || this.buildH.t0 > intro.t) {   // 새로 시작 (시작 ↔ 재시작이 바로 이어져도)
      if (this.buildH) this.fadeOut(this.buildH, 0.05);
      const h = this.play('build', { rate: 0.8, gain: 0 }); if (!h) return;
      this.buildH = Object.assign(h, { kind: intro.kind, t0: intro.t });
    }
    // 음높이·크기는 매 프레임 연출 시각(intro.t)에서 계산 — 오디오 시계로 미리 예약하면 프레임이 느릴 때 연출과 어긋남
    const u = clamp(intro.t / intro.dur, 0, 1);
    this.buildH.src.playbackRate.setTargetAtTime(0.8 * Math.pow(1.15 / 0.8, u), t, 0.03);
    const g = SOUNDS.build.gain * clamp(intro.t / 0.1, 0, 1) * clamp((intro.dur - intro.t) / 0.4, 0, 1);
    this.buildH.g.gain.setTargetAtTime(g, t, 0.03);
  }
  /** 발각 순간: 엔진이 돌기 시작하듯 기본 음높이의 0.55배 → 1배로 0.4초 동안 빨라지며 커짐 */
  startHacked() {
    if (this.hacked) this.fadeOut(this.hacked, 0.05);
    const P = SOUNDS.hacked.pitch, r0 = 0.55 * P;
    const h = this.play('hacked', { rate: r0 }); if (!h) return;
    const t = this.ctx.currentTime, g = SOUNDS.hacked.gain;
    h.src.playbackRate.setValueAtTime(r0, t); h.src.playbackRate.exponentialRampToValueAtTime(P, t + 0.4);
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
    const kind = P.crouchT > 0.5 ? 'crouch' : held(P.keys, 'run') ? 'run' : 'walk';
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
