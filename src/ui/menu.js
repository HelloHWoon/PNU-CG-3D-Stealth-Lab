// [MINE] 메뉴(새 게임·이어하기·옵션)와 옵션 화면. 11/27: 흰 가림막 → 메뉴 방 연출 위 왼쪽 빨간 글자 메뉴(본인 요청).
//  · 처음 켤 때: 새 게임 / 이어하기(저장된 진행이 있을 때만) / 옵션
//  · Esc로 멈췄을 때(마우스 잠금이 풀림): 이어하기 = 하던 판으로 돌아가기
// 동작은 main.js가 넘겨 주는 함수(on*)로 — 여기는 화면과 옵션 값만 다룬다.
import { QUALITY, MOUSE } from '../settings.js';

const $ = (id) => document.getElementById(id);
const QDESC = {
  low: '3D 해상도 70 % · 계단 현상 줄이기(MSAA) 끔 · 주변 그늘(AO) 끔 · 빛줄기 낮은 해상도',
  mid: '3D 해상도 85 % · MSAA 2 · AO 켬 — 노트북(MX550)에서 60 fps 확인한 기본값',
  high: '3D 해상도 100 % · MSAA 4 · AO 켬 · 빛줄기 표본 16 — 느린 그래픽 카드에서는 프레임이 떨어질 수 있음',
};

export class Menu {
  constructor({ settings, onNew, onContinue, onResume, onSettings }) {
    Object.assign(this, { settings, onNew, onContinue, onResume, onSettings });
    this.menu = $('menu'); this.opts = $('options');
    this.paused = false; this.hasSave = false;
    this.menu.addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act; if (!act || e.target.disabled) return;
      if (act === 'new') this.onNew();
      if (act === 'continue') this.paused ? this.onResume() : this.onContinue();
      if (act === 'options') this.showOptions();
    });
    // 옵션
    const m = $('optMouse');
    Object.assign(m, { min: MOUSE.min, max: MOUSE.max, step: MOUSE.step });
    $('optQuality').addEventListener('click', (e) => { const q = e.target.closest('button')?.dataset.q; if (q) this.set({ quality: q }); });
    $('optSafe').addEventListener('change', (e) => this.set({ safeFlash: e.target.checked }));
    m.addEventListener('input', () => this.set({ mouse: +m.value }));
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
  }

  /** 메뉴 열기. paused = 게임 중 Esc로 멈춤 / hasSave = 처음 화면에서 이어할 진행이 있는가 */
  open({ paused, hasSave = false, note = '' }) {
    this.paused = paused; this.hasSave = hasSave;
    const cont = this.menu.querySelector('[data-act="continue"]');
    cont.disabled = !paused && !hasSave;
    cont.title = cont.disabled ? '저장된 진행이 없습니다' : '';
    this.menu.querySelector('[data-act="new"]').textContent = paused ? '처음부터 새 게임' : '새 게임';
    $('menuSub').textContent = paused ? '일시 정지' : '';
    this.note(note);
    this.showMain();
  }
  note(t) { $('menuNote').textContent = t; }
  showMain() { this.opts.hidden = true; this.menu.hidden = false; }
  showOptions() { this.menu.hidden = true; this.opts.hidden = false; this.renderOptions(); }
  close() { this.menu.hidden = true; this.opts.hidden = true; }
  get visible() { return !this.menu.hidden || !this.opts.hidden; }
}
