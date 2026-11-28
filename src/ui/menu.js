// [MINE] 메인 메뉴 · 일시 정지 · 옵션 화면. 동작은 main.js가 넘겨 주는 함수(on*)로 — 여기는 화면과 옵션 값만 다룬다.
//  · 메인 메뉴(처음 켤 때, 메뉴 방 연출 위): 새 게임 / 이어하기(저장된 진행이 있을 때만) / 실험실 / 옵션
//  · 실험실(11/27): level/stages.js의 LAB 목록에서 방을 고름 — 캠페인 진행·저장과 따로, 나중에 수치 조절 실험 화면으로
//  · 일시 정지(11/27 본인 요청: 게임 중 Esc = 메인 메뉴가 아니라 따로): 재개 / 재시작 / 옵션 / 메인 화면으로
//  · 옵션의 '돌아가기'는 연 쪽(메인 메뉴 또는 일시 정지)으로 돌아감
import { QUALITY, MOUSE, VOLUME } from '../settings.js';

const $ = (id) => document.getElementById(id);
const QDESC = {
  low: '3D 해상도 70 % · 계단 현상 줄이기(MSAA) 끔 · 주변 그늘(AO) 끔 · 빛줄기 낮은 해상도',
  mid: '3D 해상도 85 % · MSAA 2 · AO 켬 — 노트북(MX550)에서 60 fps 확인한 기본값',
  high: '3D 해상도 100 % · MSAA 4 · AO 켬 · 빛줄기 표본 16 — 느린 그래픽 카드에서는 프레임이 떨어질 수 있음',
};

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
      if (a === 'lab') this.showLab();
      if (a === 'options') this.showOptions('menu');
    });
    // 실험실 방 목록: 데이터에서 만듦 (방을 늘리면 여기는 고칠 필요 없음)
    const esc = (t) => String(t ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    $('labList').innerHTML = labs.map((d, i) => `<button type="button" data-lab="${i}"><b>${esc(d.id)} · ${esc(d.title)}${/^STAGE/.test(d.id) ? ' [개발]' : ''}</b><span>${esc(d.goal ?? '')}</span></button>`).join('');   // [개발] = 개발 모드에서만 보이는 캠페인 스테이지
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
    this.opts.addEventListener('click', (e) => { if (e.target.closest('button')?.dataset.act === 'back') this.showMain(); });
    this.renderOptions();
  }
  set(part) { Object.assign(this.settings, part); this.onSettings(this.settings); this.renderOptions(); }
  renderOptions() {
    const s = this.settings;
    for (const b of $('optQuality').querySelectorAll('button')) b.classList.toggle('on', b.dataset.q === s.quality);
    $('optQualityDesc').textContent = `${QUALITY[s.quality].label}: ${QDESC[s.quality]}`;
    $('optSafe').checked = s.safeFlash; $('optSafeLab').textContent = s.safeFlash ? '켜짐' : '꺼짐';
    $('optMouse').value = s.mouse; $('optMouseVal').textContent = `×${s.mouse.toFixed(2)}`;
    $('optVol').value = s.volume; $('optVolVal').textContent = s.volume > 0 ? `${Math.round(s.volume * 100)} %` : '끔';
  }

  /** 메인 메뉴 열기. hasSave = 이어할 진행이 있는가 */
  open({ hasSave = false, note = '' } = {}) {
    this.paused = false; this.hasSave = hasSave;
    const cont = this.menu.querySelector('[data-act="continue"]');
    cont.disabled = !hasSave;
    cont.title = cont.disabled ? '저장된 진행이 없습니다' : '';
    this.note(note);
    this.showMain();
  }
  /** 일시 정지 열기. sub = 제목 옆 작은 글자(시험실 이름·발각 횟수) */
  openPause({ sub = '', goal = '', note = '' } = {}) {
    this.paused = true;
    $('pauseSub').textContent = sub;
    $('pauseGoal').textContent = goal ? `목표: ${goal}` : '';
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
