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
    this.el = Object.fromEntries(['start', 'clear', 'msg', 'prompt', 'expoFill', 'expoWho', 'timeFill', 'timeLab', 'rec', 'ts', 'camHint', 'perf', 'roomTag']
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

    const fp = run.mode !== 'cam';
    document.body.classList.toggle('cam', !fp);
    setText(e.roomTag, `${run.room.id} / ${run.room.title}`);
    setWidth(e.expoFill, run.expo);
    setText(e.expoWho, run.expoAmt > 0.02 ? `감시 중: ${lights[run.expoWho]?.name ?? ''}` : '');
    setWidth(e.timeFill, run.clock.scale);
    setText(e.timeLab, run.mode === 'cam' ? '시간 정지 (해킹 중)' : run.clock.scale < 0.1 ? '시간 거의 멈춤' : '시간 흐름');

    const t = run.target;
    setHidden(e.prompt, !(fp && t));
    if (t) setHTML(e.prompt, t.type === 'cam' ? `${run.devices.cams[t.idx].def.name} <b>[E] 해킹</b>`
      : run.laserOn ? `${run.room.terminal.name} · 출구 레이저 <b>[E] 해킹</b>` : `${run.room.terminal.name} · 레이저 해제됨`);

    if (!fp) {
      const c = run.devices.cams[run.camIdx], w = run.clock.world;
      const off = c.def.kind === 'spot' && w < c.offUntil;
      setHTML(e.rec, `<i></i>${c.def.name} · 해킹됨${off ? ` · 꺼짐 ${(c.offUntil - w).toFixed(1)}s` : ''}`);
      const s = Math.floor(w);
      setText(e.ts, `${run.room.id}   00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`);
      setHTML(e.camHint, '[Q] 이 카메라 끄기 &nbsp; [Tab] 다음 카메라 &nbsp; [E] 몸으로 돌아가기<br>빗금 = 다른 감시 빛이 닿는 곳 · 그림자 = 사각지대');
    }
    setHidden(e.perf, perfText == null);
    if (perfText != null) setText(e.perf, perfText);
  }
}
