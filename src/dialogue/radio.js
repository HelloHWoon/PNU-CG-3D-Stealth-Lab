// [MINE] 연구원 무전 (11/29, 설계 기록 193번): 대사 대기열 + 자막(한국어) + 음성(영어, audio/sound.js voice)
//  규칙 (대사표 0장):
//   · 한 번에 한 줄, 줄 사이 0.4초. 새 줄은 대기열 뒤로 / 발각·통과 줄은 대기열을 비우고 먼저(front)
//   · 시간은 실제 시간 (해킹 모드의 세상 0.1배와 무관). 일시 정지 중에는 자막·음성 모두 멈추고, 풀리면 멈춘 곳부터 (11/29 본인 요청)
//   · 표시 시간 = max(음성 길이, 글자 수 ÷ 12초) + 0.3초 — 소리를 끄거나 음성을 못 불러와도 자막은 읽을 만큼 남음
//   · 자막 = 화면 아래 가운데 무전 상자 [화자] 문장 (해킹 모드의 처리 용량(왼쪽 아래)·발각 횟수(오른쪽 아래)와 겹치지 않게)
import { LINES, SPEAKER, SPEAKER_EN } from './lines.js';
import { LANG } from '../i18n.js';

const GAP = 0.4, CPS = 12, TAIL = 0.3;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export class Radio {
  constructor(sound) {
    this.sound = sound;
    this.queue = []; this.cur = null; this.gap = 0;
    this.log = [];                         // 나온 줄 ID (자동 시험용)
    this.el = document.getElementById('radio');
  }
  get busy() { return !!this.cur || this.queue.length > 0; }
  /** 대기열에 넣기. wait = 차례가 와도 이만큼 더 기다림(초), front = 대기열·지금 줄을 끊고 먼저, onStart/onEnd = 그 줄이 시작·끝날 때 */
  //  expire = 상황 대사: 넣은 뒤 (wait + expire)초 안에 시작 못 하면 버림 — 늦게 나오면 상황과 안 맞음
  say(id, { wait = 0, front = false, onStart = null, onEnd = null, expire = null } = {}) {
    if (!LINES[id]) { console.warn(`대사 없음: ${id}`); return; }
    const e = { id, wait, onStart, onEnd, expire: expire == null ? null : wait + expire, age: 0 };
    if (front) { this.clear(); this.gap = 0; }
    this.queue.push(e);
  }
  /** 지금 줄·대기열을 모두 끊음 (건너뛰기·발각·스테이지 바꾸기) — 끊긴 줄의 onEnd는 부르지 않음 */
  clear() {
    if (this.cur) this.endAt = performance.now();
    this.cur?.voice?.stop(); this.cur = null; this.queue.length = 0; this.paused = false;
    this.show(null);
  }
  /** 일시 정지: 지금 줄의 음성을 멈춘 곳에서 멈춤(자막도 그대로 두고 시간이 안 흐름 — update를 부르지 않음). 풀리면 그 자리부터 */
  pause() { if (this.paused) return; this.paused = true; this.cur?.voice?.pause(); }
  resume() { if (!this.paused) return; this.paused = false; this.cur?.voice?.resume(); }
  /** 마지막 줄이 끝난 뒤 지난 초 (재시작 대사: 발각 대사 직후면 생략) */
  sinceEnd() { return this.cur ? 0 : (performance.now() - (this.endAt ?? -1e9)) / 1000; }
  update(dt) {
    for (const q of this.queue) q.age += dt;
    while (this.queue.length && this.queue[0].expire != null && this.queue[0].age > this.queue[0].expire) this.queue.shift();
    if (this.cur) {
      this.cur.t += dt;
      if (this.cur.t >= this.cur.dur) { const e = this.cur; this.cur = null; this.gap = GAP; this.endAt = performance.now(); this.show(null); e.onEnd?.(); }
      return;
    }
    if (this.gap > 0) { this.gap -= dt; return; }
    const e = this.queue[0]; if (!e) return;
    if (e.wait > 0) { e.wait -= dt; return; }
    this.queue.shift();
    const L = LINES[e.id];
    const voice = this.sound.voice(e.id);
    const dur = Math.max(this.sound.voiceDur(e.id) + 0.12, LANG === 'en' ? L.en.length / 16 : L.ko.length / CPS) + TAIL;   // 영어 자막은 초당 약 16자
    this.cur = { ...e, t: 0, dur, voice };
    this.log.push(e.id);
    this.show(L);
    e.onStart?.();
  }
  show(L) {
    const el = this.el; if (!el) return;
    if (!L) { el.classList.remove('on'); return; }
    el.className = `on ${L.who === 'A' ? 'a' : 'b'}`;
    // 언어 설정(11/29): 한국어 = 번역 자막, 영어 = 음성 원문. 화자 아이콘(A/B) + 말하는 동안 움직이는 파형
    el.innerHTML = `<span class="av">${L.who === 'A' ? 'A' : 'B'}</span><span class="who">${esc((LANG === 'en' ? SPEAKER_EN : SPEAKER)[L.who])}<i class="wave"><b></b><b></b><b></b><b></b></i></span><span class="txt">${esc(LANG === 'en' ? L.en : L.ko)}</span>`;
  }
}
