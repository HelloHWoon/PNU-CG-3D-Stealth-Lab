// [MINE] HUD: 노출도·시간 흐름 막대, 조준 안내, 카메라 화면 글자, 알림, 통과 화면, 성능 표시. HTML 요소는 index.html.
// 글자·스타일은 바뀔 때만 고친다(매 프레임 DOM을 다시 쓰면 끊김의 원인이 됨 — 이전 저장소 설계 기록 36번).
import { HackPanel } from './hackPanel.js';
import { ExpoGauges } from './expoGauges.js';
const $ = (id) => document.getElementById(id);

function setText(el, s) { if (el._t !== s) { el._t = s; el.textContent = s; } }
function setHTML(el, s) { if (el._h !== s) { el._h = s; el.innerHTML = s; } }
function setHidden(el, v) { if (el.hidden !== v) el.hidden = v; }
function setWidth(el, f) { const s = (f * 100).toFixed(1) + '%'; if (el._w !== s) { el._w = s; el.style.width = s; } }

export class Hud {
  constructor() {
    this.flashT = 0;
    this.panel = new HackPanel();
    this.gauges = new ExpoGauges();   // 감시 장치마다 노출 게이지 (장치 위에 표시)
    this.el = Object.fromEntries(['start', 'clear', 'over', 'msg', 'prompt', 'timeFill', 'timeLab', 'rec', 'ts', 'camHint', 'perf', 'roomTag', 'hackTag', 'capFill', 'capNum', 'reticle']
      .map(k => [k, $(k)]));
  }
  flash(text) { this.el.msg.textContent = text; this.el.msg.style.opacity = 1; this.flashT = 2.2; }

  update(dt, run, lights, perfText, cam) {
    const e = this.el;
    // 규칙 쪽에서 쌓인 사건
    for (const ev of run.events.splice(0)) {
      if (ev.type === 'msg') this.flash(ev.text);
      if (ev.type === 'start') setHidden(e.start, true);
      if (ev.type === 'reset') { setHidden(e.clear, true); setHidden(e.over, true); }
      if (ev.type === 'over') {
        // 게임 오버 (임시 화면 — 나중에 바꿀 예정): 누가 찾았는지 + 재시작 버튼. 버튼을 누를 수 있게 마우스 잠금을 풂
        setHTML(e.over, `<b>발각</b><br>${ev.who}에게 들켰습니다 · 발각 ${run.detections}회<br>`
          + `<button type="button">재시작</button><br><span class="dim">Enter / Space / R</span>`);
        setHidden(e.over, false);
        document.exitPointerLock?.();
      }
      if (ev.type === 'clear') {
        setHidden(e.clear, false);
        setHTML(e.clear, `<b>${run.room.id} 통과</b><br>걸린 시간 ${run.clearTime.toFixed(1)}초 · 발각 ${run.detections}회<br><span>R 다시 하기</span>`);
      }
    }
    this.flashT -= dt; if (this.flashT < 0) e.msg.style.opacity = 0;

    const hack = run.mode === 'hack';
    document.body.classList.toggle('hack', run.hackMix > 0.5);
    // 발각 연출: 처음엔 나를 발견한 장치의 게이지만 남기고, 쓰러지기 시작하면 HUD 전부 숨김
    const dead = run.mode === 'dead' || run.mode === 'over';
    document.body.classList.toggle('dead', dead);
    document.body.classList.toggle('dead-late', dead && run.death.t > 0.9);
    setText(e.roomTag, `${run.room.id} / ${run.room.title}`);
    setWidth(e.timeFill, run.clock.scale);
    setText(e.timeLab, `세상 시간 ×${run.clock.scale.toFixed(2)}`);
    const H = run.hack;
    setWidth(e.capFill, H.capacity / H.max);
    setText(e.capNum, `${Math.floor(H.capacity)} / ${H.max}`);
    setText(e.hackTag, `해킹 모드 · 세상 시간 ×${run.clock.scale.toFixed(2)}`);

    // 안내: 1인칭 = 단말기, 해킹 모드 = 고른 대상과 해킹 (정보 창·확대는 다음 단계)
    const t = run.target;
    let html = '';
    if (!hack && t?.type === 'terminal') {
      html = run.laserOn ? `${run.room.terminal.name} · 출구 레이저 <b>[E] 해제</b>` : `${run.room.terminal.name} · 레이저 해제됨`;
    }
    setHidden(e.prompt, !html);
    if (html) setHTML(e.prompt, html);
    e.reticle.classList.toggle('on', !!(hack && t));
    this.panel.update(run, cam);   // 해킹 모드: 대상 틀·정보 창
    this.gauges.update(run, lights, cam);   // 장치별 노출 게이지
    setHidden(e.perf, perfText == null);
    if (perfText != null) setText(e.perf, perfText);
  }
}
