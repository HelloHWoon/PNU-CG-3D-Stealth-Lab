// [MINE] HUD: 노출도·시간 흐름 막대, 조준 안내, 카메라 화면 글자, 알림, 통과 화면, 성능 표시. HTML 요소는 index.html.
// 글자·스타일은 바뀔 때만 고친다(매 프레임 DOM을 다시 쓰면 끊김의 원인이 됨 — 이전 저장소 설계 기록 36번).
const $ = (id) => document.getElementById(id);

function setText(el, s) { if (el._t !== s) { el._t = s; el.textContent = s; } }
function setHTML(el, s) { if (el._h !== s) { el._h = s; el.innerHTML = s; } }
function setHidden(el, v) { if (el.hidden !== v) el.hidden = v; }
function setWidth(el, f) { const s = (f * 100).toFixed(1) + '%'; if (el._w !== s) { el._w = s; el.style.width = s; } }

export class Hud {
  constructor() {
    this.flashT = 0;
    this.el = Object.fromEntries(['start', 'clear', 'msg', 'prompt', 'expoFill', 'expoWho', 'timeFill', 'timeLab', 'rec', 'ts', 'camHint', 'perf', 'roomTag', 'hackTag', 'capFill', 'capNum', 'reticle']
      .map(k => [k, $(k)]));
  }
  flash(text) { this.el.msg.textContent = text; this.el.msg.style.opacity = 1; this.flashT = 2.2; }

  update(dt, run, lights, perfText) {
    const e = this.el;
    // 규칙 쪽에서 쌓인 사건
    for (const ev of run.events.splice(0)) {
      if (ev.type === 'msg') this.flash(ev.text);
      if (ev.type === 'start') setHidden(e.start, true);
      if (ev.type === 'reset') setHidden(e.clear, true);
      if (ev.type === 'clear') {
        setHidden(e.clear, false);
        setHTML(e.clear, `<b>${run.room.id} 통과</b><br>걸린 시간 ${run.clearTime.toFixed(1)}초 · 발각 ${run.detections}회<br><span>R 다시 하기</span>`);
      }
    }
    this.flashT -= dt; if (this.flashT < 0) e.msg.style.opacity = 0;

    const hack = run.mode === 'hack';
    document.body.classList.toggle('hack', run.hackMix > 0.5);
    setText(e.roomTag, `${run.room.id} / ${run.room.title}`);
    setWidth(e.expoFill, run.expo);
    setText(e.expoWho, run.expoAmt > 0.02 ? `감시 중: ${lights[run.expoWho]?.name ?? ''}` : '');
    setWidth(e.timeFill, run.clock.scale);
    setText(e.timeLab, `세상 시간 ×${run.clock.scale.toFixed(2)}`);
    const H = run.hack;
    setWidth(e.capFill, H.capacity / H.max);
    setText(e.capNum, `${Math.floor(H.capacity)} / ${H.max}`);
    setText(e.hackTag, `해킹 모드 · 세상 시간 ×${run.clock.scale.toFixed(2)}`);

    // 안내: 1인칭 = 단말기, 해킹 모드 = 고른 대상과 해킹 (정보 창·확대는 다음 단계)
    const t = run.target;
    let html = '';
    if (hack && t) {
      const c = H.check('shutdown', t, { world: run.clock.world });
      const off = t.dev.offUntil > run.clock.world ? ` · 꺼짐 ${(t.dev.offUntil - run.clock.world).toFixed(1)}s` : '';
      html = `${t.name} · ${t.label}${off}<br>` + (c.ok ? `<b>[E] 강제 종료</b> ${c.stats.duration}초 · 비용 ${c.stats.cost}` : `<span class="why">${c.reason}</span>`);
    } else if (!hack && t?.type === 'terminal') {
      html = run.laserOn ? `${run.room.terminal.name} · 출구 레이저 <b>[E] 해제</b>` : `${run.room.terminal.name} · 레이저 해제됨`;
    }
    setHidden(e.prompt, !html);
    if (html) setHTML(e.prompt, html);
    e.reticle.classList.toggle('on', !!(hack && t));
    setHidden(e.perf, perfText == null);
    if (perfText != null) setText(e.perf, perfText);
  }
}
