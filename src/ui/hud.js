// [MINE] HUD (11/27 개편 — 시안 7장 → 구현, 본인 승인): 평소에는 화면 고정 UI가 거의 없고, 해킹 모드가 '정보 층'.
//  · 평소: 조준점 + 손에 든 장치 화면의 처리 용량 칸(robot.js, 세계 안 표시) + 단말기에 붙는 괄호 안내 + 장치 위 노출 게이지(차오를 때만)
//  · 해킹 모드: 시험실·목표·분석한 장치 수(왼쪽 위), 세상 시간(위), 처리 용량 칸(왼쪽 아래), 발각 횟수(오른쪽 아래), 대상 정보·해킹 창
//  · 사건 = 큰 글자: 시험실 시작(약 2.4초) / 출구 개방(약 1.8초) / 발각(쓰러지기 시작한 1.0초부터) / 시험 통과
//  색 규칙: 검정 = 중립 정보, 빨강 = 감시·위험, 주황 = 해킹 모드. 참고작(슈퍼핫·디트로이트)에서는 '평소엔 없고 사건 때 크게'라는 방식만 가져옴
// 글자·스타일은 바뀔 때만 고친다(매 프레임 DOM을 다시 쓰면 끊김의 원인이 됨 — 이전 저장소 설계 기록 36번).
import * as THREE from 'three';
import { HackPanel } from './hackPanel.js';
import { ExpoGauges } from './expoGauges.js';
import { HackTimers } from './hackTimers.js';
const $ = (id) => document.getElementById(id);
const v = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function setText(el, s) { if (el._t !== s) { el._t = s; el.textContent = s; } }
function setHTML(el, s) { if (el._h !== s) { el._h = s; el.innerHTML = s; } }
function setHidden(el, v) { if (el.hidden !== v) el.hidden = v; }
const px = (n) => `${Math.round(n)}px`;
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const DEFAULT_GOAL = '단말기로 출구 레이저를 끄고, 들키지 않고 나가기';

export class Hud {
  constructor() {
    this.flashT = 0; this.bigEnd = 0; this.bigKind = null;
    this.panel = new HackPanel();
    this.gauges = new ExpoGauges();   // 감시 장치마다 노출 게이지 (장치 위에 표시)
    this.timers = new HackTimers();   // 해킹으로 꺼진 장치의 남은 시간 (원형 타이머)
    this.el = Object.fromEntries(['over', 'msg', 'tprompt', 'tabHint', 'hRoom', 'hGoal', 'hAn', 'hdet', 'perf', 'hackTag', 'capNum', 'capRate', 'capCells', 'reticle', 'big']
      .map(k => [k, $(k)]));
    const b = this.el.big;
    this.bigEl = { k: b.querySelector('.bkk'), t: b.querySelector('.bt'), s: b.querySelector('.bs'), h: b.querySelector('.bh') };
    this.tp = { label: this.el.tprompt.querySelector('.tpl'), box: this.el.tprompt.querySelector('.tpb') };
  }
  flash(text) { this.el.msg.textContent = text; this.el.msg.style.opacity = 1; this.flashT = 2.2; }

  /** 큰 글자 띄우기. life = 보이는 시간(초), 0이면 다른 사건이 덮거나 reset될 때까지 */
  big(kind, { k = '', t = '', s = '', h = '' }, life = 0) {
    const b = this.el.big, E = this.bigEl;
    E.k.textContent = k; E.t.textContent = t; E.t.dataset.t = t; E.s.innerHTML = s; E.h.textContent = h;
    b.className = kind; void b.offsetWidth; b.classList.add('anim');
    b.hidden = false; this.bigKind = kind;
    this.bigEnd = life > 0 ? performance.now() + life * 1000 : 0;   // 실제 시각 기준 (프레임 dt는 느린 프레임에서 잘려 시간이 덜 흐름)
  }
  hideBig() { this.el.big.hidden = true; this.el.big.className = ''; this.bigKind = null; this.bigEnd = 0; }

  update(dt, run, lights, perfText, cam) {
    const e = this.el, room = run.room;
    // 규칙 쪽에서 쌓인 사건
    for (const ev of run.events.splice(0)) {
      if (ev.type === 'msg') this.flash(ev.text);
      if (ev.type === 'reset') { setHidden(e.over, true); this.hideBig(); }
      if (ev.type === 'start') this.big('title', { k: room.id, t: room.title, s: esc(room.goal ?? DEFAULT_GOAL) }, 2.4);
      if (ev.type === 'exit') this.big('exit', { t: '출구 개방', s: `레이저 해제 · <span class="m">${esc(room.terminal.name.replace(/^단말기\s*/, ''))}</span>` }, 1.8);
      if (ev.type === 'over') {
        // 게임 오버: 큰 '발각' 아래 재시작 버튼. 버튼을 누를 수 있게 마우스 잠금을 풂
        setHTML(e.over, `<button type="button">재시작</button><br><span class="dim">Enter / Space / R</span>`);
        setHidden(e.over, false);
        document.exitPointerLock?.();
      }
      if (ev.type === 'clear') {
        const an = run.targets().filter(t => t.dev.analyzed).length, all = run.targets().length;
        this.big('clear', { k: room.id, t: '시험 통과',
          s: `발각 <span class="m">${run.detections}</span> · 분석 <span class="m">${an}/${all}</span> · <span class="m">${mmss(run.clearTime)}</span>`, h: '[R] 다시 하기' });
      }
    }
    this.flashT -= dt; if (this.flashT < 0) e.msg.style.opacity = 0;
    // 시간이 정해진 큰 글자: 끝나기 0.5초 전부터 사라짐
    if (this.bigEnd) {
      const left = (this.bigEnd - performance.now()) / 1000;
      e.big.classList.toggle('out', left < 0.5);
      if (left <= 0) this.hideBig();
    }

    const hack = run.mode === 'hack';
    document.body.classList.toggle('hack', run.hackMix > 0.5);
    // 발각 연출: 처음엔 나를 발견한 장치의 게이지만 남기고, 쓰러지기 시작하면(1.0초) HUD 전부 숨기고 큰 '발각'
    const dead = run.mode === 'dead' || run.mode === 'over';
    const dt0 = run.death?.t ?? 0;
    document.body.classList.toggle('dead', dead);
    document.body.classList.toggle('dead-late', dead && dt0 > 0.9);
    document.body.classList.toggle('dead-off', dead && (run.mode === 'over' || dt0 > 1.8));
    if (dead && (run.mode === 'over' || dt0 > 1.0) && this.bigKind !== 'detected')
      this.big('detected', { t: '발각', s: `<span class="m">${esc(run.deathWho ?? '')}</span> 에게 들킴` });

    // 해킹 모드 = 정보 층
    const H = run.hack, an = run.targets().filter(t => t.dev.analyzed).length, all = run.targets().length;
    setText(e.hackTag, `해킹 모드 · 세상 시간 ×${run.clock.scale.toFixed(2)}`);
    setText(e.hRoom, `${room.id} · ${room.title}`);
    setHTML(e.hGoal, `<span>목표</span>${run.laserOn ? `${esc(room.terminal.name)} → 출구 레이저 해제 → 출구` : '레이저 해제됨 → 출구로 나가기'}`);
    setHTML(e.hAn, `분석한 장치<em>${an} / ${all}</em>${Array.from({ length: all }, (_, i) => `<i class="${i < an ? 'on' : ''}"></i>`).join('')}`);
    setHTML(e.hdet, `발각<em>${run.detections}</em>회`);
    setText(e.capNum, `${Math.floor(H.capacity)} / ${H.max}`);
    setText(e.capRate, H.capacity < H.max ? `+${H.regen ?? 0.5}/s` : '');
    if (e.capCells._n !== H.max) { e.capCells._n = H.max; e.capCells.innerHTML = '<i><b></b></i>'.repeat(H.max); }
    const cellKey = H.capacity.toFixed(2);
    if (e.capCells._k !== cellKey) {
      e.capCells._k = cellKey;
      [...e.capCells.children].forEach((c, i) => { c.firstChild.style.width = `${(THREE.MathUtils.clamp(H.capacity - i, 0, 1) * 100).toFixed(0)}%`; });
    }

    // 단말기 안내: 단말기 화면 둘레 괄호 + 위쪽 꼬리표 (월드 → 화면 투영, 크기 = 실제 크기 / (거리·tan(시야각/2)) · 화면 높이/2)
    const t = run.target;
    const showTp = !hack && !dead && t?.type === 'terminal';
    setHidden(e.tprompt, !showTp);
    if (showTp) {
      const T = room.terminal.pos;
      v.set(T.x, 1.22, T.z - 0.03); const dist = cam.position.distanceTo(v); v.project(cam);
      if (v.z < 1) {
        const W = innerWidth, Hh = innerHeight, sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * Hh;
        const k = (Hh / 2) / (dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
        const bw = Math.max(70, 0.62 * k), bh = Math.max(44, 0.42 * k);
        Object.assign(this.tp.box.style, { left: px(sx - bw / 2), top: px(sy - bh / 2), width: px(bw), height: px(bh) });
        Object.assign(this.tp.label.style, { left: px(sx), top: px(sy - bh / 2 - 14) });
        setHTML(this.tp.label, run.laserOn ? `<b>[E]</b>단말기 접속` : '레이저 해제됨');
        e.tprompt.classList.toggle('done', !run.laserOn);
      }
    }
    // 첫 시험실: 해킹 모드를 한 번 켤 때까지 [Tab] 안내
    setHidden(e.tabHint, !(room.tabHint && run.started && !run.hackUsedOnce && run.mode === 'fp'));

    e.reticle.classList.toggle('on', !!(hack && t));
    this.panel.update(run, cam);   // 해킹 모드: 대상 틀·정보 창
    this.gauges.update(run, lights, cam);   // 장치별 노출 게이지
    this.timers.update(run, cam);
    setHidden(e.perf, perfText == null);
    if (perfText != null) setText(e.perf, perfText);
  }
}
