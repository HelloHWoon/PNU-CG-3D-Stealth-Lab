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
import { TerminalInfo } from './terminalInfo.js';
const $ = (id) => document.getElementById(id);
const v = new THREE.Vector3();
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function setText(el, s) { if (el._t !== s) { el._t = s; el.textContent = s; } }
function setHTML(el, s) { if (el._h !== s) { el._h = s; el.innerHTML = s; } }
function setHidden(el, v) { if (el.hidden !== v) el.hidden = v; }
const px = (n) => `${Math.round(n)}px`;
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const DEFAULT_GOAL = '단말기로 문을 열고, 들키지 않고 출구로 나가기';

export class Hud {
  constructor() {
    this.flashT = 0; this.bigEnd = 0; this.bigKind = null;
    this.panel = new HackPanel();
    this.gauges = new ExpoGauges();   // 감시 장치마다 노출 게이지 (장치 위에 표시)
    this.timers = new HackTimers();   // 해킹으로 꺼진 장치의 남은 시간 (원형 타이머)
    this.term = new TerminalInfo();   // 단말기를 바라보면 연결된 문 표시 (11/27)
    this.el = Object.fromEntries(['fade', 'over', 'msg', 'tabHint', 'hRoom', 'hGoal', 'hAn', 'hdet', 'perf', 'hackTag', 'capNum', 'capRate', 'capCells', 'reticle', 'big', 'keypad', 'rec', 'ts', 'camHint']
      .map(k => [k, $(k)]));
    const b = this.el.big;
    this.bigEl = { k: b.querySelector('.bkk'), t: b.querySelector('.bt'), s: b.querySelector('.bs'), h: b.querySelector('.bh') };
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
      if (ev.type === 'title') this.big('title', { k: room.id, t: room.title, s: esc(room.goal ?? DEFAULT_GOAL) }, 2.4);
      // 단말기로 문을 엶: 출구 문이면 '출구 개방', 아니면 '관리실 문 열림' (화면 위쪽, 1.8초)
      if (ev.type === 'open') this.big('exit', ev.exit ? { t: '출구 개방', s: `${esc(ev.door)} · <span class="m">${esc(ev.term)}</span>` }
        : { t: `${ev.door} ${ev.done}`, s: `<span class="m">${esc(ev.term)}</span>` }, 1.8);
      if (ev.type === 'pickup') this.big('exit', { t: `${ev.name} 획득`, s: '' }, 1.6);
      if (ev.type === 'over') {
        // 게임 오버: 큰 '발각' 아래 재시작 버튼. 버튼을 누를 수 있게 마우스 잠금을 풂
        // 이 스테이지에서 해킹 모드를 한 번도 안 켰으면 키 안내 한 줄 (연구원 대사 D5 '막히면 해킹 모드를 써'와 같은 조건 — 키는 자막이 아니라 화면 안내로)
        setHTML(e.over, `<button type="button" data-act="restart">재시작</button><br><span class="dim">Enter / Space / R</span>${run.hackUsedOnce ? '' : '<div class="khint"><b>[Tab]</b>&nbsp; 해킹 모드</div>'}`);
        e.over.classList.remove('clear');
        setHidden(e.over, false);
        document.exitPointerLock?.();
      }
      if (ev.type === 'clear') {
        this.clearDark = !!ev.dark;   // 엘리베이터: 어두워진 화면 위에 밝은 글자
        const real = run.devices.allTargets().filter(t => !t.dev.def.tutOnly);   // 튜토리얼 시범 카메라는 세지 않음
        const an = real.filter(t => t.dev.analyzed).length, all = real.length;
        this.big('clear', { k: room.id, t: '시험 통과',
          s: `발각 <span class="m">${run.detections}</span> · 분석 <span class="m">${an}/${all}</span> · <span class="m">${mmss(run.clearTime)}</span>`,
          h: '' });
        e.big.classList.toggle('dark', this.clearDark);
        // 통과 화면 버튼 (11/27: 키만 있었음) — 누를 수 있게 마우스 잠금을 풂. 키 Enter / R도 그대로
        setHTML(e.over, `<button type="button" data-act="next">${esc(run.after ?? '메인 화면으로')}</button> <button type="button" data-act="retry" class="sub">다시 하기</button><br><span class="dim">Enter / R</span>`);
        e.over.classList.add('clear'); e.over.classList.toggle('dark', this.clearDark); setHidden(e.over, false);
        document.exitPointerLock?.();
      }
    }
    this.flashT -= dt; if (this.flashT < 0) e.msg.style.opacity = 0;
    // 엘리베이터 연출: 화면이 어두워짐 (통과 화면 아래에 남음, 재시작하면 걷힘)
    const fade = run.elev ? run.elev.fade : 0;
    if (e.fade._v !== fade) { e.fade._v = fade; e.fade.style.opacity = fade.toFixed(3); e.fade.hidden = fade <= 0; }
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
    const H = run.hack, an = run.devices.targets().filter(t => t.dev.analyzed).length, all = run.devices.targets().length;
    setText(e.hackTag, `해킹 모드 · 세상 시간 ×${run.clock.scale.toFixed(2)}`);
    setText(e.hRoom, `${room.id} · ${room.title}`);
    // 목표: 다음에 쓸 단말기 → 그 단말기가 여는 문 (다 열었으면 출구로)
    const nt = run.nextTerminal(), nd = nt && run.doors.byId[nt.opens];
    const goal = run.tut ? '시뮬레이션 준비 중 — 연구원 안내를 듣기' : !nt ? '출구로 나가기' : nt.kind === 'pickup' ? `${esc(nt.name)} 줍기`
      : nt.kind === 'keypad' ? `${esc(nt.name)} 비밀번호 → ${esc(nd.name)} ${nd.verb.act}` : `${esc(nt.name)} → ${esc(nd.name)} ${nd.verb.act}`;
    setHTML(e.hGoal, `<span>목표</span>${goal}${run.items.size ? `<em class="inv">소지: ${[...run.items].map(i => esc(run.itemName(i))).join(', ')}</em>` : ''}`);
    setHTML(e.hAn, `분석한 장치<em>${an} / ${all}</em>${Array.from({ length: all }, (_, i) => `<i class="${i < an ? 'on' : ''}"></i>`).join('')}`);
    setHTML(e.hdet, `발각<em>${run.detections}</em>회`);
    setText(e.capNum, `${Math.floor(H.capacity)} / ${H.max}`);
    setText(e.capRate, room.hacks?.length === 0 ? '이 시험실은 해킹 차단 — 보기·분석만' : H.capacity < H.max ? `+${H.regen ?? 0.5}/s` : '');
    e.capCells.classList.toggle('blocked', room.hacks?.length === 0);
    document.body.classList.toggle('nohack', room.hacks?.length === 0);   // 해킹 차단 시험실(1스테이지): 해킹 창·처리 용량 칸을 아예 숨김 (11/29 본인 요청 — 전에는 흐리게 + '차단' 문구)
    if (e.capCells._n !== H.max) { e.capCells._n = H.max; e.capCells.innerHTML = '<i><b></b></i>'.repeat(H.max); }
    const cellKey = H.capacity.toFixed(2);
    if (e.capCells._k !== cellKey) {
      e.capCells._k = cellKey;
      [...e.capCells.children].forEach((c, i) => { c.firstChild.style.width = `${(THREE.MathUtils.clamp(H.capacity - i, 0, 1) * 100).toFixed(0)}%`; });
    }

    // 키패드 입력 창 (11/29): 4칸 + 안내. 세상은 그대로 흐름
    const kp = run.keypad;
    setHidden(e.keypad, !kp); document.body.classList.toggle('kp', !!kp);
    if (kp) setHTML(e.keypad, `<div class="kt">${esc(kp.term.short)} · ${esc(run.doors.byId[kp.term.opens].name)}</div>`
      + `<div class="kd">${[0, 1, 2, 3].map(i => `<i>${kp.entry[i] ?? ''}</i>`).join('')}</div>`
      + `<div class="kh">[0–9] 입력 · [Backspace] 지우기 · [E] 닫기<br>입력하는 동안에도 감시는 계속됨</div>`);
    // 시점 보기 (11/29): 감시 카메라 화면 표시(예전 시제품의 #rec·#ts·#camHint 재사용) — 해킹 모드 정보 층은 숨김
    const vw = run.viewing;
    document.body.classList.toggle('cam', !!vw);
    if (vw) {
      setHTML(e.rec, `<i></i>${esc(vw.t.name)} · 시점 보기`);
      setText(e.ts, `남은 ${Math.max(0, vw.left).toFixed(1)}초`);
      // 게이지는 숨기므로 내 몸이 감시에 걸리면 여기 경고 (보는 동안에도 세상은 해킹 모드 속도로 흐름)
      setHTML(e.camHint, (run.expo > 0.01 ? `<b class="warn">⚠ 내 몸 노출 ${Math.round(run.expo * 100)}%</b> · ` : '') + '[마우스] 카메라 돌리기 · [E] / [Tab] 끝');
    }
    // 단말기 정보: 바라본 단말기의 괄호·꼬리표 + 연결된 문 틀 / 해킹 모드의 단말기·문 꼬리표 (ui/terminalInfo.js)
    this.term.update(run, cam, { hack, dead });
    // 첫 시험실: 해킹 모드를 한 번 켤 때까지 [Tab] 안내
    //  빈 공간 튜토리얼에서는 연구원이 '해킹 모드로 전환해 봐'(V5)라고 할 때부터 (dialogue/director.js)
    setHidden(e.tabHint, !(room.tabHint && run.started && !run.hackUsedOnce && run.mode === 'fp' && (!run.tut || run.tut.tabShown)));

    e.reticle.classList.toggle('on', !!(hack && run.target));
    this.panel.update(run, cam);   // 해킹 모드: 대상 틀·정보 창
    this.gauges.update(run, lights, cam);   // 장치별 노출 게이지
    this.timers.update(run, cam);
    setHidden(e.perf, perfText == null);
    if (perfText != null) setText(e.perf, perfText);
  }
}
