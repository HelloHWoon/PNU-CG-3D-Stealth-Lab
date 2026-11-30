// [MINE] 메인 메뉴 · 일시 정지 · 옵션 화면. 동작은 main.js가 넘겨 주는 함수(on*)로 — 여기는 화면과 옵션 값만 다룬다.
//  · 메인 메뉴(처음 켤 때, 메뉴 방 연출 위): 새 게임 / 이어하기(저장된 진행이 있을 때만) / 실험실 / 옵션
//  · 실험실(11/27): level/stages.js의 LAB 목록에서 방을 고름 — 캠페인 진행·저장과 따로, 나중에 수치 조절 실험 화면으로
//  · 일시 정지(11/27 본인 요청: 게임 중 Esc = 메인 메뉴가 아니라 따로): 재개 / 재시작 / 옵션 / 메인 화면으로
//  · 옵션의 '돌아가기'는 연 쪽(메인 메뉴 또는 일시 정지)으로 돌아감
import { QUALITY, MOUSE, VOLUME } from '../settings.js';
import { L, tr } from '../i18n.js';
import { ACTIONS, DEFAULT_KEYS, KEYS, RESERVED, keyName, kbd, kbdRaw } from '../input/keymap.js';
// 조작 설정 (11/29 본인 요청): 동작 이름 · 버튼을 누르면 다음 키를 받음(Esc = 취소). 이미 다른 동작에 쓰는 키면 두 동작의 키를 맞바꿈
const ACT_NAME = { forward: ['앞으로', 'Forward'], back: ['뒤로', 'Back'], left: ['왼쪽', 'Left'], right: ['오른쪽', 'Right'], run: ['빨리 걷기', 'Run'],
  crouch: ['앉기', 'Crouch'], jump: ['점프 · 튜토리얼 건너뛰기', 'Jump · skip tutorial'], hack: ['해킹 모드', 'Hack mode'], interact: ['상호작용 · 해킹 실행', 'Interact · run hack'] };
/** 조작 요약 (메인 메뉴·일시 정지 아래) — 바뀐 키가 그대로 보이게 매번 만듦 */
export function helpHTML() {
  const k = (a, ko, en) => `<span class="hk">${kbd(a)} ${L(ko, en)}</span>`;
  return `<span class="hk">${kbd('forward')}${kbd('left')}${kbd('back')}${kbd('right')} ${L('이동', 'Move')}</span> · ${k('run', '빨리', 'Run')} · ${k('crouch', '앉기', 'Crouch')} · ${k('jump', '점프', 'Jump')} · ${k('hack', '해킹 모드', 'Hack mode')} · ${k('interact', '상호작용', 'Interact')} · <span class="hk">${kbdRaw('Esc')} ${L('일시 정지', 'Pause')}</span>`;
}

const $ = (id) => document.getElementById(id);
const QDESC = {
  low: ['3D 해상도 70 % · 계단 현상 줄이기(MSAA) 끔 · 주변 그늘(AO) 끔 · 빛줄기 낮은 해상도', '3D resolution 70 % · anti-aliasing (MSAA) off · ambient occlusion (AO) off · low-res light shafts'],
  mid: ['3D 해상도 85 % · MSAA 2 · AO 켬 — 노트북(MX550)에서 60 fps 확인한 기본값', '3D resolution 85 % · MSAA 2 · AO on — default, 60 fps on a laptop (MX550)'],
  high: ['3D 해상도 100 % · MSAA 4 · AO 켬 · 빛줄기 표본 16 — 느린 그래픽 카드에서는 프레임이 떨어질 수 있음', '3D resolution 100 % · MSAA 4 · AO on · 16 light samples — may drop frames on slow GPUs'],
};
const QLABEL = { low: ['하', 'Low'], mid: ['중', 'Medium'], high: ['상', 'High'] };

export class Menu {
  constructor({ settings, labs = [], onNew, onContinue, onLab, onResume, onRestart, onMain, onSettings }) {
    Object.assign(this, { settings, labs, onNew, onContinue, onLab, onResume, onRestart, onMain, onSettings });
    this.menu = $('menu'); this.pause = $('pause'); this.opts = $('options'); this.lab = $('lab');
    this.paused = false; this.hasSave = false; this.from = 'menu';
    const act = (e) => { const b = e.target.closest('button'); return b && !b.disabled ? b.dataset.act : null; };
    this.menu.addEventListener('click', (e) => {
      const a = act(e);
      if (a === 'new') this.onNew();
      if (a === 'continue') this.onContinue();
      // 실험실: 방이 하나면(배포 판 = TEST 01만) 바로 그 방으로, 개발 도구(주소 ?dev)처럼 여럿이면 목록 (11/30 본인)
      if (a === 'lab') { if (this.labs.length === 1) this.onLab(this.labs[0]); else this.showLab(); }
      if (a === 'options') this.showOptions('menu');
    });
    // 실험실 방 목록: 데이터에서 만듦 (방을 늘리면 여기는 고칠 필요 없음)
    const esc = (t) => String(t ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    this.renderLabs = () => { $('labList').innerHTML = labs.map((d, i) => `<button type="button" data-lab="${i}"><b>${esc(d.id)} · ${esc(tr(d.title))}${/^STAGE/.test(d.id) ? L(' [개발]', ' [dev]') : ''}</b><span>${esc(tr(d.goal ?? ''))}</span></button>`).join(''); };
    this.renderLabs();   // [개발] = 개발 도구(주소 ?dev)에서만 보이는 캠페인 스테이지
    this.lab.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'back') this.showMain();
      else if (b.dataset.lab != null) this.onLab(this.labs[+b.dataset.lab]);
    });
    this.pause.addEventListener('click', (e) => {
      const a = act(e);
      if (a === 'resume') this.onResume();
      if (a === 'restart') this.onRestart();
      if (a === 'options') this.showOptions('pause');
      if (a === 'main') this.onMain();
    });
    // 옵션
    const m = $('optMouse');
    Object.assign(m, { min: MOUSE.min, max: MOUSE.max, step: MOUSE.step });
    $('optQuality').addEventListener('click', (e) => { const q = e.target.closest('button')?.dataset.q; if (q) this.set({ quality: q }); });
    $('optSafe').addEventListener('change', (e) => this.set({ safeFlash: e.target.checked }));
    m.addEventListener('input', () => this.set({ mouse: +m.value }));
    const vo = $('optVol');
    Object.assign(vo, { min: VOLUME.min, max: VOLUME.max, step: VOLUME.step });
    vo.addEventListener('input', () => this.set({ volume: +vo.value }));
    // 언어 (11/29): 한국어 / English
    $('optLang').addEventListener('click', (e) => { const l = e.target.closest('button')?.dataset.lang; if (l) this.set({ lang: l }); });
    // 조작 설정 (11/29): 동작 버튼 → 다음 키를 받음
    this.capturing = null;
    $('optKeys').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'keysReset') { this.set({ keys: { ...DEFAULT_KEYS } }); return; }
      if (b.dataset.key) { this.capturing = b.dataset.key; this.renderOptions(); }
    });
    addEventListener('keydown', (e) => {
      if (!this.capturing || this.opts.hidden) return;
      e.preventDefault(); e.stopPropagation();
      const a = this.capturing; this.capturing = null;
      if (e.code === 'Escape') { this.renderOptions(); return; }
      if (RESERVED.has(e.code) || /^(Digit|Numpad)\d$/.test(e.code)) { this.keyNote = L(`${keyName(e.code)} 키는 바꿀 수 없음 (메뉴·결과 화면·숫자 입력용)`, `${keyName(e.code)} is reserved`); this.renderOptions(); return; }
      const keys = { ...(this.settings.keys ?? KEYS) }, other = ACTIONS.find(x => x !== a && keys[x] === e.code);
      if (other) keys[other] = keys[a];   // 겹치면 맞바꿈
      keys[a] = e.code; this.keyNote = other ? L(`${L(...ACT_NAME[other])}와 맞바꿈`, `swapped with ${L(...ACT_NAME[other])}`) : '';
      this.set({ keys });
    }, true);
    this.opts.addEventListener('click', (e) => { if (e.target.closest('button')?.dataset.act === 'back') this.showMain(); });
    this.renderOptions();
  }
  set(part) { Object.assign(this.settings, part); this.onSettings(this.settings); this.renderOptions(); }
  renderOptions() {
    const s = this.settings;
    for (const b of $('optQuality').querySelectorAll('button')) { b.classList.toggle('on', b.dataset.q === s.quality); b.textContent = L(...QLABEL[b.dataset.q]); }
    $('optQualityDesc').textContent = `${L(...QLABEL[s.quality])}: ${L(...QDESC[s.quality])}`;
    $('optSafe').checked = s.safeFlash; $('optSafeLab').textContent = s.safeFlash ? L('켜짐', 'On') : L('꺼짐', 'Off');
    $('optMouse').value = s.mouse; $('optMouseVal').textContent = `×${s.mouse.toFixed(2)}`;
    $('optVol').value = s.volume; $('optVolVal').textContent = s.volume > 0 ? `${Math.round(s.volume * 100)} %` : L('끔', 'Off');
    for (const b of $('optLang').querySelectorAll('button')) b.classList.toggle('on', b.dataset.lang === (s.lang ?? 'ko'));
    const keys = s.keys ?? KEYS;
    $('optKeys').innerHTML = ACTIONS.map(a => `<div class="krow"><span>${L(...ACT_NAME[a])}</span><button type="button" data-key="${a}" class="${this.capturing === a ? 'wait' : ''}">${this.capturing === a ? L('키를 누르세요… (Esc 취소)', 'Press a key… (Esc cancels)') : `<kbd>${keyName(keys[a])}</kbd>`}</button></div>`).join('')
      + `<div class="krow"><span class="knote">${this.keyNote ?? ''}</span><button type="button" data-act="keysReset" class="sub">${L('기본값', 'Defaults')}</button></div>`;
    this.renderHelp();
  }
  /** 메뉴·일시 정지 아래 조작 요약 · 실험실 목록 · 이어하기 안내 (언어·키가 바뀔 때마다) */
  renderHelp() {
    for (const id of ['pauseHelp']) { const el = $(id); if (el) el.innerHTML = helpHTML(); }
    this.renderLabs?.();
    const cont = this.menu.querySelector('[data-act="continue"]'); if (cont) cont.title = cont.disabled ? L('저장된 진행이 없습니다', 'No saved progress') : '';
  }

  /** 메인 메뉴 열기. hasSave = 이어할 진행이 있는가 */
  open({ hasSave = false, note = '' } = {}) {
    this.paused = false; this.hasSave = hasSave;
    const cont = this.menu.querySelector('[data-act="continue"]');
    cont.disabled = !hasSave;
    cont.title = cont.disabled ? L('저장된 진행이 없습니다', 'No saved progress') : '';
    this.note(note);
    this.showMain();
  }
  /** 일시 정지 열기. sub = 제목 옆 작은 글자(시험실 이름·발각 횟수) */
  openPause({ sub = '', goal = '', note = '' } = {}) {
    this.paused = true;
    $('pauseSub').textContent = sub;
    $('pauseGoal').textContent = goal ? `${L('목표', 'Goal')}: ${tr(goal)}` : '';
    this.note(note);
    this.showMain();
  }
  note(t) { $(this.paused ? 'pauseNote' : 'menuNote').textContent = t; }
  showMain() {
    this.opts.hidden = true; this.lab.hidden = true;
    this.menu.hidden = this.paused; this.pause.hidden = !this.paused;
  }
  showOptions(from) { this.from = from; this.menu.hidden = true; this.pause.hidden = true; this.lab.hidden = true; this.opts.hidden = false; this.renderOptions(); }
  /** 실험실 방 목록 (메인 메뉴에서만) */
  showLab() { this.paused = false; this.menu.hidden = true; this.pause.hidden = true; this.opts.hidden = true; this.lab.hidden = false; }
  close() { this.menu.hidden = true; this.pause.hidden = true; this.opts.hidden = true; this.lab.hidden = true; this.paused = false; }
  get visible() { return !this.menu.hidden || !this.pause.hidden || !this.opts.hidden || !this.lab.hidden; }
}
