// [MINE] 결과 보고서 (11/29 2차 UI 개편 — 두 시점 중 '연구원의 시험 보고서'): 엘리베이터가 어두워진 뒤 흰 종이 문서로
//  · 위에서 본 지도(2D 캔버스): 방 윤곽(판정 상자 중 몸 높이에 걸치는 것) + 감시 카메라 범위(회전 각 ± 원뿔 바깥 반각의 부채꼴)
//    + 드론 순찰 경로 + 내 이동 경로(0.25초마다 기록, 이전 시도는 옅게) + 발각(빨간 X)·해킹(주황 점 → 대상)·물건(청록)
//    → '화면 = 판정' 기록을 한 장으로 (보고서·영상용)
//  · 등급(G7, 11/29 본인 승인 — 시간은 넣지 않음: 대상이 '판단이 빠르지 않은 사람'): S 발각 0 + 모든 장치 분석 / A 발각 0 / B 1~2 / C 3~5 / D 6+
//  · 시간대 막대: 발각·해킹·물건·문 사건을 걸린 시간 위에 / 연구원 소견 = 엘리베이터에서 나온 통과 대사(dialogue/director.js가 run.clearLine)
//  · 결과 JSON: 브라우저에 자동 저장(최근 50개) + [기록 저장]으로 내려받기 (사용자 시험의 성공 기준 1·3 측정용)
//  · 캠페인 마지막 스테이지면 아래에 스테이지별 요약(종합 등급)
import { L, tr, LANG } from '../i18n.js';
import { LINES, SPEAKER, SPEAKER_EN } from '../dialogue/lines.js';
import { kbdRaw } from '../input/keymap.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const KEY_RES = 'stealth-lab.results.v1';
const GRADES = ['S', 'A', 'B', 'C', 'D'];

export function grade(det, an, all) { return det === 0 ? (an >= all && all > 0 ? 'S' : 'A') : det <= 2 ? 'B' : det <= 5 ? 'C' : 'D'; }

/** 이번 통과의 결과 (JSON으로도 저장) */
export function buildResult(run) {
  const real = run.devices.allTargets().filter(t => !t.dev.def.tutOnly);
  const an = real.filter(t => t.dev.analyzed).length, all = real.length, det = run.detections - (run.detStart ?? 0);
  const T = run.trace ?? { ev: [], segs: [] };
  return {
    stage: run.room.id, title: run.room.title, grade: grade(det, an, all), time: +run.clearTime.toFixed(1), detections: det,
    analyzed: an, devices: all, hacks: T.ev.filter(e => e.k === 'hack').length, restarts: T.restarts ?? 0, maxExposure: +(T.maxExpo ?? 0).toFixed(2),
    deaths: T.ev.filter(e => e.k === 'det').map(e => ({ t: e.t, by: e.who, cause: e.cause })), tutorial: run.room.tutorial ? (run.tutSkipped ? 'skipped' : run.tutDone ? 'done' : 'none') : undefined,
    at: new Date().toISOString(),
  };
}

export class Report {
  constructor() {
    this.el = $('report');
  }
  hide() { this.el.hidden = true; }
  show(run, ev) {
    const r = buildResult(run);
    this.last = r;
    if (Array.isArray(run.session)) { run.session.push(r); this.session = run.session; } else this.session = [r];
    try { const all = JSON.parse(localStorage.getItem(KEY_RES) ?? '[]'); all.push(r); localStorage.setItem(KEY_RES, JSON.stringify(all.slice(-50))); } catch { /* 저장 불가 환경 */ }
    const final = !!run.final && this.session.length > 1;
    const line = LINES[run.clearLine];
    const who = line ? (LANG === 'en' ? SPEAKER_EN : SPEAKER)[line.who] : '';
    const stat = (k, v) => `<div class="rs"><span>${k}</span><b>${v}</b></div>`;
    const T = run.trace ?? { ev: [] }, total = Math.max(1, run.clearTime);
    const marks = T.ev.filter(e => e.t != null).map(e => `<i class="m-${e.k}" style="left:${(Math.min(1, e.t / total) * 100).toFixed(1)}%"></i>`).join('');
    const summary = final ? `<div class="rsum"><div class="rh">${L('캠페인 종합', 'Campaign summary')} <b class="g">${this.overall()}</b></div>`
      + `<table>${this.session.map(s => `<tr><td>${esc(s.stage)}</td><td>${esc(tr(s.title))}</td><td class="g">${s.grade}</td><td>${L('발각', 'det.')} ${s.detections}</td><td>${mmss(s.time)}</td></tr>`).join('')}</table></div>` : '';
    this.el.innerHTML = `<div class="rp">
      <div class="rtop"><div><div class="rk">${L('시험 보고서', 'TEST REPORT')} · ${L('시험 개체', 'Test unit')} R-07</div><div class="rt">${esc(r.stage)} · ${esc(tr(r.title))}</div></div>
        <div class="stamp g-${r.grade}">${r.grade}<small>${L('등급', 'GRADE')}</small></div></div>
      <div class="rbody">
        <div class="rmap"><canvas></canvas><div class="rleg"><span class="l-path">${L('이동 경로', 'Route')}</span>${(run.trace?.segs ?? []).filter(q => q.length > 1).length > 1 ? `<span class="l-old">${L('이전 시도', 'Earlier tries')}</span>` : ''}<span class="l-cam">${L('감시 범위', 'Camera coverage')}</span><span class="l-det">${L('발각', 'Detected')}</span><span class="l-hack">${L('해킹', 'Hack')}</span></div></div>
        <div class="rside">
          ${stat(L('걸린 시간', 'Time'), mmss(r.time))}${stat(L('발각', 'Detections'), r.detections)}${stat(L('분석한 장치', 'Analyzed'), `${r.analyzed} / ${r.devices}`)}
          ${stat(L('해킹', 'Hacks'), r.hacks)}${stat(L('재시작', 'Restarts'), r.restarts)}${stat(L('최대 노출', 'Peak exposure'), `${Math.round(r.maxExposure * 100)}%`)}
          <div class="rline"><span>${L('시간대', 'Timeline')}</span><div class="tl">${marks}</div></div>
          ${line ? `<div class="rnote"><span>${esc(who)} ${L('소견', 'remarks')}</span>“${esc(LANG === 'en' ? line.en : line.ko)}”</div>` : ''}
          <div class="rgrade">${L('등급 기준: S 발각 0 + 모든 장치 분석 · A 발각 0 · B 1~2 · C 3~5 · D 6 이상 (시간은 등급에 넣지 않음)', 'Grades: S no detections + all analyzed · A no detections · B 1–2 · C 3–5 · D 6+ (time not graded)')}</div>
        </div>
      </div>
      ${summary}
      <div class="rbtn late"><button type="button" data-act="next">${esc(run.afterLabel ?? L('메인 화면으로', 'Main menu'))}</button><button type="button" data-act="retry" class="sub">${L('다시 하기', 'Retry')}</button><a data-act="save" class="sub" role="button" href="${this.fileURL()}" download="${this.fileName()}">${L('기록 저장', 'Save record')}</a>
        <span class="dim">${kbdRaw('Enter')} ${L('다음', 'next')} · ${kbdRaw('R')} ${L('다시', 'retry')}</span></div>
    </div>`;
    this.el.hidden = false;
    this.el.classList.remove('in'); void this.el.offsetWidth; this.el.classList.add('in');
    this.draw(run, this.el.querySelector('canvas'), final);
  }
  /** 캠페인 종합 등급: 스테이지 등급의 평균(S 0 … D 4)을 반올림 */
  overall() { const k = this.session.reduce((a, s) => a + GRADES.indexOf(s.grade), 0) / this.session.length; return GRADES[Math.round(k)]; }
  /** 기록 저장(JSON): 버튼 자체를 내려받기 링크(<a download>)로 — 사용자의 실제 클릭이 곧 링크 클릭 (11/29 시험: 클릭 처리기 안에서 링크를 만들어
   *  누르는 방식은 게임 화면에서 브라우저가 내려받기를 시작하지 않는 경우가 있었음). 보고서를 다시 그릴 때 이전 주소는 해제 */
  fileURL() {
    if (this.url) URL.revokeObjectURL(this.url);
    const data = { app: 'AI 잠입 로봇 시험장', version: 1, lang: LANG, savedAt: new Date().toISOString(), results: this.session ?? [this.last] };
    return (this.url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })));
  }
  fileName() { return `stealth-lab-result-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`; }

  /** 위에서 본 지도 (z가 아래로 커짐 = 1인칭 시작 방향(−z)이 위) */
  draw(run, cv, final = false) {
    const room = run.room, R = room.bounds, E = room.exit?.box;
    // 방 범위 + 출구(엘리베이터 칸은 방 범위 밖에 붙어 있음 — 이동 경로 끝이 잘리지 않게)
    const B = E ? { x: [Math.min(R.x[0], E.min.x), Math.max(R.x[1], E.max.x)], z: [Math.min(R.z[0], E.min.z), Math.max(R.z[1], E.max.z)] } : R;
    const w = B.x[1] - B.x[0], h = B.z[1] - B.z[0];
    const cssW = Math.min(560, innerWidth * 0.42), cssH = Math.min(cssW * h / w, innerHeight * (final ? 0.36 : 0.48)), W = cssH * w / h;   // 캠페인 마지막: 종합 표가 들어갈 자리만큼 지도를 줄임
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(cssH * dpr); cv.style.width = `${W}px`; cv.style.height = `${cssH}px`;
    const g = cv.getContext('2d'), s = (W * dpr) / w;
    const X = (x) => (x - B.x[0]) * s, Z = (z) => (z - B.z[0]) * s;
    g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, cv.width, cv.height);
    // 감시 카메라 범위: 기본 방향 ± 좌우 회전 ± 원뿔 바깥 반각 부채꼴, 반지름 = 카메라 → 겨눈 점 수평 거리 × 1.6 (감시 거리 이하)
    for (const c of run.devices.spotCams) {
      if (c.def.tutOnly) continue;
      const p = c.def.pos, d = c.baseDir, base = Math.atan2(d.z, d.x), half = (c.def.sweep || 0) + c.def.outer * Math.PI / 180 * 0.85;
      const r = Math.min(c.def.range ?? 26, Math.hypot(c.def.aim.x - p.x, c.def.aim.z - p.z) * 1.6 + 1.5);
      g.beginPath(); g.moveTo(X(p.x), Z(p.z)); g.arc(X(p.x), Z(p.z), r * s, base - half, base + half); g.closePath();
      g.fillStyle = 'rgba(211,18,27,0.10)'; g.fill();
    }
    // 방 윤곽: 몸 높이(0.2~2.0 m)에 걸치는 판정 상자 (바닥·천장 판은 빠짐)
    g.fillStyle = '#c9c8c3'; g.strokeStyle = '#8b8a85'; g.lineWidth = 1 * dpr;
    for (const b of room.colliders) {
      if (b.max.y < 0.2 || b.min.y > 2.0) continue;
      if ((b.max.x - b.min.x) * (b.max.z - b.min.z) > 0.6 * w * h) continue;
      g.fillRect(X(b.min.x), Z(b.min.z), (b.max.x - b.min.x) * s, (b.max.z - b.min.z) * s);
      g.strokeRect(X(b.min.x), Z(b.min.z), (b.max.x - b.min.x) * s, (b.max.z - b.min.z) * s);
    }
    // 드론 순찰 경로
    g.setLineDash([6 * dpr, 5 * dpr]); g.strokeStyle = 'rgba(211,18,27,0.55)'; g.lineWidth = 1.5 * dpr;
    for (const d of run.devices.drones) { g.beginPath(); d.def.path.forEach((q, i) => (i ? g.lineTo(X(q.x), Z(q.z)) : g.moveTo(X(q.x), Z(q.z)))); g.closePath(); g.stroke(); }
    g.setLineDash([]);
    // 감시 카메라·단말기
    for (const c of run.devices.spotCams) if (!c.def.tutOnly) { g.fillStyle = '#d3121b'; g.fillRect(X(c.def.pos.x) - 3 * dpr, Z(c.def.pos.z) - 3 * dpr, 6 * dpr, 6 * dpr); }
    for (const t of room.terminals) { g.fillStyle = '#111'; g.fillRect(X(t.pos.x) - 2.5 * dpr, Z(t.pos.z) - 2.5 * dpr, 5 * dpr, 5 * dpr); }
    // 이동 경로: 이전 시도는 옅게, 마지막(통과한) 시도는 진하게
    const T = run.trace ?? { segs: [], ev: [] }, segs = T.segs.filter(q => q.length > 1);
    segs.forEach((seg, k) => {
      const lastSeg = k === segs.length - 1;
      g.strokeStyle = lastSeg ? '#111' : 'rgba(0,0,0,0.22)'; g.lineWidth = (lastSeg ? 2.4 : 1.4) * dpr; g.lineJoin = 'round';
      g.beginPath(); seg.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke();
      if (lastSeg) { const [x, z] = seg[0]; g.fillStyle = '#111'; g.beginPath(); g.arc(X(x), Z(z), 4 * dpr, 0, 7); g.fill(); }
    });
    // 사건
    for (const e of T.ev) {
      const x = X(e.x), z = Z(e.z), r = 5 * dpr;
      if (e.k === 'det') { g.strokeStyle = '#d3121b'; g.lineWidth = 2.6 * dpr; g.beginPath(); g.moveTo(x - r, z - r); g.lineTo(x + r, z + r); g.moveTo(x + r, z - r); g.lineTo(x - r, z + r); g.stroke(); }
      if (e.k === 'hack') {
        if (e.tx != null) { g.strokeStyle = 'rgba(255,106,61,0.6)'; g.lineWidth = 1 * dpr; g.beginPath(); g.moveTo(x, z); g.lineTo(X(e.tx), Z(e.tz)); g.stroke(); }
        g.fillStyle = '#ff6a3d'; g.beginPath(); g.arc(x, z, 4 * dpr, 0, 7); g.fill();
      }
      if (e.k === 'pick') { g.fillStyle = '#12b5bd'; g.beginPath(); g.moveTo(x, z - r); g.lineTo(x + r, z); g.lineTo(x, z + r); g.lineTo(x - r, z); g.closePath(); g.fill(); }
    }
  }
}
