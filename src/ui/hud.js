// [MINE] HUD (11/27 개편 → 11/29 2차 개편: 본인 '게임에 맞춰 좀 더 게임답게, 더 눈에 잘 보이게'): 평소에는 화면 고정 UI가 거의 없고, 해킹 모드가 '정보 층'.
//  · 두 시점 (11/29): 플레이 중 = 로봇의 눈(어두운 반투명 판 + 왼쪽 색 띠 + 키 아이콘), 결과 = 연구원의 시험 보고서(ui/report.js)
//  · 평소: 조준점 + 방향 감지 표시(ui/detectDir.js) + 손에 든 장치의 처리 용량 칸 + 단말기 안내 + 장치 위 노출 게이지(차오를 때만)
//    + 목표 알림(목표가 바뀔 때만 왼쪽 위에 4초)
//  · 해킹 모드: 시험실·목표·분석한 장치 수(왼쪽 위), 세상 시간(위), 처리 용량 칸(왼쪽 아래), 발각 횟수(오른쪽 아래), 대상 정보·해킹 창
//  · 사건 = 큰 글자: 시험실 시작 / 출구 개방 / 발각(+ 원인 한 줄) / 통과는 결과 보고서
//  색 규칙: 검정 판 = 중립 정보, 빨강 = 감시·위험, 주황 = 해킹 모드, 청록 = 조작할 수 있는 것. 키는 모두 <kbd>(input/keymap.js — 옵션에서 바꾼 키가 그대로)
//  언어: i18n.js L(한국어, 영어) · tr(데이터 이름)
// 글자·스타일은 바뀔 때만 고친다(매 프레임 DOM을 다시 쓰면 끊김의 원인이 됨 — 이전 저장소 설계 기록 36번).
import * as THREE from 'three';
import { HackPanel } from './hackPanel.js';
import { ExpoGauges } from './expoGauges.js';
import { HackTimers } from './hackTimers.js';
import { TerminalInfo } from './terminalInfo.js';
import { DetectDir } from './detectDir.js';
import { Report } from './report.js';
import { L, tr } from '../i18n.js';
import { kbd, kbdRaw } from '../input/keymap.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function setText(el, s) { if (el._t !== s) { el._t = s; el.textContent = s; } }
function setHTML(el, s) { if (el._h !== s) { el._h = s; el.innerHTML = s; } }
function setHidden(el, v) { if (el.hidden !== v) el.hidden = v; }
const DEFAULT_GOAL = '단말기로 문을 열고, 들키지 않고 출구로 나가기';

/** 지금 목표 문장 (해킹 모드 정보 층·목표 알림 공용) */
export function goalText(run) {
  if (run.tut) return L('시뮬레이션 준비 중 — 연구원 안내를 듣기', 'Simulation standby — listen to the researchers');
  const nt = run.nextTerminal(), nd = nt && run.doors.byId[nt.opens];
  if (!nt) return L('출구로 나가기', 'Get to the exit');
  if (nt.kind === 'pickup') return L(`${esc(nt.name)} 줍기`, `Pick up the ${esc(tr(nt.short))}`);
  const door = esc(tr(nd.name)), verb = tr(nd.verb.act);
  if (nt.kind === 'keypad') return L(`${esc(nt.name)} 비밀번호 → ${door} ${nd.verb.act}`, `${esc(tr(nt.name))} passcode → ${verb} ${door}`);
  return L(`${esc(nt.name)} → ${door} ${nd.verb.act}`, `${esc(tr(nt.name))} → ${verb} ${door}`);
}
/** 발각 원인 한 줄 (게임 오버 화면) — 대사 연출과 같은 기록(run.deathCtx, game/test.js die) */
function causeText(c) {
  if (!c) return '';
  if (c.keypad) return L('키패드 입력 중', 'while typing the passcode');
  if (c.viewing) return L('시점 보기 중', 'while using camera view');
  if (c.recentOn) return L('강제 종료가 풀린 직후', 'right after the shutdown wore off');
  if (c.crouchSafe) return L('서 있었음 — 앉았으면 안 보였음', 'standing — crouching would have hidden you');
  if (c.air) return L('공중에서', 'in mid-air');
  if (c.hack) return L('해킹 모드 중 (해킹 모드에서도 감시는 계속됨)', 'in hack mode (cameras still watch)');
  if (c.kind === 'drone') return L('드론 탐조등 앞', 'in front of the drone');
  if (c.warnT >= 2.5) return L(`경고음이 ${c.warnT.toFixed(1)}초 이어짐`, `warning sounded for ${c.warnT.toFixed(1)} s`);
  return '';
}

export class Hud {
  constructor() {
    this.flashT = 0; this.bigEnd = 0; this.bigKind = null; this.goalShown = null; this.goalT = 0;
    this.panel = new HackPanel();
    this.gauges = new ExpoGauges();   // 감시 장치마다 노출 게이지 (장치 위에 표시)
    this.timers = new HackTimers();   // 해킹으로 꺼진 장치의 남은 시간 (원형 타이머)
    this.term = new TerminalInfo();   // 단말기를 바라보면 연결된 문 표시 (11/27)
    this.dir = new DetectDir();       // 방향 감지 표시 (11/29)
    this.report = new Report();       // 결과 보고서 (11/29)
    this.el = Object.fromEntries(['fade', 'over', 'msg', 'tabHint', 'hRoom', 'hGoal', 'hAn', 'hdet', 'perf', 'hackTag', 'capNum', 'capRate', 'capCells', 'reticle', 'big', 'keypad', 'rec', 'ts', 'camHint', 'goalToast']
      .map(k => [k, $(k)]));
    const b = this.el.big;
    this.bigEl = { k: b.querySelector('.bkk'), t: b.querySelector('.bt'), s: b.querySelector('.bs'), h: b.querySelector('.bh') };
  }
  flash(text) { this.el.msg.textContent = text; this.el.msg.style.opacity = 1; this.flashT = 2.2; }

  /** 큰 글자 띄우기. life = 보이는 시간(초), 0이면 다른 사건이 덮거나 reset될 때까지 */
  big(kind, { k = '', t = '', s = '', h = '' }, life = 0) {
    const b = this.el.big, E = this.bigEl;
    E.k.textContent = k; E.t.textContent = t; E.t.dataset.t = t; E.s.innerHTML = s; E.h.innerHTML = h;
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
      if (ev.type === 'reset') { setHidden(e.over, true); this.hideBig(); this.report.hide(); }
      if (ev.type === 'title') { this.big('title', { k: room.id, t: tr(room.title), s: esc(tr(room.goal ?? DEFAULT_GOAL)) }, 2.4); this.goalShown = goalText(run); }
      // 단말기로 문을 엶: 출구 문이면 '출구 개방', 아니면 '관리실 문 열림' (화면 위쪽, 1.8초)
      if (ev.type === 'open') this.big('exit', ev.exit ? { t: L('출구 개방', 'Exit open'), s: `${esc(tr(ev.door))} · <span class="m">${esc(ev.term)}</span>` }
        : { t: L(`${ev.door} ${ev.done}`, `${tr(ev.door)} ${tr(ev.done)}`), s: `<span class="m">${esc(ev.term)}</span>` }, 1.8);
      if (ev.type === 'pickup') this.big('exit', { t: L(`${ev.name} 획득`, `${tr(ev.name)} acquired`), s: '' }, 1.6);
      if (ev.type === 'over') {
        // 게임 오버: 큰 '발각' 아래 원인 한 줄 + 이 스테이지 발각 횟수 + 재시작 버튼. 버튼을 누를 수 있게 마우스 잠금을 풂
        // 이 스테이지에서 해킹 모드를 한 번도 안 켰으면 키 안내 한 줄 (연구원 대사 D5와 같은 조건 — 키는 자막이 아니라 화면 안내로)
        const n = run.detections - (run.detStart ?? 0);
        setHTML(e.over, `<div class="ostat">${L(`이 시험실 발각 <b>${n}</b>회`, `Detections in this test: <b>${n}</b>`)}</div>`
          + `<button type="button" data-act="restart">${L('재시작', 'Restart')}</button><div class="dim">${kbdRaw('Enter')} ${kbd('jump')} ${kbdRaw('R')}</div>`
          + (run.hackUsedOnce ? '' : `<div class="khint">${kbd('hack')}&nbsp; ${L('해킹 모드', 'Hack mode')}</div>`));
        e.over.classList.remove('clear');
        setHidden(e.over, false);
        document.exitPointerLock?.();
      }
      // 통과: 연구원의 시험 보고서 (엘리베이터가 어두워진 뒤)
      if (ev.type === 'clear') {
        this.hideBig(); setHidden(e.over, true);
        this.report.show(run, ev);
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
    if (dead && (run.mode === 'over' || dt0 > 1.0) && this.bigKind !== 'detected') {
      const cause = causeText(run.deathCtx);
      this.big('detected', { t: L('발각', 'Detected'), s: L(`<span class="m">${esc(run.deathWho ?? '')}</span>에게 들킴`, `Spotted by <span class="m">${esc(run.deathWho ?? '')}</span>`),
        h: cause ? `<span class="cause">${esc(cause)}</span>` : '' });
    }

    // 해킹 모드 = 정보 층
    const H = run.hack, an = run.devices.targets().filter(t => t.dev.analyzed).length, all = run.devices.targets().length;
    setText(e.hackTag, L(`해킹 모드 · 세상 시간 ×${run.clock.scale.toFixed(2)}`, `HACK MODE · WORLD TIME ×${run.clock.scale.toFixed(2)}`));
    setText(e.hRoom, `${room.id} · ${tr(room.title)}`);
    const goal = goalText(run);
    setHTML(e.hGoal, `<span>${L('목표', 'Goal')}</span>${goal}${run.items.size ? `<em class="inv">${L('소지', 'Holding')}: ${[...run.items].map(i => esc(tr(run.itemName(i)))).join(', ')}</em>` : ''}`);
    setHTML(e.hAn, `${L('분석한 장치', 'Analyzed')}<em>${an} / ${all}</em>${Array.from({ length: all }, (_, i) => `<i class="${i < an ? 'on' : ''}"></i>`).join('')}`);
    setHTML(e.hdet, L(`발각<em>${run.detections}</em>회`, `Detected<em>${run.detections}</em>`));
    // 목표 알림: 평소 화면에서 목표가 바뀌면 왼쪽 위에 4초 (해킹 모드에서는 정보 층에 늘 있음)
    if (run.started && !run.tut && goal !== this.goalShown && run.mode === 'fp') { this.goalShown = goal; this.goalT = 4; setHTML(e.goalToast, `<span>${L('목표', 'GOAL')}</span>${goal}`); e.goalToast.classList.remove('out'); }
    this.goalT -= dt;
    setHidden(e.goalToast, !(this.goalT > 0 && run.mode === 'fp' && !dead));
    e.goalToast.classList.toggle('out', this.goalT < 0.5);
    setText(e.capNum, `${Math.floor(H.capacity)} / ${H.max}`);
    setText(e.capRate, H.capacity < H.max ? `+${H.regen ?? 0.5}/s` : '');
    document.body.classList.toggle('nohack', room.hacks?.length === 0);   // 해킹 차단 시험실(1스테이지): 해킹 창·처리 용량 칸을 아예 숨김
    if (e.capCells._n !== H.max) { e.capCells._n = H.max; e.capCells.innerHTML = '<i><b></b></i>'.repeat(H.max); }
    const cellKey = H.capacity.toFixed(2);
    if (e.capCells._k !== cellKey) {
      e.capCells._k = cellKey;
      [...e.capCells.children].forEach((c, i) => { c.firstChild.style.width = `${(THREE.MathUtils.clamp(H.capacity - i, 0, 1) * 100).toFixed(0)}%`; });
    }

    // 키패드 입력 창 (11/29): 4칸 + 안내. 세상은 그대로 흐름
    const kp = run.keypad;
    setHidden(e.keypad, !kp); document.body.classList.toggle('kp', !!kp);
    if (kp) setHTML(e.keypad, `<div class="kt">${esc(tr(kp.term.short))} · ${esc(tr(run.doors.byId[kp.term.opens].name))}</div>`
      + `<div class="kd">${[0, 1, 2, 3].map(i => `<i>${kp.entry[i] ?? ''}</i>`).join('')}</div>`
      + `<div class="kh">${kbdRaw('0–9')} ${L('입력', 'enter')} · ${kbdRaw('Backspace')} ${L('지우기', 'delete')} · ${kbd('interact')} ${L('닫기', 'close')}<br>${L('입력하는 동안에도 감시는 계속됨', 'Cameras keep watching while you type')}</div>`);
    // 시점 보기 (11/29): 감시 카메라 화면 표시(예전 시제품의 #rec·#ts·#camHint 재사용) — 해킹 모드 정보 층은 숨김
    const vw = run.viewing;
    document.body.classList.toggle('cam', !!vw);
    if (vw) {
      setHTML(e.rec, `<i></i>${esc(vw.t.name)} · ${L('시점 보기', 'CAMERA VIEW')}`);
      setText(e.ts, L(`남은 ${Math.max(0, vw.left).toFixed(1)}초`, `${Math.max(0, vw.left).toFixed(1)} s left`));
      // 게이지는 숨기므로 내 몸이 감시에 걸리면 여기 경고 (보는 동안에도 세상은 해킹 모드 속도로 흐름)
      setHTML(e.camHint, (run.expo > 0.01 ? `<b class="warn">⚠ ${L('내 몸 노출', 'Body exposed')} ${Math.round(run.expo * 100)}%</b> · ` : '')
        + `${kbdRaw(L('마우스', 'Mouse'))} ${L('카메라 돌리기', 'turn camera')} · ${kbd('interact')} / ${kbd('hack')} ${L('끝', 'exit')}`);
    }
    // 단말기 정보: 바라본 단말기의 괄호·꼬리표 + 연결된 문 틀 (ui/terminalInfo.js)
    this.term.update(run, cam, { hack, dead });
    // 첫 시험실: 해킹 모드를 한 번 켤 때까지 [Tab] 안내
    //  빈 공간 튜토리얼에서는 연구원이 '해킹 모드로 전환해 봐'(V5)라고 할 때부터 (dialogue/director.js)
    const showTab = room.tabHint && run.started && !run.hackUsedOnce && run.mode === 'fp' && (!run.tut || run.tut.tabShown);
    setHidden(e.tabHint, !showTab);
    if (showTab) setHTML(e.tabHint, `${kbd('hack')}&nbsp; ${L('해킹 모드 — 감시 범위를 본다', 'Hack mode — see what the cameras watch')}`);

    e.reticle.classList.toggle('on', !!(hack && run.target));
    this.panel.update(run, cam);   // 해킹 모드: 대상 틀·정보 창
    this.gauges.update(run, lights, cam);   // 장치별 노출 게이지
    this.dir.update(run, lights, cam);      // 방향 감지 표시
    this.timers.update(run, cam);
    setHidden(e.perf, perfText == null);
    if (perfText != null) setText(e.perf, perfText);
  }
}
